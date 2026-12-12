"""
End-to-end UI tests in a REAL browser against the REAL frontend (Vite dev server) and REAL backend (uvicorn, in-process).

What is real:  routing, providers, JWT verification (HS256 with a TEST secret), database, plans/quotas, history, i18n, admin.
What is stubbed: (1) the scan engine call returns a genuine report produced earlier from a local fixture page by the real
pipeline (so the UI renders real engine output without needing internet); (2) the Supabase auth HTTP endpoints are mocked at
the browser level — the real Supabase project is unreachable from this environment, so REAL login is NOT covered here.
"""
import copy
import json
import os
import re
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

import pytest
import requests
import uvicorn
from playwright.sync_api import sync_playwright

from conftest import TEST_JWT_SECRET, TEST_SUPABASE_URL, make_token

pytestmark = pytest.mark.e2e
ROOT = Path(__file__).resolve().parents[2]
STORAGE_KEY = "sb-testproject-auth-token"
ENGLISH = re.compile(r"\b(the|was|were|with|without|before|after|observed|requests?|sent|which|because)\b", re.I)


def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


def session_for(uid, email, exp_in=3600, token_exp_in=None):
    tok = make_token(sub=uid, email=email, exp_in=token_exp_in if token_exp_in is not None else exp_in)
    now = int(time.time())
    return {"access_token": tok, "refresh_token": "rt-e2e", "expires_in": exp_in, "expires_at": now + exp_in, "token_type": "bearer",
            "user": {"id": uid, "aud": "authenticated", "role": "authenticated", "email": email, "app_metadata": {}, "user_metadata": {}, "created_at": "2026-01-01T00:00:00Z"}}


