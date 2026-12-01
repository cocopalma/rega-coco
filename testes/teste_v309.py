# v309 (01/12/2026, Valdo): na vista «Áreas de expansão» tocar no botão abre a lista das áreas; escolhida uma, o Mapa e os Campos ficam só com ela.
# Dados reais das 8 áreas a 01/12 em testes/dados_v309_expansao.json. LING=en / sw. SHOT=pasta para capturas.
import json, subprocess, time, sys, os
from playwright.sync_api import sync_playwright
LING = os.environ.get("LING", "pt"); SHOT = os.environ.get("SHOT")
APP = "http://localhost:8912/"
NM = "/home/claude/rega-test/node_modules"
AQUI = os.path.dirname(os.path.abspath(__file__))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8912", "--directory", os.path.dirname(AQUI)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
UID = "22222222-2222-2222-2222-222222222222"
EXP = json.load(open(os.path.join(AQUI, "dados_v309_expansao.json")))
vis = {}
for e in EXP:
    for c in e.get("campos") or []:
        if c.get("lat") is None: continue
        vis[c["id"]] = {"id": c["id"], "pr": c["pr"], "area_n": c["area_n"], "comunidade": c["comunidade"], "produtor": c["produtor"], "instaladas": c["instaladas"], "vivas": c["vivas"],
                        "latitude": c["lat"], "longitude": c["lon"], "poligono": None, "activista_id": None, "activista_proposto": None, "activa": True, "na_rega": c.get("na_rega"), "data_plantio": "2026-02-11"}
areas = list(vis.values())
NAG = next(e for e in EXP if e["id"] == "exp2027-nagamede")
erros = []
def mock(route):
    r = route.request; u = r.url
    def ok(b): route.fulfill(status=200, content_type="application/json", body=json.dumps(b))
    if "/auth/v1/token" in u:
        return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r",
                   "user": {"id": UID, "aud": "authenticated", "role": "authenticated", "email": "raul@rega-coco.example.com"}})
    if "/rest/v1/perfis" in u: return ok({"id": UID, "nome": "Raul Miquilage", "papel": "supervisor", "activista_id": None})
    if "/rest/v1/config" in u: return ok([{"chave": "rega_activa", "valor": "false"}])
    if "/rest/v1/areas" in u: return ok(areas if "offset=0" in u or "offset" not in u else [])
    if "/rpc/areas_expansao_lista" in u: return ok(EXP)
    return ok({}) if r.method != "GET" else ok([])
