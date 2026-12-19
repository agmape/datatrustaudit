"""Account endpoints: /api/me, /api/plans, /api/audits (history; ownership enforced on every route)."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from datatrust import accounts, repository
from datatrust.auth import Principal, require_user
from datatrust.db import get_session
from datatrust.models import Audit
from datatrust.plans import entitlements, plan_matrix
from api.audit import present

router = APIRouter(prefix="/api", tags=["Account"])


@router.get("/plans")
async def plans(db: Session = Depends(get_session)):
    from datatrust import plan_config
    plan_config.refresh(db)
    return plan_matrix()


@router.get("/me")
async def me(p: Principal = Depends(require_user), db: Session = Depends(get_session)):
    return accounts.me_payload(db, p.profile, p.ctx)


def _own_or_404(db: Session, audit_id: str, p: Principal) -> Audit:
    a = db.get(Audit, audit_id)
    # 404 (not 403) for other users' audits: do not reveal that the id exists
    if a is None or a.user_id != p.user_id:
        raise HTTPException(status_code=404, detail={"error_code": "NOT_FOUND", "message": "Audit not found."})
    return a


@router.get("/audits")
async def list_audits(p: Principal = Depends(require_user), db: Session = Depends(get_session)):
    limit = entitlements(p.plan)["history_limit"]
    return repository.list_audits(db, p.user_id, limit)


@router.get("/audits/{audit_id}")
async def get_audit(audit_id: str, language: str = Query("pt-BR"), p: Principal = Depends(require_user),
                    db: Session = Depends(get_session)):
    a = _own_or_404(db, audit_id, p)
    if audit_id not in repository.visible_ids(db, p.user_id, entitlements(p.plan)["history_limit"]):
        raise HTTPException(status_code=403, detail={"error_code": "HISTORY_LIMIT",
                                                      "message": "This audit is outside your plan's visible history."})
    if not a.report_gz_b64:
        return {"success": False, "audit": repository.summary_row(a),
                "message": "This audit has no stored report (it did not finish with a result)."}
    report = repository.unpack(a.report_gz_b64)
    # same visibility rule as the original response, for the viewer's CURRENT plan/test context:
    # reopening never consumes an analysis and never reveals more than the plan allows
    out = present(report, language, p.plan)
    out["audit_id"] = a.id
    out["plan"] = p.plan
    out["simulated_plan"] = p.simulated
    out["test_context"] = p.test
    return out


@router.get("/me/export")
async def export_my_data(p: Principal = Depends(require_user), db: Session = Depends(get_session)):
    """LGPD art. 18 (acesso e portabilidade): everything this service stores about the signed-in account.
    Audit reports describe third-party websites, not the user, so they are listed (not inlined): each one
    can be downloaded from the history."""
    from fastapi.responses import JSONResponse
    from sqlalchemy import select
    from datatrust.models import CreditLedger, Profile, Subscription, utcnow
    iso = lambda d: d.isoformat() if d else None
    prof = db.get(Profile, p.user_id)
    subs = db.execute(select(Subscription).where(Subscription.user_id == p.user_id)
                      .order_by(Subscription.created_at)).scalars().all()
    ledger = db.execute(select(CreditLedger).where(CreditLedger.user_id == p.user_id)
                        .order_by(CreditLedger.created_at)).scalars().all()
    audits = db.execute(select(Audit).where(Audit.user_id == p.user_id).order_by(Audit.created_at)).scalars().all()
    body = {
        "generated_at": iso(utcnow()),
        "controller_note": "Dados mantidos pelo DataTrust Audit para esta conta. O login (e-mail e senha) é "
                           "gerenciado pelo provedor de autenticação (Supabase).",
        "account": {"id": prof.id, "email": prof.email, "role": prof.role, "created_at": iso(prof.created_at),
                    "last_seen_at": iso(prof.last_seen_at)} if prof else None,
        "subscriptions": [{"plan": s.plan, "status": s.status, "source": s.source, "price_cents": s.price_cents,
                           "currency": s.currency, "current_period_start": iso(s.current_period_start),
                           "current_period_end": iso(s.current_period_end), "created_at": iso(s.created_at),
                           "updated_at": iso(s.updated_at)} for s in subs],
        "usage": [{"audit_id": c.audit_id, "state": c.state, "domain": c.domain, "plan": c.plan,
                   "period_start": iso(c.period_start), "created_at": iso(c.created_at), "is_test": bool(c.is_test)}
                  for c in ledger],
        "audits": [repository.summary_row(a) for a in audits],
    }
    return JSONResponse(body, headers={"Content-Disposition": 'attachment; filename="datatrust-meus-dados.json"',
                                       "Cache-Control": "no-store"})


@router.delete("/audits")
async def delete_all_audits(p: Principal = Depends(require_user), db: Session = Depends(get_session)):
    """Erase the whole history (reports included). The usage ledger is kept: it holds no report, only the
    domain and date, and it is what enforces the plan's monthly limits."""
    from sqlalchemy import delete
    n = db.execute(delete(Audit).where(Audit.user_id == p.user_id, Audit.status != "running")).rowcount or 0
    db.commit()
    return {"deleted": n}


@router.delete("/audits/{audit_id}")
async def delete_audit(audit_id: str, p: Principal = Depends(require_user), db: Session = Depends(get_session)):
    a = _own_or_404(db, audit_id, p)
    db.delete(a)
    db.commit()
    return {"deleted": audit_id}


# ---- GTM container import: analysed in memory, never stored ----
GTM_MAX_BYTES = 5 * 1024 * 1024


@router.post("/gtm/analyze")
async def gtm_analyze(request: Request, audit_id: Optional[str] = Query(None), p: Principal = Depends(require_user),
                      db: Session = Depends(get_session)):
    import json as _json
    from datatrust import gtm_import
    raw = await request.body()
    if len(raw) > GTM_MAX_BYTES:
        raise HTTPException(status_code=413, detail={"error_code": "GTM_TOO_LARGE", "message": "File larger than 5 MB."})
    try:
        data = _json.loads(raw.decode("utf-8-sig"))
    except (ValueError, UnicodeDecodeError):
        raise HTTPException(status_code=422, detail={"error_code": "GTM_INVALID", "message": "Not a JSON file."})
    observed = None
    if audit_id:
        a = _own_or_404(db, audit_id, p)
        if a.report_gz_b64:
            # cross-check only against what the viewer's plan already shows (no withheld tag IDs leak)
            observed = present(repository.unpack(a.report_gz_b64), "pt-BR", p.plan).get("tags") or []
    try:
        return gtm_import.analyze(data, observed)
    except gtm_import.GtmImportError as e:
        code = "GTM_TOO_LARGE" if str(e) == "too_large" else "GTM_INVALID"
        raise HTTPException(status_code=422, detail={"error_code": code, "message": "Not a GTM container export."})