@pytest.fixture(scope="module")
def stack(tmp_path_factory, scanned):
    import main
    from api import audit as audit_api
    from datatrust import db as dtdb
    eng = dtdb.make_engine(f"sqlite:///{(tmp_path_factory.mktemp('e2e') / 'e2e.db').as_posix()}")
    dtdb.run_migrations(eng); dtdb.configure_engine(eng)
    base = scanned("onetrust.html", True)

    def fake_run(url, opts, scan_id=None, **kw):
        time.sleep(0.4)
        r = copy.deepcopy(base); r["scan_id"], r["mode"] = scan_id, ("deep" if opts.deep else "single")
        if "formula" in url:       # hostile raw content that could become a spreadsheet formula
            r["findings"][0]["pages"] = ['=HYPERLINK("http://evil.example","x")']
            r["findings"][1]["pages"] = ["@SUM(1+1)"]
            r["findings"][2]["pages"] = ["+1+1"]
        return r
    real_run = audit_api.run_scan
    audit_api.run_scan = fake_run
    audit_api._hits.clear()

    api_port, ui_port = free_port(), free_port()
    server = uvicorn.Server(uvicorn.Config(main.app, host="127.0.0.1", port=api_port, log_level="warning"))
    th = threading.Thread(target=server.run, daemon=True); th.start()
    for _ in range(100):
        try:
            if requests.get(f"http://127.0.0.1:{api_port}/health", timeout=1).ok: break
        except Exception: time.sleep(0.2)
    env = dict(os.environ, VITE_SUPABASE_URL=TEST_SUPABASE_URL, VITE_SUPABASE_ANON_KEY="sb_publishable_e2e_test_key_000000000",
               DT_API_TARGET=f"http://127.0.0.1:{api_port}", BROWSER="none")
    vite = subprocess.Popen(f"npm run dev -- --host 127.0.0.1 --port {ui_port} --strictPort", cwd=ROOT / "static", env=env, shell=True,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            start_new_session=(os.name != "nt"))
    for _ in range(150):
        try:
            if requests.get(f"http://127.0.0.1:{ui_port}/", timeout=1).ok: break
        except Exception: time.sleep(0.3)
    else:
        pytest.fail("vite did not start")
    yield {"ui": f"http://127.0.0.1:{ui_port}", "api": f"http://127.0.0.1:{api_port}", "engine": eng}
    if os.name == "nt":
        subprocess.run(f"taskkill /PID {vite.pid} /T /F", shell=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        import signal
        try: os.killpg(vite.pid, signal.SIGTERM)
        except ProcessLookupError: pass
    server.should_exit = True
    th.join(timeout=10)
    audit_api.run_scan = real_run


@pytest.fixture(scope="module")
def browser(stack):
    # `stack` first: it runs a real scan (own Playwright) BEFORE this long-lived sync Playwright session starts.
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        yield b
        b.close()


def new_ctx(browser, stack, session=None, lang="pt-BR", mobile=False, mock_auth=True):
    ctx = browser.new_context(locale=lang, viewport={"width": 390, "height": 844} if mobile else {"width": 1366, "height": 900})
    if session:
        ctx.add_init_script(f"localStorage.setItem('{STORAGE_KEY}', {json.dumps(json.dumps(session))});")
    if mock_auth:
        def supa(route):
            u = route.request.url
            if "/auth/v1/logout" in u:
                return route.fulfill(status=204, body="")
            return route.fulfill(status=404, content_type="application/json", body=json.dumps({"error_code": "not_mocked", "msg": "not mocked"}))
        ctx.route("https://testproject.supabase.co/**", supa)
    return ctx


def mk_user(stack, email, role=None, plan=None):
    import uuid
    from datetime import timedelta
    from sqlalchemy.orm import sessionmaker
    from datatrust import accounts
    from datatrust.models import Subscription, utcnow
    uid = str(uuid.uuid4())
    S = sessionmaker(bind=stack["engine"], expire_on_commit=False, future=True)
    with S() as s:
        accounts.upsert_profile(s, uid, email)
        if role:
            accounts.set_role(s, uid, role, "e2e")
        if plan:
            s.add(Subscription(id=str(uuid.uuid4()), user_id=uid, plan=plan, status="active",
                               current_period_end=utcnow() + timedelta(days=30), created_at=utcnow(), updated_at=utcnow()))
            s.commit()
    return uid


def premium_page(browser, stack, email, **kw):
    uid = mk_user(stack, email, plan="premium")
    ctx = new_ctx(browser, stack, session_for(uid, email), **kw)
    return ctx, ctx.new_page()


NAV = "Áreas do relatório"


def report_nav(page, label="Resumo do gestor", nav=NAV):
    if isinstance(label, str):                       # the accessible name may end with a count ("Plano de ação 4")
        label = re.compile(r"^" + re.escape(label) + r"(\s*\d+)?$")
    return page.get_by_role("navigation", name=nav).get_by_role("button", name=label)


def run_scan_ui(page, url="https://site.example/"):
    page.get_by_label("Endereço do site").fill(url)
    page.get_by_role("button", name="Analisar meu site").click()
    page.wait_for_url(re.compile(r"/auditorias/[0-9a-f-]{36}"), timeout=30000)      # every saved report gets its own URL
    report_nav(page).first.wait_for(timeout=30000)


def findings_count(page):
    txt = page.get_by_role("navigation", name=NAV).get_by_role("button", name=re.compile(r"^Evidências técnicas")).inner_text()
    return int(re.search(r"(\d+)\s*$", txt).group(1))


WIDEST = """(() => [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1)
  .slice(-4).map(e => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().right) + ' ' + (e.textContent || '').slice(0, 60)).join(' | '))()"""


def same_page_x(page):
    return page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")


# ───────────────────────────────────────────────────────────────────────────
def test_anonymous_visitor_sees_free_account_cta_and_cannot_run_analyses(browser, stack):
    ctx = new_ctx(browser, stack); page = ctx.new_page(); page.goto(stack["ui"] + "/")
    assert page.locator("html").get_attribute("lang") == "pt-BR"
    assert page.get_by_role("banner").get_by_role("link", name="Entrar", exact=True).is_visible()
    page.get_by_label("Endereço do site").fill("https://site.example/")
    page.get_by_role("button", name="Analisar meu site").click()
    page.get_by_text("Criar conta grátis (sem cartão)").first.wait_for(timeout=10000)
    assert page.get_by_role("navigation", name=NAV).count() == 0
    ctx.close()


def test_manager_summary_in_portuguese_then_evidence_and_back_to_the_same_place(browser, stack):
    ctx, page = premium_page(browser, stack, "views@example.com"); page.goto(stack["ui"] + "/")
    run_scan_ui(page)
    area = page.locator("#report-area")
    mgr = area.text_content()
    for part in ["Em resumo", "Posso confiar nos números?", "O site respeita a escolha do visitante?", "O que pedir à equipe",
                 "Copiar orientação para a equipe", "Ver evidência", "O site continua enviando dados depois que o visitante recusa os cookies."]:
        assert part in mgr, part
    assert not ENGLISH.search(mgr), ENGLISH.search(mgr).group(0)
    low = mgr.lower()
    assert "multa" not in low and "violando a lgpd" not in low and "conforme com a lgpd" not in low
    assert 1 <= page.locator("li[id^='prio-']").count() <= 3                               # at most three priorities
    assert page.locator("#report-area [aria-expanded='true']").count() == 0                 # secondary details closed by default
    n_total = findings_count(page)
    report_nav(page, "Plano de ação").click(); page.wait_for_url(re.compile(r"area=plano"))
    report_nav(page, re.compile(r"^Evidências técnicas")).click(); page.wait_for_url(re.compile(r"area=evidencias"))
    assert page.locator("li[id^='ev-F-']").count() == n_total                               # Premium: every detail
    page.go_back(); page.wait_for_url(re.compile(r"area=plano"))                            # Back = previous area
    page.go_back(); page.get_by_text("Em resumo").wait_for()
    page.evaluate("window.scrollTo(0, 400)"); page.wait_for_timeout(200)
    y = page.evaluate("window.scrollY")
    page.get_by_role("button", name="Ver evidência").first.click()
    page.wait_for_url(re.compile(r"area=evidencias.*achado=F-\d+"))
    assert page.locator("li[id^='ev-F-'] [aria-expanded='true']").count() == 1             # only that item opens
    page.reload(); report_nav(page, re.compile(r"^Evidências técnicas")).wait_for()
    assert page.locator("li[id^='ev-F-'] [aria-expanded='true']").count() == 1             # reload keeps the place
    page.get_by_role("button", name="Voltar para Resumo do gestor").click()
    page.get_by_text("Em resumo").wait_for(); page.wait_for_timeout(300)
    assert abs(page.evaluate("window.scrollY") - y) < 5                                     # same position in the summary
    ctx.close()


def test_language_switch_persists_and_returns_to_portuguese(browser, stack):
    ctx, page = premium_page(browser, stack, "lang@example.com"); page.goto(stack["ui"] + "/")
    run_scan_ui(page)
    page.get_by_role("button", name="EN", exact=True).click()
    report_nav(page, "Manager summary", "Report areas").wait_for()
    EN = json.loads((ROOT / "static/src/i18n/en.json").read_text(encoding="utf-8"))
    assert EN["r2"]["inShort"] in page.locator("main").text_content()
    assert "The site keeps sending data after the visitor rejects cookies." in page.locator("main").inner_text()
    page.reload(); assert page.locator("html").get_attribute("lang") == "en"                # choice persisted
    page.get_by_role("button", name="PT", exact=True).click()
    page.reload(); assert page.locator("html").get_attribute("lang") == "pt-BR"
    assert "Auditoria" in page.content()
    ctx.close()


@pytest.mark.parametrize("path", ["/app", "/admin", "/configuracoes", "/auditorias/xyz"])
def test_protected_routes_redirect_anonymous_to_login(browser, stack, path):
    ctx = new_ctx(browser, stack); page = ctx.new_page(); page.goto(stack["ui"] + path)
    page.wait_for_url(re.compile(r"/auth"), timeout=10000)
    assert page.get_by_role("heading", name="Entrar", exact=True).is_visible()
    ctx.close()


def test_login_form_errors_and_success_with_mocked_supabase(browser, stack):
    uid = mk_user(stack, "login@example.com")
    ctx = new_ctx(browser, stack)

    def token(route):
        body = json.loads(route.request.post_data or "{}")
        if body.get("password") == "correct-horse-1":
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(session_for(uid, "login@example.com")))
        return route.fulfill(status=400, content_type="application/json", body=json.dumps({"error_code": "invalid_credentials", "msg": "Invalid login credentials"}))
    ctx.route("https://testproject.supabase.co/auth/v1/token**", token)
    ctx.route("https://testproject.supabase.co/auth/v1/recover**", lambda r: r.fulfill(status=200, content_type="application/json", body="{}"))
    page = ctx.new_page(); page.goto(stack["ui"] + "/auth")
    page.get_by_label("E-mail").fill("login@example.com")
    page.get_by_role("button", name="Entrar", exact=True).click()                      # empty password: client-side check
    assert "Informe sua senha" in page.get_by_role("alert").inner_text()
    page.get_by_label("Senha").fill("wrong-password-1"); page.get_by_role("button", name="Entrar", exact=True).click()
    page.get_by_text("E-mail ou senha incorretos.").wait_for()
    page.get_by_role("button", name="Esqueci minha senha").click()
    page.get_by_label("E-mail").fill("login@example.com"); page.get_by_role("button", name="Enviar link de recuperação").click()
    page.get_by_text("Se o e-mail existir").wait_for()
    page.get_by_role("button", name="Voltar para entrar").click()
    page.get_by_label("E-mail").fill("login@example.com"); page.get_by_label("Senha").fill("correct-horse-1")
    page.get_by_role("button", name="Entrar", exact=True).click()
    page.wait_for_url(re.compile(r"/app$"), timeout=15000)
    page.get_by_role("heading", name="Visão geral", level=1).wait_for()
    page.get_by_text("Free", exact=True).first.wait_for(timeout=15000)                      # plan shown in the panel frame
    ctx.close()