ok = True
def verifica(nome, cond, info=""):
    global ok
    print(("OK  " if cond else "FALHA ") + nome, info); ok = ok and bool(cond)
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(geolocation={"latitude": -10.75, "longitude": 40.47}, permissions=["geolocation"], viewport={"width": 390, "height": 760})
    ctx.route("**/unpkg.com/leaflet@1.9.4/dist/leaflet.js", lambda r: r.fulfill(path=f"{NM}/leaflet/dist/leaflet.js", content_type="application/javascript"))
    ctx.route("**/unpkg.com/leaflet@1.9.4/dist/leaflet.css", lambda r: r.fulfill(path=f"{NM}/leaflet/dist/leaflet.css", content_type="text/css"))
    ctx.route("**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/*", lambda r: r.fulfill(path=f"{NM}/@supabase/supabase-js/dist/umd/" + r.request.url.split("/")[-1], content_type="application/javascript"))
    ctx.route("**/*.tile.openstreetmap.org/**", lambda r: r.fulfill(status=204, body=""))
    ctx.route("**/server.arcgisonline.com/**", lambda r: r.fulfill(status=204, body=""))
    ctx.route("**/unpkg.com/leaflet-rotate**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=""))
    ctx.route("**/fgzdqnvobgfzjetbbxcm.supabase.co/**", mock)
    pg = ctx.new_page(); pg.add_init_script("localStorage.setItem('rega.lingua', %r); window.__REGA_ON = false" % LING)
    pg.on("pageerror", lambda e: erros.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.goto(APP); pg.wait_for_selector("#l-entrar", state="visible")
    pg.evaluate("document.querySelectorAll('button').forEach(b=>{if(/Técnico|Technician|Fundi/.test(b.textContent)&&b.offsetParent)b.click()})")
    pg.fill("#l-user", "raul"); pg.fill("#l-senha" if pg.is_visible("#l-senha") else "#l-pin", "abcdef1"); pg.click("#l-entrar")
    pg.wait_for_function("S.areas && S.areas.length && (S.expansao||[]).length", timeout=15000); pg.wait_for_timeout(2000)
    while pg.is_visible("#folha.on"): pg.evaluate("fecharFolha()"); pg.wait_for_timeout(300)
    pg.click("nav button[data-e=mapa]"); pg.wait_for_timeout(800)
    pg.evaluate("setVerAct('campos')"); pg.wait_for_timeout(300)
    # 1 tocar no botão abre a lista (e muda para a vista das áreas)
    pg.click("#ver-mapa button[data-v=exp]"); pg.wait_for_timeout(500)
    n = pg.locator("#dd-exp .dd-i").count(); t1 = pg.inner_text("#dd-exp")
    verifica("1 lista aberta com 9 opções", n == 9 and pg.evaluate("verAct()") == "exp", f"{n} | {t1[:160]!r}")
    if LING == "pt": verifica("1b textos", "Todas as áreas de expansão" in t1 and "8 áreas · 234 campos dentro" in t1 and "Olumbe · 765 ha · 70 campos dentro" in t1 and "sem comunidade" in t1)
    else:
        verifica("1b traduzido", "campos dentro" not in t1 and "Escolha" not in t1, t1[:200].replace("\n", " | "))
    if SHOT: pg.screenshot(path=f"{SHOT}/v309_1_lista_{LING}.png")
    # 2 escolher Nagamede
    pg.click("#dd-exp .dd-i[data-id=exp2027-nagamede]"); pg.wait_for_timeout(800)
    bt = pg.inner_text("#ver-mapa button[data-v=exp]")
    npol = pg.evaluate("camada.getLayers().filter(l=>l instanceof L.Polygon && l.options.color==='#ad1457').length")
    ncamp = pg.evaluate("S.areas.filter(a=>naExp(a.id)).length")
    dentro = pg.evaluate("(()=>{const b=mapa.getBounds();return " + json.dumps(NAG['poligono']) + ".every(([x,y])=>b.contains([y,x]))})()")
    verifica("2 Nagamede no mapa", "Nagamede" in bt and pg.locator("#dd-exp").count() == 0 and npol == 1 and ncamp == 70 and dentro, f"{bt!r} pol={npol} campos={ncamp} enquadrada={dentro}")
    if SHOT: pg.screenshot(path=f"{SHOT}/v309_2_mapa_{LING}.png")
    # 3 separador Campos: cartão e lista só com a área
    pg.click("nav button[data-e=lista]"); pg.wait_for_timeout(800)
    info = pg.inner_text("#exp-info") if pg.is_visible("#exp-info") else ""
    nit = pg.evaluate("document.querySelectorAll('#lista .item').length")
    tag = pg.evaluate("[...document.querySelectorAll('#lista .item')].slice(0,3).map(x=>x.innerText).join(' || ')")
    bl = pg.inner_text("#ver-lista button[data-v=exp]")
    if LING == "pt": verifica("3 Campos com Nagamede", "Nagamede" in bl and "70 campos dentro da área (31 estavam na rega)" in info and nit == 70 and "Dentro da área" in tag, f"{info!r} itens={nit}")
    else: verifica("3 Campos com Nagamede", "Nagamede" in bl and "campos dentro" not in info and nit == 70, f"{info!r} itens={nit}")
    if SHOT: pg.screenshot(path=f"{SHOT}/v309_3_campos_{LING}.png")
    # 4 escolher outra nos Campos e voltar ao mapa: enquadra a nova
    pg.click("#ver-lista button[data-v=exp]"); pg.wait_for_timeout(400)
    pg.click("#dd-exp .dd-i[data-id=exp-quiwia-beira-mar]"); pg.wait_for_timeout(500)
    nit2 = pg.evaluate("document.querySelectorAll('#lista .item').length")
    pg.click("nav button[data-e=mapa]"); pg.wait_for_timeout(800)
    qb = next(e for e in EXP if e["id"] == "exp-quiwia-beira-mar")
    dentro2 = pg.evaluate("(()=>{const b=mapa.getBounds();return " + json.dumps(qb['poligono']) + ".every(([x,y])=>b.contains([y,x]))})()")
    verifica("4 outra área a partir dos Campos", nit2 == len([c for c in qb["campos"] if c.get("lat") is not None]) and dentro2 and "Quiwia beira-mar" in pg.inner_text("#ver-mapa button[data-v=exp]"), f"itens={nit2} enquadrada={dentro2}")
    # 5 a escolha fica no telefone; «Todas» repõe
    pg.reload(); pg.wait_for_function("S.areas && S.areas.length && (S.expansao||[]).length", timeout=15000); pg.wait_for_timeout(1500)
    while pg.is_visible("#folha.on"): pg.evaluate("fecharFolha()"); pg.wait_for_timeout(300)
    pg.click("nav button[data-e=mapa]"); pg.wait_for_timeout(600)
    ficou = "Quiwia beira-mar" in pg.inner_text("#ver-mapa button[data-v=exp]")
    pg.click("#ver-mapa button[data-v=exp]"); pg.wait_for_timeout(400)
    pg.click("#dd-exp .dd-i[data-id='']"); pg.wait_for_timeout(600)
    npol2 = pg.evaluate("camada.getLayers().filter(l=>l instanceof L.Polygon && l.options.color==='#ad1457').length")
    verifica("5 fica no telefone; Todas repõe", ficou and npol2 == 8, f"ficou={ficou} pol={npol2}")
    # 6 tocar fora fecha a lista
    pg.click("#ver-mapa button[data-v=exp]"); pg.wait_for_timeout(300)
    pg.mouse.click(200, 600); pg.wait_for_timeout(300)
    verifica("6 tocar fora fecha", pg.locator("#dd-exp").count() == 0)
    verifica("sem erros", not erros, erros)
    b.close(); srv.terminate()
print("RESULTADO", "OK" if ok else "FALHA")
