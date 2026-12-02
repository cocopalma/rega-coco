# v315 (02/12/2026, Valdo: «Para a linha A, concordo»): «O meu dia» mostra, por equipa sem actividade, a última ligação do telefone
# do activista ao servidor e os registos por enviar; o ecrã «Dia sem actividade» avisa antes de se registar o motivo. LING=en / sw
import json, subprocess, time, sys, os, datetime
LING = os.environ.get("LING", "pt")
from playwright.sync_api import sync_playwright
APP = "http://localhost:8915/"; NM = "/home/claude/rega-test/node_modules"
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8915", "--directory", "/home/claude/rega-coco"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
A1, A2, A3 = "11111111-1111-1111-1111-111111111111", "33333333-3333-3333-3333-333333333333", "44444444-4444-4444-4444-444444444444"
UID = "22222222-2222-2222-2222-222222222222"
HOJE = (datetime.datetime.utcnow() + datetime.timedelta(hours=2)).strftime("%Y-%m-%d")
iso = lambda m: (datetime.datetime.utcnow() - datetime.timedelta(minutes=m)).strftime("%Y-%m-%dT%H:%M:%SZ")
areas = [{"id": f"PR{i}-1", "pr": f"PR{i}", "area_n": 1, "comunidade": "Manguna", "produtor": f"Produtor {i}", "instaladas": 50, "vivas": 50, "latitude": -10.68 - i / 1000, "longitude": 40.63, "activista_id": a, "activista_proposto": None} for i, a in ((1, A1), (2, A2), (3, A3))]
TEL = [{"activista_id": A1, "versao": "313", "por_enviar": 1, "recusados": 0, "ultima_sync": iso(180), "actualizado_em": iso(180)},
       {"activista_id": A2, "versao": "314", "por_enviar": 0, "recusados": 0, "ultima_sync": iso(5), "actualizado_em": iso(5)},
       {"activista_id": A3, "versao": "313", "por_enviar": 0, "recusados": 0, "ultima_sync": iso(300), "actualizado_em": iso(300)}]
erros, falhas = [], []
def chk(c, m):
    print(("OK   " if c else "FALHA ") + m)
    if not c: falhas.append(m)
def mock(route):
    r = route.request; u = r.url
    ok = lambda b: route.fulfill(status=200, content_type="application/json", body=json.dumps(b))
    if "/auth/v1/token" in u: return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r", "user": {"id": UID, "aud": "authenticated", "role": "authenticated", "email": "n@rega-coco.example.com"}})
    if "/rest/v1/perfis" in u: return ok({"id": UID, "nome": "Nuro Teste", "papel": "supervisor", "activista_id": None})
    if "/rest/v1/activistas" in u: return ok([{"id": a, "nome": n, "comunidade_principal": "Manguna", "supervisor": "Nuro Teste", "tecnico": "Tec", "activo": True} for a, n in ((A1, "Imo Um"), (A2, "Dois Activo"), (A3, "Tres Trabalhou"))])
    if "/rest/v1/areas" in u: return ok(areas)
    if "/rpc/meus_activistas" in u: return ok([A1, A2, A3])
    if "/rpc/minhas_comunidades" in u: return ok(["Manguna"])
    if "/rpc/telefones_equipas" in u: return ok(TEL)
    if "/rpc/meu_dia_feito" in u: return ok({"data": HOJE, "morbidas": [], "acompanhamentos": []})
    if "/rpc/meu_dia" in u: return ok({"data": HOJE, "hora_chegada": "06:00", "trabalho_inicio": "2026-11-21", "equipas": [
        {"id": A1, "nome": "Imo Um", "regas": 0, "motivos": []}, {"id": A2, "nome": "Dois Activo", "regas": 0, "motivos": []},
        {"id": A3, "nome": "Tres Trabalhou", "regas": 0, "actividade": True, "motivos": []}], "alertas": [], "por_aprovar": [], "por_terminar": []})
    if "/rpc/" in u and any(k in u for k in ("estado_ronda", "regas_", "lista", "meu_dia")): return ok([])
    return ok({}) if r.method != "GET" else ok([])