def test_signup_with_existing_email_says_so_instead_of_account_created(browser, stack):
    """Supabase answers a repeated sign-up with a fake success (identities=[]) and keeps the old password."""
    ctx = new_ctx(browser, stack)
    fake = {"id": "00000000-0000-4000-8000-000000000001", "aud": "authenticated", "role": "", "email": "dup@example.com",
            "identities": [], "user_metadata": {}, "app_metadata": {}, "created_at": "2026-12-11T15:16:04Z"}
    ctx.route("https://testproject.supabase.co/auth/v1/signup**", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(fake)))
    page = ctx.new_page(); page.goto(stack["ui"] + "/auth?mode=signup")
    page.get_by_label("E-mail").fill("dup@example.com")
    page.get_by_label("Senha", exact=True).fill("nova-senha-123"); page.get_by_label("Confirmar senha").fill("nova-senha-123")
    page.get_by_role("button", name="Criar conta", exact=True).click()
    page.get_by_text("Este e-mail já tem uma conta").wait_for()
    assert page.get_by_text("Conta criada").count() == 0
    page.get_by_role("button", name="Esqueci minha senha").click()
    page.get_by_role("button", name="Enviar link de recuperação").wait_for()
    ctx.close()


def test_free_user_flow_quota_visibility_history_reopen_and_daily_limit(browser, stack):
    uid = mk_user(stack, "flow@example.com")
    ctx = new_ctx(browser, stack, session_for(uid, "flow@example.com")); page = ctx.new_page(); page.goto(stack["ui"] + "/app")
    page.get_by_text(re.compile(r"0 de 3 análises neste mês · renova em \d{2}/\d{2}/\d{4}")).first.wait_for(timeout=15000)
    assert "0 de 1 domínios" in page.locator("main").inner_text() and "0 de 1 hoje" in page.locator("main").inner_text()
    assert page.get_by_role("switch").first.is_disabled()                                  # Free: multi-page scan locked
    run_scan_ui(page)
    page.get_by_text("Esta auditoria foi salva no seu histórico.").wait_for()
    main_txt = page.locator("main").inner_text()
    assert re.search(r"Visibilidade do plano: \d+ de \d+ detalhes disponíveis · Free", main_txt)
    assert page.get_by_role("link", name="Comparar planos").count() >= 1
    report_nav(page, re.compile(r"^Evidências técnicas")).click()
    assert re.search(r"\d+ de \d+ detalhes disponíveis no Free", page.locator("main").inner_text())   # real count of withheld details
    url = page.url
    assert re.search(r"/auditorias/[0-9a-f-]{36}\?area=evidencias$", url)
    page.goto(url); page.reload()                                                           # direct URL + refresh
    report_nav(page, re.compile(r"^Evidências técnicas")).wait_for(timeout=20000)
    assert report_nav(page, re.compile(r"^Evidências técnicas")).get_attribute("aria-current") == "page"
    page.get_by_role("button", name="EN", exact=True).click()
    report_nav(page, "Manager summary", "Report areas").wait_for()
    page.get_by_role("button", name="PT", exact=True).click()
    report_nav(page).wait_for()
    page.goto(stack["ui"] + "/app")
    page.get_by_text(re.compile(r"1 de 3 análises neste mês")).first.wait_for(timeout=15000)   # reopen/language did not consume
    page.get_by_label("Endereço do site").fill("https://site.example/")
    page.get_by_role("button", name="Analisar meu site").click()
    page.get_by_text(re.compile(r"permite 1 análise por dia")).first.wait_for(timeout=15000)
    ctx.close()


