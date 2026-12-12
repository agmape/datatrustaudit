"""
Builds the CLEARLY LABELLED demonstration report shown at /demonstracao (no login).

The scanner runs for real (headless Chromium) against tests/fixtures/demo_store.html, a simulated store page
served locally; the host is then replaced by loja-exemplo.example (a reserved, non-existent domain).
Nothing here describes a real company. Usage:  python scripts/build_demo_report.py
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tests"))
sys.path.insert(0, str(ROOT))

import conftest as c  # noqa: E402  (fixture servers, offline mocks, deterministic DNS)
from datatrust.i18n import localize_report  # noqa: E402

DEMO_HOST = "https://loja-exemplo.example"
OUT = ROOT / "static" / "src" / "demo"


def main() -> None:
    c._start(c._FixtureHandler, c.PORT_A)
    c._start(c._InternalHandler, c.PORT_B)
    raw = c.scan_fixture("demo_store.html", consent=True)
    blob = json.dumps(raw, ensure_ascii=False)
    blob = re.sub(rf"http://127\.0\.0\.1:{c.PORT_A}/fixtures/demo_store\.html", f"{DEMO_HOST}/pedido/confirmacao", blob)
    blob = re.sub(rf"http://127\.0\.0\.1:{c.PORT_A}", DEMO_HOST, blob).replace("127.0.0.1", "loja-exemplo.example")
    raw = json.loads(blob)
    raw["scan_id"] = raw["audit_id"] = "demonstracao"
    raw["demo"] = True
    OUT.mkdir(parents=True, exist_ok=True)
    for lang in ("pt-BR", "en", "es"):
        rep = localize_report(json.loads(json.dumps(raw)), lang)
        (OUT / f"demo-report.{lang}.json").write_text(json.dumps(rep, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("findings:", [(f["rule_id"], f["status"], f["severity"]) for f in raw["findings"]])


if __name__ == "__main__":
    main()
