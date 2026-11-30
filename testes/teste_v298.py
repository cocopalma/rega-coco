import json, subprocess, time, sys, os
LING = os.environ.get("LING", "pt")
from playwright.sync_api import sync_playwright
# v298 (30/11/2026, Valdo): «Estava na rega» / «Não estava na rega» na lista dos campos da área de expansão (antes de abrir a ficha). REGA=1 = rega ligada (sem etiqueta); LING=en / sw
APP = "http://localhost:8900/"
NM = "/home/claude/rega-test/node_modules"
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8900", "--directory", "/home/claude/rega-coco"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
ACT = "11111111-1111-1111-1111-111111111111"; UID = "22222222-2222-2222-2222-222222222222"
PROP = [[40.6336,-10.6831],[40.6346,-10.6831],[40.6346,-10.6841],[40.6336,-10.6841]]
areas = [{"id": "PR9-1", "pr": "PR9", "area_n": 1, "comunidade": "Senga", "produtor": "Produtor Nove", "instaladas": 97, "vivas": 97, "latitude": None, "longitude": None, "poligono": None, "limites_abertos": True, "poligono_proposto": PROP, "area_m2_proposta": 5595.9, "proposta_em": "2026-11-07T06:22:22Z", "activista_id": ACT, "activista_proposto": None, "data_plantio": "2026-02-11"}]
PAPEL = os.environ.get("PAPEL", "supervisor"); REGA = os.environ.get("REGA") == "1"
POL = [[40.5810674,-10.6857676],[40.5827412,-10.6827865],[40.5855598,-10.6859502],[40.5851765,-10.6882276],[40.5810324,-10.688033],[40.5810674,-10.6857676]]
areas = [{"id": "PR396327-1", "pr": "PR396327", "area_n": 1, "comunidade": "Quiwia", "produtor": "Sufo Muemede Nfaume", "instaladas": 140, "vivas": 140, "latitude": -10.685376, "longitude": 40.584116, "poligono": None, "activista_id": ACT, "activista_proposto": None, "data_plantio": "2026-02-11", "na_rega": True},
         {"id": "PR693502-1", "pr": "PR693502", "area_n": 1, "comunidade": "Quiwia", "produtor": "Amido Saide Amurane", "instaladas": 140, "vivas": 0, "latitude": -10.686209, "longitude": 40.581303, "poligono": None, "activista_id": None, "activista_proposto": None, "data_plantio": "2026-02-11", "na_rega": False}]
EXP = [{"id": "exp2027-quiwia", "nome": "Área de expansão 2027", "ano": 2027, "comunidade": "Quiwia", "area_m2": 170800, "nota": "O Paulo informou que antigamente este espaço era uma plantação de coco de uma companhia alemã.", "poligono": POL,
        "campos": [{"id": "PR396327-1", "pr": "PR396327", "area_n": 1, "produtor": "Sufo Muemede Nfaume", "comunidade": "Quiwia", "activa": True, "na_rega": True, "nao_existe": False, "vivas": 140, "instaladas": 140, "activista": "Alafo Arlindo Jose", "lat": -10.685376, "lon": 40.584116},
                   {"id": "PR693502-1", "pr": "PR693502", "area_n": 1, "produtor": "Amido Saide Amurane", "comunidade": "Quiwia", "activa": not REGA, "na_rega": False, "nao_existe": False, "vivas": 0, "instaladas": 140, "activista": None, "lat": -10.686209, "lon": 40.581303}]}]