def test_other_users_audit_url_is_not_readable(browser, stack):
    a = mk_user(stack, "a@example.com"); b = mk_user(stack, "b@example.com")
    ca = new_ctx(browser, stack, session_for(a, "a@example.com")); pa = ca.new_page(); pa.goto(stack["ui"] + "/app")
    pa.get_by_text(re.compile(r"análises neste mês")).first.wait_for(timeout=15000)
    run_scan_ui(pa)
    audit_url = pa.url
    cb = new_ctx(browser, stack, session_for(b, "b@example.com")); pb = cb.new_page(); pb.goto(audit_url)
    pb.get_by_role("alert").wait_for(timeout=15000)
    assert "Não encontrado" in pb.get_by_role("alert").inner_text() or "reabrir" in pb.get_by_role("alert").inner_text()
    assert pb.get_by_role("navigation", name=NAV).count() == 0
    ca.close(); cb.close()


def test_regular_user_sees_403_and_admin_can_test_plans_with_server_context(browser, stack):
    uid = mk_user(stack, "boss@example.com")
    ctx = new_ctx(browser, stack, session_for(uid, "boss@example.com")); page = ctx.new_page()
    page.goto(stack["ui"] + "/admin"); page.get_by_text("403").wait_for()
    assert "Acesso restrito a administradores." in page.locator("body").inner_text()
    from sqlalchemy.orm import sessionmaker
    from datatrust import accounts
    with sessionmaker(bind=stack["engine"], future=True)() as s:
        accounts.set_role(s, uid, "admin", "e2e")
    page.reload(); page.get_by_role("heading", name="Administração").wait_for(timeout=15000)
    page.get_by_text("Banco de dados").first.wait_for(timeout=15000)
    assert "Banco de dados" in page.locator("main").inner_text()
    page.get_by_text("IGNORADA").first.wait_for(timeout=15000)
    assert "IGNORADA" in page.locator("main").inner_text()                                  # DEV_ADMIN_MODE present in env, ignored
    page.get_by_role("tab", name="Testar planos").click()
    page.get_by_role("button", name="Executar testes de Free").click()
    page.get_by_text(re.compile(r"\d+ de \d+ testes passaram")).wait_for(timeout=30000)
    txt = page.locator("main").inner_text()
    m = re.search(r"(\d+) de (\d+) testes passaram", txt); assert m.group(1) == m.group(2)
    page.get_by_role("button", name=re.compile(r"Testar Pro 70%")).click()
    page.get_by_text("Modo de teste: Pro, 70%, 30 análises/mês").first.wait_for(timeout=15000)
    assert page.get_by_role("button", name=re.compile(r"Testar Pro 70%")).get_attribute("aria-pressed") == "true"
    page.goto(stack["ui"] + "/app")
    page.get_by_text(re.compile(r"0 de 30 análises neste mês")).first.wait_for(timeout=15000)
    assert not page.get_by_role("switch").first.is_disabled()                              # Pro rules applied by the server
    page.get_by_role("button", name="Voltar ao administrador").first.click()
    page.get_by_text("Administrador — sem limite comercial").first.wait_for(timeout=15000)
    assert page.get_by_text("Modo de teste").count() == 0
    ctx.close()


