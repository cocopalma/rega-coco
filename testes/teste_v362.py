import json, subprocess, time, sys, os
LING = os.environ.get("LING", "pt")
from playwright.sync_api import sync_playwright
# v362 (09/12/2026, Valdo): campo de 2025/2026 com o limite medido no NAVUNA para regularização: etiqueta «📐 Regularização da área (2025/2026)» na ficha e na lista. LING=en / sw
APP = "http://localhost:8898/"
NM = "/home/claude/rega-test/node_modules"
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8898", "--directory", "/home/claude/rega-coco"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
ACT = "11111111-1111-1111-1111-111111111111"; UID = "22222222-2222-2222-2222-222222222222"
POL = [[40.6336,-10.6831],[40.6346,-10.6831],[40.6346,-10.6841],[40.6336,-10.6841],[40.6336,-10.6831]]
areas = [{"id": "PR693394-1", "pr": "PR693394", "area_n": 1, "comunidade": "Quirinde", "produtor": "Sumail Quiminhe Issa", "instaladas": 140, "vivas": 120, "latitude": -10.6836, "longitude": 40.6341, "poligono": POL, "poligono_fonte": "NAVUNA — medição para regularização (09/12/2026, Samuji Amisse)", "activista_id": ACT, "data_plantio": "2025-03-11", "campanha": 2025, "na_rega": True},
         {"id": "PR693396-1", "pr": "PR693396", "area_n": 1, "comunidade": "Quirinde", "produtor": "Outro Produtor", "instaladas": 140, "vivas": 120, "latitude": -10.6846, "longitude": 40.6351, "poligono": POL, "poligono_fonte": "NAVUNA (KML de 04/12/2026)", "activista_id": ACT, "data_plantio": "2025-03-11", "campanha": 2025, "na_rega": True}]
erros = []
def mock(route):
    r = route.request; u = r.url
    def ok(b, st=200): route.fulfill(status=st, content_type="application/json", body=json.dumps(b))
    if "/auth/v1/token" in u:
        return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r",
                   "user": {"id": UID, "aud": "authenticated", "role": "authenticated", "email": "raul@rega-coco.example.com"}})
    if "/rest/v1/perfis" in u: return ok({"id": UID, "nome": "Raul Miquilage", "papel": "supervisor", "activista_id": None})
    if "/rest/v1/activistas" in u: return ok([{"id": ACT, "nome": "Samuji Amisse", "comunidade_principal": "Quirinde", "supervisor": "Raul Miquilage"}])
    if "/rest/v1/areas" in u: return ok(areas)
    if "/rpc/" in u and any(k in u for k in ("estado_ronda", "regas_", "lista", "meu_dia")): return ok([])
    return ok({}) if r.method != "GET" else ok([])
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(geolocation={"latitude": -10.6836, "longitude": 40.6341}, permissions=["geolocation"], viewport={"width": 390, "height": 800})
    ctx.route("**/unpkg.com/leaflet@1.9.4/dist/leaflet.js", lambda r: r.fulfill(path=f"{NM}/leaflet/dist/leaflet.js", content_type="application/javascript"))
    ctx.route("**/unpkg.com/leaflet@1.9.4/dist/leaflet.css", lambda r: r.fulfill(path=f"{NM}/leaflet/dist/leaflet.css", content_type="text/css"))
    ctx.route("**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/*", lambda r: r.fulfill(path=f"{NM}/@supabase/supabase-js/dist/umd/" + r.request.url.split("/")[-1], content_type="application/javascript"))
    ctx.route("**/*.tile.openstreetmap.org/**", lambda r: r.fulfill(status=204, body=""))
    ctx.route("**/unpkg.com/leaflet-rotate**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=""))
    ctx.route("**/fgzdqnvobgfzjetbbxcm.supabase.co/**", mock)
    pg = ctx.new_page(); pg.add_init_script("localStorage.setItem('rega.lingua', %r); window.__REGA_ON = false" % LING)
    pg.on("pageerror", lambda e: erros.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.goto(APP); pg.wait_for_selector("#l-entrar", state="visible")
    pg.evaluate("document.querySelectorAll('button').forEach(b=>{if(/Técnico|Technician|Fundi/.test(b.textContent)&&b.offsetParent)b.click()})")
    pg.fill("#l-user", "raul"); pg.fill("#l-senha" if pg.is_visible("#l-senha") else "#l-pin", "abcdef1"); pg.click("#l-entrar")
    pg.wait_for_function("S.areas && S.areas.length", timeout=15000); pg.wait_for_timeout(2500)
    if pg.is_visible("#folha.on"): pg.evaluate("fecharFolha()")
    fic = {}
    for cid in ("PR693394-1", "PR693396-1"):
        pg.evaluate("id => abrirFicha(id)", cid); pg.wait_for_selector("#folha.on"); pg.wait_for_timeout(400)
        pg.evaluate("document.querySelectorAll('#folha-c details').forEach(d=>d.open=true)")
        fic[cid] = pg.inner_text("#folha-c"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(200)
    pg.click("nav button[data-e=lista]"); pg.wait_for_timeout(800)
    lista = pg.inner_text("#e-lista")
    reg = {"pt": "Regularização da área", "en": "Area regularisation", "sw": "Usawazishaji wa eneo"}[LING]
    lim = {"pt": "medido no NAVUNA para regularização", "en": "measured in NAVUNA for regularisation", "sw": "imepimwa NAVUNA kwa usawazishaji"}[LING]
    c1 = reg in fic["PR693394-1"] and lim in fic["PR693394-1"] and "09/12/2026" in fic["PR693394-1"]
    c2 = reg not in fic["PR693396-1"]
    c3 = lista.count(reg) == 1
    print("1 ficha com regularização:", c1, "| 2 outro campo sem etiqueta:", c2, "| 3 lista com 1 etiqueta:", c3)
    pg.screenshot(path="/home/claude/rega-test/v362_%s.png" % LING)
    print("RESULTADO", "OK" if c1 and c2 and c3 and not erros else "FALHA", erros)
    b.close(); srv.terminate()
