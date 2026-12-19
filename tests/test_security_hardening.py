"""Security hardening: response headers, body size cap, LLM abuse limits, LGPD self-service and
data-in-transit findings."""
import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(fresh_db):
    import main
    from api import audit as audit_api
    audit_api._hits.clear()
    with TestClient(main.app) as c:
        yield c
    audit_api._hits.clear()


def test_security_headers_on_api_responses(client):
    r = client.get("/api/methodology")
    assert r.status_code == 200
    h = r.headers
    assert h["x-content-type-options"] == "nosniff"
    assert h["x-frame-options"] == "DENY"
    assert "default-src 'none'" in h["content-security-policy"]
    assert "max-age=" in h["strict-transport-security"]
    assert h["referrer-policy"]


def test_authenticated_api_responses_are_not_cached(client):
    r = client.get("/api/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert r.headers.get("cache-control") == "no-store"


def test_oversized_body_rejected_before_parsing(client):
    import main
    r = client.post("/api/chat", content=b"x" * (main.MAX_BODY_BYTES + 1), headers={"Content-Type": "application/json"})
    assert r.status_code == 413 and r.json()["error_code"] == "PAYLOAD_TOO_LARGE"


def test_validation_errors_do_not_echo_input(client):
    secret = "segredo-que-nao-pode-voltar"
    r = client.post("/api/chat", json={"message": 123, "report": secret})
    assert r.status_code == 422
    assert secret not in r.text


def test_cors_allows_put_for_admin_plan_editor(client):
    import main
    origin = main._origins[0]
    r = client.options("/api/admin/plans", headers={"Origin": origin, "Access-Control-Request-Method": "PUT",
                                                    "Access-Control-Request-Headers": "authorization,content-type"})
    assert r.status_code == 200 and "PUT" in r.headers["access-control-allow-methods"]


def test_anonymous_chat_is_rate_limited_per_ip(client, monkeypatch):
    from api import audit as audit_api
    monkeypatch.setattr(audit_api, "CHAT_RATE_LIMIT", 3)
    body = {"message": "o que foi encontrado?", "report": {"findings": [], "tags": [{"technology": "GA4"}]}}
    codes = [client.post("/api/chat", json=body).status_code for _ in range(4)]
    assert codes[:3] == [200, 200, 200] and codes[3] == 429


def test_anonymous_llm_budget_falls_back_to_deterministic(client, monkeypatch):
    from api import audit as audit_api
    from datatrust import assistant
    monkeypatch.setattr(audit_api, "ANON_LLM_BUDGET", 1)
    monkeypatch.setattr(audit_api, "CHAT_RATE_LIMIT", 50)
    seen = []
    real = assistant.answer
    monkeypatch.setattr(assistant, "answer", lambda m, r, l="pt-BR", allow_llm=True: seen.append(allow_llm) or real(m, r, l, False))
    body = {"message": "resumo", "report": {"findings": [], "tags": [{"technology": "GA4"}]}}
    for _ in range(3):
        assert client.post("/api/chat", json=body).status_code == 200
    assert seen == [True, False, False]


def test_explain_is_rate_limited(client, monkeypatch):
    from api import audit as audit_api
    monkeypatch.setattr(audit_api, "EXPLAIN_RATE_LIMIT", 2)
    codes = [client.post("/api/explain", json={"findings": []}).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


# ── data security in transit (audit rules) ──────────────────────────────────
def _ctx(store):
    from datatrust.analyzers import AnalysisContext
    return AnalysisContext(store=store, pii_hits=[], home_url="http://loja.example/", pages=["http://loja.example/"],
                           runtime_available=True)


def test_site_not_served_over_https_is_observed():
    from datatrust.analyzers import analyze_transport
    from datatrust.evidence import EvidenceStore, Phase, SourceType
    from datatrust.findings import FindingList
    store = EvidenceStore()
    store.add(source_type=SourceType.NAVIGATION, phase=Phase.BASELINE, page_url="http://loja.example/",
              request_url="http://loja.example/", domain="loja.example")
    fl = FindingList()
    out = analyze_transport(_ctx(store), fl)
    rules = {f.rule_id: f for f in fl.items}
    assert "SITE_NOT_SERVED_OVER_HTTPS" in rules and rules["SITE_NOT_SERVED_OVER_HTTPS"].status == "OBSERVED"
    assert out["insecure_pages"] == ["http://loja.example/"]


def test_https_navigation_and_non_tracking_http_are_not_reported():
    from datatrust.analyzers import analyze_transport
    from datatrust.evidence import EvidenceStore, Phase, SourceType
    from datatrust.findings import FindingList
    store = EvidenceStore()
    store.add(source_type=SourceType.NAVIGATION, phase=Phase.BASELINE, page_url="https://loja.example/",
              request_url="https://loja.example/", domain="loja.example")
    # an http image from a CDN that is not a tracking vendor: not a tracking finding
    store.add(source_type=SourceType.NETWORK, phase=Phase.BASELINE, page_url="https://loja.example/",
              request_url="http://cdn.example/banner.png", domain="cdn.example", third_party=True)
    fl = FindingList()
    analyze_transport(_ctx(store), fl)
    assert fl.items == []


def test_new_rules_have_bilingual_rulebook_entries():
    from datatrust.i18n.rulebook import RULES
    for rid in ("SITE_NOT_SERVED_OVER_HTTPS", "TRACKING_OVER_INSECURE_HTTP"):
        assert set(RULES[rid]) >= {"owner", "pt", "en"}


def test_streamed_body_without_length_is_capped_but_small_ones_pass(client):
    import main

    def small():
        yield b'{"findings": []}'

    def big():
        for _ in range(main.MAX_BODY_BYTES // (1024 * 1024) + 2):
            yield b" " * (1024 * 1024)

    assert client.post("/api/explain", content=small(), headers={"Content-Type": "application/json"}).status_code == 200
    assert client.post("/api/explain", content=big(), headers={"Content-Type": "application/json"}).status_code == 413