def test_expired_server_side_token_signs_user_out_and_redirects(browser, stack):
    uid = mk_user(stack, "exp@example.com")
    # session JSON looks valid to the SDK (expires_at in the future) but the JWT itself is expired for the server
    ctx = new_ctx(browser, stack, session_for(uid, "exp@example.com", exp_in=3600, token_exp_in=-120)); page = ctx.new_page()
    page.goto(stack["ui"] + "/app")
    page.wait_for_url(re.compile(r"/auth"), timeout=15000)
    assert page.get_by_role("heading", name="Entrar", exact=True).is_visible()
    ctx.close()


def test_mobile_layout_has_no_horizontal_scroll_and_areas_are_keyboard_reachable(browser, stack):
    ctx, page = premium_page(browser, stack, "mobile@example.com", mobile=True); page.goto(stack["ui"] + "/")
    assert same_page_x(page)
    page.get_by_label("Endereço do site").fill("https://site.example/"); page.get_by_role("button", name="Analisar meu site").click()
    page.wait_for_url(re.compile(r"/auditorias/"), timeout=30000)
    report_nav(page, "Resumo").wait_for(timeout=30000)
    assert same_page_x(page), "summary overflows on mobile"
    for label, key in [("Plano", "plano"), ("Privacidade", "privacidade"), ("Evidências", "evidencias")]:
        report_nav(page, label).click(); page.wait_for_url(re.compile(f"area={key}"))
        assert same_page_x(page), f"{key} overflows on mobile: " + page.evaluate(WIDEST)
    report_nav(page, "Resumo").click()
    page.evaluate("window.scrollTo(0, document.body.scrollHeight)")                         # deep in the page: the switcher stays at hand
    assert report_nav(page, "Privacidade").is_visible()
    page.evaluate("window.scrollTo(0, 0); document.activeElement && document.activeElement.blur()")
    for _ in range(80):                                                                    # keyboard-only: reach and activate an area
        page.keyboard.press("Tab")
        if page.evaluate("document.activeElement && document.activeElement.textContent.trim() === 'Privacidade'"):
            break
    else:
        pytest.fail("privacy area not reachable with Tab")
    page.keyboard.press("Enter")
    page.wait_for_url(re.compile(r"area=privacidade"))
    assert report_nav(page, "Privacidade").get_attribute("aria-current") == "page"
    ctx.close()