T = {"pt": "Última ligação do telefone", "en": "Last time the phone connected", "sw": "Mara ya mwisho simu"}[LING]
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(geolocation={"latitude": -10.6836, "longitude": 40.6341}, permissions=["geolocation"], viewport={"width": 390, "height": 800})
    ctx.route("**/unpkg.com/leaflet@1.9.4/dist/leaflet.js", lambda r: r.fulfill(path=f"{NM}/leaflet/dist/leaflet.js", content_type="application/javascript"))
    ctx.route("**/unpkg.com/leaflet@1.9.4/dist/leaflet.css", lambda r: r.fulfill(path=f"{NM}/leaflet/dist/leaflet.css", content_type="text/css"))
    ctx.route("**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/*", lambda r: r.fulfill(path=f"{NM}/@supabase/supabase-js/dist/umd/" + r.request.url.split("/")[-1], content_type="application/javascript"))
    ctx.route("**/*.tile.openstreetmap.org/**", lambda r: r.fulfill(status=204, body=""))
    ctx.route("**/unpkg.com/leaflet-rotate**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=""))
    ctx.route("**/fgzdqnvobgfzjetbbxcm.supabase.co/**", mock)
    pg = ctx.new_page(); pg.add_init_script("localStorage.setItem('rega.lingua', %r); window.__REGA_ON = false; window.__TAR_ABERTAS = true" % LING)
    pg.on("pageerror", lambda e: erros.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.goto(APP); pg.wait_for_selector("#l-entrar", state="visible")
    pg.evaluate("modoEntrada('tecnico')"); pg.fill("#l-user", "nuro"); pg.fill("#l-senha", "abcdef1"); pg.click("#l-entrar")
    pg.wait_for_function("S.areas && S.areas.length", timeout=15000); pg.wait_for_timeout(2500)
    for _ in range(3):
        if pg.is_visible("#folha.on"): pg.evaluate("fecharFolha()"); pg.wait_for_timeout(200)
    pg.evaluate("mudar('hoje')"); pg.wait_for_selector("#meu-dia details[data-k=eq]", timeout=8000); pg.wait_for_timeout(1500)
    eq = pg.inner_text("#meu-dia details[data-k=eq]").replace("\n", " | ")
    print("   eq:", eq[:500])
    chk(pg.locator(f".tel-eq[data-act='{A1}']").count() == 1, "1 equipa sem actividade e telefone parado há 3 h: linha do telefone")
    chk(pg.locator(f".tel-eq[data-act='{A2}']").count() == 0, "2 telefone ligado há 5 min, sem nada por enviar: sem linha")
    chk(pg.locator(f".tel-eq[data-act='{A3}']").count() == 0, "3 equipa com actividade: sem linha")
    t1 = pg.inner_text(f".tel-eq[data-act='{A1}']") if pg.locator(f".tel-eq[data-act='{A1}']").count() else ""
    chk(T in t1 and ("1" in t1), "4 texto: " + t1.replace("\n", " | "))
    pg.screenshot(path=f"/home/claude/rega-test/v315_{LING}.png", full_page=True)
    pg.evaluate(f"ecraDiaSemRega('{A1}')"); pg.wait_for_timeout(400)
    chk(T in pg.inner_text("#dsr-tel"), "5 «Dia sem actividade» avisa no telefone parado")
    pg.select_option("#dsr-act", A2); pg.wait_for_timeout(200)
    chk(pg.inner_text("#dsr-tel").strip() == "", "6 outra equipa com o telefone ligado: sem aviso")
    pg.select_option("#dsr-act", A1); pg.select_option("#dsr-dia", index=1); pg.wait_for_timeout(200)
    chk(pg.inner_text("#dsr-tel").strip() == "", "7 dia anterior: sem aviso")
    chk(not erros, "ERROS JS: " + (str(erros) if erros else "nenhum"))
    b.close()
srv.terminate()
print("TUDO OK" if not falhas else f"{len(falhas)} FALHAS")
