# v312 (01/12/2026, Valdo): 1) prioritária a amarelo com contorno escuro (o verde perdia-se no satélite);
# 2) escolhida Mbuize, o mapa voltava para onde ele estava na leitura seguinte do GPS. Dados reais de 01/12. LING=en / sw. SHOT=pasta.
import json, subprocess, time, sys, os
from playwright.sync_api import sync_playwright
LING = os.environ.get("LING", "pt"); SHOT = os.environ.get("SHOT")
APP = "http://localhost:8913/"
NM = "/home/claude/rega-test/node_modules"
AQUI = os.path.dirname(os.path.abspath(__file__))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8913", "--directory", os.path.dirname(AQUI)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
UID = "22222222-2222-2222-2222-222222222222"
EXP = json.load(open(os.path.join(AQUI, "dados_v309_expansao.json")))
for e in EXP:
    if e["id"] in ("exp-mbuize", "exp-grandes-areas"): e["estado"] = "prioritaria"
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
    ctx = b.new_context(geolocation={"latitude": -10.85118, "longitude": 40.5136}, permissions=["geolocation"], viewport={"width": 390, "height": 760})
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
    # 1 o ponto azul à vista (como o Valdo, perto de Mondlane)
    pg.click("#b-centrar"); pg.wait_for_timeout(1200)
    verifica("1 ponto azul à vista", pg.evaluate("!!S.pos && mapa.getBounds().contains(S.pos)"))
    # 2 escolher Mbuize e o GPS dá outra leitura: o mapa fica em Mbuize
    pg.click("#ver-mapa button[data-v=exp]"); pg.wait_for_timeout(400)
    pg.click("#dd-exp .dd-i[data-id=exp-mbuize]"); pg.wait_for_timeout(900)
    ctx.set_geolocation({"latitude": -10.85125, "longitude": 40.51368}); pg.wait_for_timeout(1800)
    ctx.set_geolocation({"latitude": -10.85130, "longitude": 40.51372}); pg.wait_for_timeout(1800)
    MB = next(e for e in EXP if e["id"] == "exp-mbuize")
    dentro = pg.evaluate("(()=>{const b=mapa.getBounds();return " + json.dumps(MB['poligono']) + ".every(([x,y])=>b.contains([y,x]))})()")
    c = pg.evaluate("(()=>{const c=mapa.getCenter();return [c.lat.toFixed(3),c.lng.toFixed(3)]})()")
    verifica("2 Mbuize continua no mapa depois do GPS", dentro and pg.evaluate("S.pos[0]") < -10.85, f"centro={c}")
    if SHOT: pg.screenshot(path=f"{SHOT}/v312_mbuize_{LING}.png")
    # 3 amarelo com contorno escuro
    am = pg.evaluate("camada.getLayers().filter(l=>l instanceof L.Polygon && l.options.color==='#ffd600').length")
    ha = pg.evaluate("camada.getLayers().filter(l=>l instanceof L.Polygon && l.options.color==='#212121').length")
    et = pg.evaluate("getComputedStyle(document.querySelector('.ic-exp.ic-prioritaria')).backgroundColor")
    verifica("3 prioritária amarela com contorno", am == 1 and ha == 1 and et == "rgb(255, 214, 0)", f"amarelo={am} contorno={ha} etiqueta={et}")
    # 4 com «Todas»: as duas prioritárias amarelas; legenda amarela
    pg.click("#ver-mapa button[data-v=exp]"); pg.wait_for_timeout(400); pg.click("#dd-exp .dd-i[data-id='']"); pg.wait_for_timeout(900)
    am = pg.evaluate("camada.getLayers().filter(l=>l instanceof L.Polygon && l.options.color==='#ffd600').length")
    lg = pg.evaluate("[...document.querySelectorAll('#leg-exp i.b')].some(i=>i.style.borderColor==='rgb(255, 214, 0)')")
    verifica("4 duas prioritárias e legenda", am == 2 and lg, f"{am} {lg}")
    # 5 o mapa continua a acompanhar quem anda: centrado no ponto azul, a pessoa sai do ecrã → o mapa vai atrás
    pg.click("#b-centrar"); pg.wait_for_timeout(1200)
    ctx.set_geolocation({"latitude": -10.80, "longitude": 40.56}); pg.wait_for_timeout(2500)
    verifica("5 o mapa acompanha quem anda", pg.evaluate("mapa.getBounds().contains(S.pos)"), pg.evaluate("[S.pos, mapa.getCenter()]"))
    # 6 a pergunta da água reformulada (v312)
    pg.evaluate("ecraRegExp('exp-mbuize')"); pg.wait_for_timeout(600)
    tf = pg.inner_text("#folha")
    if LING == "pt": verifica("6 pergunta da água", "Se for preciso abrir um furo ou poço, quem fica responsável?" in tf and "O dono da área" in tf and "Ainda não se sabe" in tf and "Quem faz ou paga" not in tf and "Até quando fica pronto o furo ou poço?" in tf and "Prazo para a água" not in tf)
    else: verifica("6 pergunta traduzida", "furo ou poço" not in tf and "Ainda não se sabe" not in tf, tf[:120])
    if SHOT: pg.screenshot(path=f"{SHOT}/v312_form_{LING}.png", full_page=True)
    pg.evaluate("fecharFolha()")
    verifica("sem erros", not erros, erros[:3])
    b.close(); srv.terminate()
    print("TUDO OK" if ok else "HÁ FALHAS"); sys.exit(0 if ok else 1)