def test_login_returns_to_the_originally_requested_page(browser, stack):
    uid = mk_user(stack, "back@example.com")
    ctx = new_ctx(browser, stack)
    ctx.route("https://testproject.supabase.co/auth/v1/token**", lambda r: r.fulfill(
        status=200, content_type="application/json", body=json.dumps(session_for(uid, "back@example.com"))))
    page = ctx.new_page(); page.goto(stack["ui"] + "/configuracoes")
    page.wait_for_url(re.compile(r"/auth"))
    page.get_by_label("E-mail").fill("back@example.com"); page.get_by_label("Senha").fill("correct-horse-1")
    page.get_by_role("button", name="Entrar", exact=True).click()
    page.wait_for_url(re.compile(r"/configuracoes$"), timeout=15000)
    page.get_by_role("heading", name="Configurações").wait_for()
    assert "back@example.com" in page.locator("main").inner_text()
    page.get_by_role("button", name="Sair da conta").click()                                # logout clears the session
    page.goto(stack["ui"] + "/app"); page.wait_for_url(re.compile(r"/auth"))
    ctx.close()


def test_exports_are_real_files_with_masked_content_and_no_formula_injection(browser, stack):
    import csv as csvmod, io
    ctx, page = premium_page(browser, stack, "exports@example.com"); page.goto(stack["ui"] + "/")
    run_scan_ui(page, "https://formula.example/")
    n_findings = findings_count(page)

    def export(label):
        page.get_by_role("button", name="Exportar", exact=True).click()
        page.get_by_role("menuitem", name=label).click()
    with page.expect_download() as d:
        export("Achados (CSV)")
    dl = d.value; raw = Path(dl.path()).read_bytes()
    assert dl.suggested_filename.endswith("-achados.csv") and raw.startswith(b"\xef\xbb\xbf")      # UTF-8 BOM for Excel
    text = raw.decode("utf-8-sig"); rows = list(csvmod.reader(io.StringIO(text), delimiter=";"))
    assert rows[0][:4] == ["id", "regra", "titulo", "estado"]                               # Portuguese header, ';' delimiter (pt-BR)
    assert len(rows) - 1 == n_findings
    for row in rows:
        for cell in row:
            assert not re.match(r"^[=+\-@]", cell) or re.match(r"^[+-]?\d+([.,]\d+)?$", cell), f"formula-like cell: {cell!r}"
    assert any(c.startswith("'=") or c.startswith("'@") or c.startswith("'+") for row in rows for c in row), "hostile cells must be neutralised, not dropped"
    assert "Ferramentas continuaram" in text or "Comportamento" in text                    # accents/Portuguese intact
    with page.expect_download() as d2:
        export("Evidências (CSV)")
    ev = Path(d2.value.path()).read_bytes().decode("utf-8-sig")
    assert ev.splitlines()[0].split(";")[:3] == ['"id"', '"tipo"', '"fase"']
    with page.expect_download() as d3:
        export("Exportar JSON")
    data = json.loads(Path(d3.value.path()).read_text(encoding="utf-8"))
    assert data["contract_version"] == "1.0" and data["language"] == "pt-BR" and len(data["evidence"]) > 0
    assert "multa" not in json.dumps(data, ensure_ascii=False).lower().replace("nenhuma multa ou dano é estimado", "")
    import zipfile
    with page.expect_download() as d4:
        export("Planilha Excel (XLSX)")
    assert d4.value.suggested_filename.endswith(".xlsx")
    with zipfile.ZipFile(d4.value.path()) as z:
        wb = z.read("xl/workbook.xml").decode()
        assert all(f'name="{n}"' in wb for n in ("Resumo", "Achados", "Evidências"))
        sheets = "".join(z.read(n).decode() for n in z.namelist() if n.startswith("xl/worksheets/"))
        strings = z.read("xl/sharedStrings.xml").decode() if "xl/sharedStrings.xml" in z.namelist() else ""
    assert "<f>" not in sheets and "<f " not in sheets                                      # no formula reaches the workbook
    import html; assert "'=HYPERLINK" in html.unescape(strings + sheets)                                            # hostile cell kept as neutralised text
    with page.expect_download() as d5:
        export("Relatório PDF")
    assert d5.value.suggested_filename.endswith(".pdf") and Path(d5.value.path()).read_bytes()[:5] == b"%PDF-"
    ctx.close()