erros = []
def mock(route):
    r = route.request; u = r.url
    def ok(b, st=200): route.fulfill(status=st, content_type="application/json", body=json.dumps(b))
    if "/auth/v1/token" in u:
        return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r",
                   "user": {"id": UID, "aud": "authenticated", "role": "authenticated", "email": "raul@rega-coco.example.com"}})
    if "/rest/v1/perfis" in u: return ok({"id": UID, "nome": "Raul Miquilange", "papel": PAPEL, "activista_id": ACT if PAPEL == "activista" else None})
    if "/rest/v1/activistas" in u: return ok([{"id": ACT, "nome": "Alafo Arlindo Jose", "comunidade_principal": "Quiwia", "supervisor": "Raul Miquilange"}])
    if "/rest/v1/areas" in u: return ok(areas)
    if "/rpc/areas_expansao_lista" in u: return ok(EXP if PAPEL != "activista" else [])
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
    pg = ctx.new_page(); pg.add_init_script("localStorage.setItem('rega.lingua', %r); window.__REGA_ON = %s" % (LING, "true" if REGA else "false"))
    pg.on("pageerror", lambda e: erros.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.goto(APP); pg.wait_for_selector("#l-entrar", state="visible")
    pg.evaluate("document.querySelectorAll('button').forEach(b=>{if(/Técnico|Technician|Fundi/.test(b.textContent)&&b.offsetParent)b.click()})")
    pg.fill("#l-user", "raul"); pg.fill("#l-senha" if pg.is_visible("#l-senha") else "#l-pin", "abcdef1"); pg.click("#l-entrar")
    pg.wait_for_function("S.areas && S.areas.length", timeout=15000); pg.wait_for_timeout(2500)
    if pg.is_visible("#folha.on"): pg.evaluate("fecharFolha()")
    pg.click("nav button[data-e=mapa]"); pg.wait_for_timeout(800)
    nexp = pg.evaluate("camada.getLayers().filter(l => l.options && l.options.color === '#ad1457').length"); et = pg.locator(".ic-exp").count()
    print("1 mapa: limite", nexp, "etiqueta", et, pg.inner_text(".ic-exp") if et else "")
    if PAPEL == "activista":
        print("RESULTADO", "OK" if nexp == 0 and et == 0 and not erros else "FALHA", erros); b.close(); srv.terminate(); sys.exit()
    TAG = "document.querySelectorAll('#folha-c .t-estava, #folha-c .t-naoestava').length"
    pg.evaluate("fichaExpansao('exp2027-quiwia')"); pg.wait_for_selector("#folha.on"); pg.wait_for_timeout(400)
    itens = pg.evaluate("[...document.querySelectorAll('#folha-c .item')].map(i=>i.innerText.replace(/\\n/g,' | '))")
    for x in itens: print("item:", x[:160])
    n1 = pg.evaluate(TAG); pg.screenshot(path="/home/claude/rega-test/v298_%s_%s.png" % (LING, "rega" if REGA else "sem")); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(200)
    pg.evaluate("fichaCampoExp('exp2027-quiwia','PR693502-1')"); pg.wait_for_selector("#folha.on"); pg.wait_for_timeout(300)
    n2 = pg.evaluate(TAG); print("ficha curta: etiquetas", n2); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(200)
    n3 = 0
    if not REGA:
        pg.click("nav button[data-e=lista]"); pg.wait_for_timeout(500); pg.evaluate("setVerAct('exp')"); pg.wait_for_timeout(500)
        n3 = pg.evaluate("document.querySelectorAll('#lista .t-estava, #lista .t-naoestava').length")
        print("lista Campos (vista exp): etiquetas", n3, pg.evaluate("[...document.querySelectorAll('#lista .t-estava, #lista .t-naoestava')].map(t=>t.textContent.trim()).join(' | ')"))
        pg.evaluate("setVerAct('campos')"); pg.wait_for_timeout(300)
        n4 = pg.evaluate("document.querySelectorAll('#lista .t-estava, #lista .t-naoestava').length"); print("lista Campos (vista campos): etiquetas", n4)
    if REGA:
        ok = n1 == 0 and n2 == 0
    else:
        ok = n1 == 2 and n2 == 1 and n3 == 2 and n4 == 0
        if LING == "pt": ok = ok and "Estava na rega" in itens[0] and "Não estava na rega" in itens[1]
    print("RESULTADO", "OK" if ok and not erros else "FALHA", erros)
    b.close()
srv.terminate()
