"""GTM container import: checks on a known container, cross-check with audit tags, API access rules."""
import json
from pathlib import Path

import pytest

from datatrust import gtm_import

FIX = Path(__file__).parent / "fixtures" / "gtm" / "container_problems.json"


def load():
    return json.loads(FIX.read_text(encoding="utf-8"))


def by_code(res):
    return {c["code"]: c for c in res["checks"]}


def test_known_problems_are_found_and_clean_items_are_not():
    res = gtm_import.analyze(load())
    c = by_code(res)
    assert res["container"]["public_id"] == "GTM-ABC1234" and res["container"]["counts"] == {"tags": 8, "triggers": 2, "variables": 2, "paused": 1}
    assert c["duplicate_sends"]["items"] == ["GA4 purchase + GA4 purchase (cópia)"]
    assert c["duplicate_google_tag"]["items"] == ["G-AAAA1111: GA4 config antiga + Google tag"]
    assert c["universal_analytics"]["items"] == ["UA pageview"]
    assert c["no_trigger"]["items"] == ["Tag sem acionador"]
    assert c["consent_not_set"]["items"] == ["GA4 config antiga", "Pixel Meta HTML"]      # explicit statuses are respected
    assert c["hardcoded_meta_pixel"]["items"] == ["Pixel Meta HTML"]
    assert c["pii_variables"]["items"] == ["DLV - user email"]
    assert c["paused_tags"]["items"] == ["Teste pausado"]
    assert c["unused_triggers"]["items"] == ["Clique antigo"]
    assert res["configured_ids"] == ["AW-987654321", "G-AAAA1111", "UA-123-1"]
    assert res["cross_check"] is None


def test_cross_check_against_audit_tags():
    observed = [{"ids": ["GTM-ABC1234"], "observed_firing": True}, {"ids": ["G-AAAA1111"], "observed_firing": True},
                {"ids": ["G-ZZZZ9999"], "observed_firing": True}, {"ids": ["GTM-OTHER99"], "observed_firing": False}]
    x = gtm_import.analyze(load(), observed)["cross_check"]
    assert x["container_observed"] is True
    assert x["configured_not_observed"] == ["AW-987654321", "UA-123-1"]
    assert x["observed_not_in_container"] == ["G-ZZZZ9999", "GTM-OTHER99"]
    assert x["other_containers"] == ["GTM-OTHER99"]


@pytest.mark.parametrize("bad", [[], "x", {"foo": 1}, {"containerVersion": []}])
def test_rejects_files_that_are_not_containers(bad):
    with pytest.raises(gtm_import.GtmImportError):
        gtm_import.analyze(bad)


def test_api_requires_login_validates_and_checks_audit_ownership(fresh_db):
    import uuid
    from fastapi.testclient import TestClient
    import main
    from conftest import make_token
    c = TestClient(main.app)
    body = FIX.read_bytes()
    assert c.post("/api/gtm/analyze", content=body).status_code == 401
    h = {"Authorization": f"Bearer {make_token(sub=str(uuid.uuid4()), email='g@example.com')}"}
    c.get("/api/me", headers=h)
    r = c.post("/api/gtm/analyze", content=body, headers=h)
    assert r.status_code == 200 and r.json()["container"]["public_id"] == "GTM-ABC1234"
    assert c.post("/api/gtm/analyze", content=b"not json", headers=h).json()["detail"]["error_code"] == "GTM_INVALID"
    assert c.post("/api/gtm/analyze", content=b'{"a":1}', headers=h).status_code == 422
    assert c.post(f"/api/gtm/analyze?audit_id={uuid.uuid4()}", content=body, headers=h).status_code == 404