def test_demo_acceptance_on_phone_priority_copy_evidence_and_back(browser, stack):
    """Mon's acceptance path, on a phone, on the clearly labelled simulated demo: top priority → copy → evidence → back."""
    ctx = new_ctx(browser, stack, mobile=True)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=stack["ui"])
    page = ctx.new_page(); page.goto(stack["ui"] + "/demonstracao")
    page.get_by_text("Em resumo").wait_for(timeout=30000)
    assert "simulad" in page.locator("main").text_content().lower()                       # demo is labelled as simulated data
    first = page.locator("li[id^='prio-']").first
    assert "Uma compra pode estar sendo contada duas vezes" in first.text_content()        # plain-language title, no acronyms needed
    assert same_page_x(page)
    first.get_by_role("button", name=re.compile("Copiar orientação para a equipe")).click()
    page.wait_for_timeout(300)
    copied = page.evaluate("navigator.clipboard.readText()")
    assert copied.startswith("DataTrust Audit · loja-exemplo.example")
    for label in ["*Problema:*", "*Por que importa:*", "*O que fazer:*", "*Como confirmar:*", "*Evidência:*"]:
        assert label in copied, label                                                       # works on its own in WhatsApp
    y = page.evaluate("window.scrollY")
    first.get_by_role("button", name="Ver evidência").click()
    page.wait_for_url(re.compile(r"area=evidencias.*achado=F-\d+"))
    opened = page.locator("li[id^='ev-F-'] [aria-expanded='true']")
    assert opened.count() == 1 and opened.first.is_visible()
    assert same_page_x(page)
    page.get_by_role("button", name=re.compile("^Voltar para")).click()
    page.get_by_text("Em resumo").wait_for(); page.wait_for_timeout(300)
    assert abs(page.evaluate("window.scrollY") - y) < 5
    ctx.close()


