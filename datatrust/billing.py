"""Kiwify billing: checkout links per plan and the webhook that grants or removes a paid plan.

Rules (unchanged from the disabled era):
  * A paid plan is granted ONLY by a validated server-side event (HMAC-SHA1 signature of the raw body with
    the webhook token, compared in constant time). The browser's "thank you" page never grants anything.
  * Events are idempotent: the subscription row is keyed by the Kiwify subscription id (or the order id for
    one-off orders), so repeated deliveries rewrite the same row.
  * The buyer is matched by e-mail. A purchase made before the DataTrust account exists is kept as
    ``pending:<email>`` and claimed on the first login with a verified e-mail.

Configuration (server only, never in VITE_*):
  KIWIFY_WEBHOOK_TOKEN            token of the webhook registered in Kiwify (required)
  KIWIFY_WEBHOOK_TOKEN_PREVIOUS   optional, accepted too while a token rotation settles
  KIWIFY_PRODUCT_PRO / _PREMIUM   Kiwify product ids (comma-separated if more than one)
  KIWIFY_CHECKOUT_PRO_URL / _PREMIUM_URL   public checkout links shown on the plans page
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Profile, Subscription, utcnow

PAID_PLANS = ("pro", "premium")
GRANT_EVENTS = {"order_approved", "subscription_renewed"}
FAIL_EVENTS = {"subscription_late", "order_rejected"}
REVOKE_EVENTS = {"order_refunded", "chargeback"}
CANCEL_EVENTS = {"subscription_canceled"}
PENDING_PREFIX = "pending:"
DEFAULT_PERIOD = timedelta(days=32)          # used only when Kiwify sends no next_payment / access_until


def _env(name: str) -> str:
    return (os.getenv(name) or "").strip()


def tokens() -> List[str]:
    return [t for t in (_env("KIWIFY_WEBHOOK_TOKEN"), _env("KIWIFY_WEBHOOK_TOKEN_PREVIOUS")) if t]


def product_ids(plan: str) -> List[str]:
    return [p.strip() for p in _env(f"KIWIFY_PRODUCT_{plan.upper()}").split(",") if p.strip()]


def checkout_url(plan: str) -> Optional[str]:
    u = _env(f"KIWIFY_CHECKOUT_{plan.upper()}_URL")
    return u if u.startswith("https://") else None


def missing() -> List[Dict[str, str]]:
    out = []
    if not _env("KIWIFY_WEBHOOK_TOKEN"):
        out.append({"id": "webhook_secret", "label": "KIWIFY_WEBHOOK_TOKEN: token do webhook criado na Kiwify (Apps > Webhooks)"})
    for plan in PAID_PLANS:
        if not product_ids(plan):
            out.append({"id": f"product_{plan}", "label": f"KIWIFY_PRODUCT_{plan.upper()}: ID do produto {plan.capitalize()} na Kiwify"})
        if not checkout_url(plan):
            out.append({"id": f"checkout_{plan}", "label": f"KIWIFY_CHECKOUT_{plan.upper()}_URL: link de checkout do {plan.capitalize()}"})
    return out


def enabled() -> bool:
    return not missing()


def verify_signature(raw: bytes, signature: Optional[str]) -> bool:
    if not signature:
        return False
    sig = signature.strip().lower()
    return any(hmac.compare_digest(hmac.new(t.encode(), raw, hashlib.sha1).hexdigest(), sig) for t in tokens())


def _get(d: Any, *keys: str) -> Any:
    """Case-tolerant lookup: Kiwify uses capitalised objects (Customer, Product, Subscription)."""
    if not isinstance(d, dict):
        return None
    for k in keys:
        for cand in (k, k.lower(), k[:1].upper() + k[1:]):
            if cand in d and d[cand] not in (None, ""):
                return d[cand]
    return None


def _parse_dt(v: Any) -> Optional[datetime]:
    if not isinstance(v, str) or not v.strip():
        return None
    s = v.strip().replace("Z", "+00:00")
    for fmt in (None, "%Y-%m-%d %H:%M"):
        try:
            dt = datetime.fromisoformat(s) if fmt is None else datetime.strptime(s, fmt)
        except ValueError:
            continue
        if dt.tzinfo is None:          # root dates are Brasília time (UTC-3)
            dt = dt.replace(tzinfo=timezone(timedelta(hours=-3)))
        return dt.astimezone(timezone.utc)
    return None


def plan_for_product(product_id: Optional[str]) -> Optional[str]:
    if not product_id:
        return None
    for plan in PAID_PLANS:
        if str(product_id) in product_ids(plan):
            return plan
    return None


def _owner_id(db: Session, email: str) -> str:
    p = db.execute(select(Profile).where(func.lower(Profile.email) == email)).scalars().first()
    return p.id if p is not None else PENDING_PREFIX + email


def handle_event(db: Session, payload: Dict[str, Any]) -> Dict[str, Any]:
    """Apply one Kiwify webhook event. Returns a short, PII-free summary (also written to the admin log)."""
    from .accounts import log_admin
    from .plans import entitlements, active_version

    event = str(payload.get("webhook_event_type") or "")
    status = str(payload.get("order_status") or "")
    sub_obj = _get(payload, "Subscription") or {}
    ext_id = str(payload.get("subscription_id") or _get(sub_obj, "id") or payload.get("order_id") or "")
    product_id = _get(_get(payload, "Product") or {}, "product_id", "id")
    plan = plan_for_product(str(product_id) if product_id else None)
    email = str(_get(_get(payload, "Customer") or {}, "email") or "").strip().lower()
    summary = {"event": event, "order_status": status, "external_id": ext_id, "plan": plan, "applied": False}
    if not event or not ext_id:
        summary["reason"] = "ignored_event"
        return summary

    sub = db.execute(select(Subscription).where(Subscription.source == "kiwify", Subscription.external_id == ext_id)
                     ).scalars().first()
    now = utcnow()
    access = _get(sub_obj, "customer_access") or {}
    period_end = _parse_dt(_get(access, "access_until")) or _parse_dt(_get(sub_obj, "next_payment"))

    if event in GRANT_EVENTS and status == "paid":
        if plan is None:
            summary["reason"] = "unknown_product"
        elif not email and sub is None:
            summary["reason"] = "no_customer_email"
        else:
            if sub is None:
                sub = Subscription(id=str(uuid.uuid4()), user_id=_owner_id(db, email), source="kiwify",
                                   external_id=ext_id, created_at=now)
                db.add(sub)
            e = entitlements(plan)
            sub.plan, sub.status = plan, "active"
            sub.current_period_start = now
            sub.current_period_end = period_end if period_end and period_end > now else now + DEFAULT_PERIOD
            sub.price_cents, sub.currency, sub.plan_config_version = e["price_cents"], e["currency"], active_version()
            sub.updated_at = now
            summary.update(applied=True, matched=not sub.user_id.startswith(PENDING_PREFIX))
    elif sub is None:
        summary["reason"] = "no_subscription"
    elif event in FAIL_EVENTS:
        sub.status, sub.updated_at = "past_due", now
        summary["applied"] = True
    elif event in REVOKE_EVENTS:
        sub.status, sub.current_period_end, sub.updated_at = "canceled", now, now
        summary["applied"] = True
    elif event in CANCEL_EVENTS:
        # cancelled at the end of the paid period: access stays until then, never longer
        end = period_end if period_end and period_end > now else now
        from .accounts import aware
        sub.current_period_end = min(end, aware(sub.current_period_end)) if sub.current_period_end else end
        if end <= now:
            sub.status = "canceled"
        sub.updated_at = now
        summary["applied"] = True
    else:
        summary["reason"] = "ignored_event"
    db.commit()
    log_admin(db, actor="system:kiwify", action=f"billing.{event or 'unknown'}", target=ext_id,
              details={k: v for k, v in summary.items() if k != "external_id"})
    return summary


def claim_pending(db: Session, profile: Profile, claims: Dict[str, Any]) -> int:
    """Attach purchases made before the account existed. Only for a verified e-mail."""
    email = (profile.email or "").strip().lower()
    if not email or claims.get("is_anonymous") or (claims.get("user_metadata") or {}).get("email_verified") is False:
        return 0
    rows = db.execute(select(Subscription).where(Subscription.user_id == PENDING_PREFIX + email)).scalars().all()
    for s in rows:
        s.user_id, s.updated_at = profile.id, utcnow()
    if rows:
        db.commit()
    return len(rows)


def parse_body(raw: bytes) -> Dict[str, Any]:
    data = json.loads(raw.decode("utf-8-sig"))
    if not isinstance(data, dict):
        raise ValueError("not an object")
    return data
