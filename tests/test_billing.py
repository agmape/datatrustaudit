"""Kiwify billing: signature, plan grant/removal by webhook, idempotency, pending purchases, /api/me."""
import hashlib
import hmac
import json
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from conftest import make_token
from datatrust import billing
from datatrust.models import Subscription

TOKEN = "kiwify-token-de-teste"


@pytest.fixture()
def kiwify(monkeypatch, fresh_db):
    import main
    monkeypatch.setenv("KIWIFY_WEBHOOK_TOKEN", TOKEN)
    monkeypatch.setenv("KIWIFY_PRODUCT_PRO", "prod-pro")
    monkeypatch.setenv("KIWIFY_PRODUCT_PREMIUM", "prod-premium,prod-premium-old")
    monkeypatch.setenv("KIWIFY_CHECKOUT_PRO_URL", "https://pay.kiwify.com.br/pro123")
    monkeypatch.setenv("KIWIFY_CHECKOUT_PREMIUM_URL", "https://pay.kiwify.com.br/prem456")
    c = TestClient(main.app)
    Sess = sessionmaker(bind=fresh_db, expire_on_commit=False, future=True)

    def send(event, status="paid", email="buyer@example.com", product="prod-pro", sub="sub-1", order=None, sign=True, **extra):
        body = {"order_id": order or str(uuid.uuid4()), "order_status": status, "webhook_event_type": event,
                "subscription_id": sub, "Customer": {"email": email}, "Product": {"product_id": product}, **extra}
        raw = json.dumps(body).encode()
        sig = hmac.new(TOKEN.encode(), raw, hashlib.sha1).hexdigest() if sign else "0" * 40
        return c.post(f"/api/billing/kiwify/webhook?signature={sig}", content=raw, headers={"Content-Type": "application/json"})

    def login(email="buyer@example.com"):
        uid = str(uuid.uuid4())
        h = {"Authorization": f"Bearer {make_token(sub=uid, email=email)}"}
        return uid, h, c.get("/api/me", headers=h).json()

    class K:
        client, S = c, Sess
    K.send, K.login = staticmethod(send), staticmethod(login)
    return K


def test_documented_signature_vector():
    raw = b'{"order_id":"9b1c2d3e-0000-4000-8000-000000000001","order_status":"paid","webhook_event_type":"order_approved"}'
    assert hmac.new(TOKEN.encode(), raw, hashlib.sha1).hexdigest() == "bf18f352a4f981b91dfa3f6d8742a81080ab8c86"


def test_invalid_signature_is_401_and_grants_nothing(kiwify):
    uid, h, _ = kiwify.login()
    assert kiwify.send("order_approved", sign=False).status_code == 401
    assert kiwify.client.get("/api/me", headers=h).json()["plan"] == "free"


def test_not_configured_is_503(monkeypatch, fresh_db):
    import main
    monkeypatch.delenv("KIWIFY_WEBHOOK_TOKEN", raising=False)
    assert TestClient(main.app).post("/api/billing/kiwify/webhook?signature=x", content=b"{}").status_code == 503


def test_paid_order_grants_plan_and_is_idempotent(kiwify):
    uid, h, me = kiwify.login()
    assert me["plan"] == "free" and me["billing"]["enabled"] is True
    nxt = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat().replace("+00:00", "Z")
    for _ in range(2):                                           # duplicated delivery
        r = kiwify.send("order_approved", order="o-1", Subscription={"id": "sub-1", "next_payment": nxt})
        assert r.status_code == 200 and r.json()["applied"] is True
    me = kiwify.client.get("/api/me", headers=h).json()
    assert me["plan"] == "pro" and me["subscription"] == "active"
    with kiwify.S() as s:
        rows = s.query(Subscription).filter_by(external_id="sub-1").all()
        assert len(rows) == 1 and rows[0].price_cents == 9700 and rows[0].source == "kiwify"


def test_upgrade_late_refund_and_cancel(kiwify):
    uid, h, _ = kiwify.login()
    kiwify.send("order_approved", product="prod-premium-old")
    assert kiwify.client.get("/api/me", headers=h).json()["plan"] == "premium"
    kiwify.send("subscription_late", status="refused")
    me = kiwify.client.get("/api/me", headers=h).json()
    assert me["plan"] == "free" and me["subscription"] == "past_due"
    kiwify.send("subscription_renewed", product="prod-premium")
    assert kiwify.client.get("/api/me", headers=h).json()["plan"] == "premium"
    kiwify.send("chargeback", status="chargedback")
    assert kiwify.client.get("/api/me", headers=h).json()["plan"] == "free"


def test_cancel_keeps_access_until_end_of_paid_period(kiwify):
    uid, h, _ = kiwify.login()
    kiwify.send("order_approved")
    until = (datetime.now(timezone.utc) + timedelta(days=10)).isoformat().replace("+00:00", "Z")
    kiwify.send("subscription_canceled", Subscription={"id": "sub-1", "status": "canceled", "customer_access": {"has_access": True, "access_until": until}})
    assert kiwify.client.get("/api/me", headers=h).json()["plan"] == "pro"
    past = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat().replace("+00:00", "Z")
    kiwify.send("subscription_canceled", Subscription={"id": "sub-1", "status": "ended", "customer_access": {"has_access": False, "access_until": past}})
    assert kiwify.client.get("/api/me", headers=h).json()["plan"] == "free"


def test_purchase_before_signup_is_claimed_on_first_login(kiwify):
    r = kiwify.send("order_approved", email="NEW@Example.com", sub="sub-new")
    assert r.json()["applied"] is True
    _, h, me = kiwify.login("new@example.com")
    assert me["plan"] == "pro"


def test_unknown_product_and_unrelated_events_grant_nothing(kiwify):
    uid, h, _ = kiwify.login()
    assert kiwify.send("order_approved", product="other").json()["applied"] is False
    assert kiwify.send("pix_created", status="waiting_payment").json()["applied"] is False
    assert kiwify.client.get("/api/me", headers=h).json()["plan"] == "free"


def test_plans_matrix_exposes_checkout_links_only_when_configured(kiwify, monkeypatch):
    m = kiwify.client.get("/api/plans").json()["billing"]
    assert m["enabled"] is True and m["checkout"]["pro"] == "https://pay.kiwify.com.br/pro123"
    monkeypatch.delenv("KIWIFY_CHECKOUT_PREMIUM_URL")
    m = kiwify.client.get("/api/plans").json()["billing"]
    assert m["enabled"] is False and m["checkout"] == {}
    assert any(x["id"] == "checkout_premium" for x in billing.missing())