def test_gtm_container_import_shows_problems_and_cross_check(browser, stack):
    ctx, page = premium_page(browser, stack, "gtm@example.com")
    page.goto(stack["ui"] + "/app"); run_scan_ui(page)
    page.goto(stack["ui"] + "/app/integracoes")
    page.get_by_role("heading", name="Importar contêiner do GTM").wait_for(timeout=20000)
    page.get_by_label("Escolher arquivo JSON").set_input_files(str(ROOT / "tests" / "fixtures" / "gtm" / "container_problems.json"))
    page.get_by_text("Envios duplicados (1)").wait_for(timeout=15000)
    txt = page.get_by_role("region", name="Resultado da análise do contêiner").inner_text()
    assert "GA4 purchase + GA4 purchase (cópia)" in txt and "Código Meta Pixel em HTML personalizado (1)" in txt
    assert "Comparação com a auditoria selecionada" in txt and "GTM-ABC1234" in txt
    page.get_by_label("Escolher arquivo JSON").set_input_files(files=[{"name": "x.json", "mimeType": "application/json", "buffer": b'{"a": 1}'}])
    page.get_by_text("não parece uma exportação de contêiner").wait_for()
    ctx.close()


def test_history_comparison_is_available_to_signed_in_users(browser, stack):
    ctx, page = premium_page(browser, stack, "compare@example.com")
    page.goto(stack["ui"] + "/app"); run_scan_ui(page)
    page.goto(stack["ui"] + "/app"); run_scan_ui(page)
    page.goto(stack["ui"] + "/app/historico")
    boxes = page.get_by_role("checkbox", name=re.compile(r"Selecionar .* para comparar"))
    boxes.first.wait_for(timeout=20000)
    boxes.nth(0).check(); boxes.nth(1).check()
    page.get_by_role("button", name="Comparar", exact=True).click()
    page.wait_for_url(re.compile(r"/app/historico/comparar\?a="))
    page.get_by_role("heading", name="Comparar auditorias").first.wait_for(timeout=20000)
    assert page.get_by_text("Comparação indisponível no seu plano").count() == 0
    ctx.close()
