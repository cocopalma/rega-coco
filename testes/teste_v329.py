# v329 (04/12/2026, Valdo): evidência georeferenciada do trabalho nas áreas de expansão (regista-se também fora da área, com aviso),
# pontos no mapa, avaliação com GPS obrigatório e fotografias carimbadas com a coordenada. Servidor simulado. LING=en / sw.
import json, subprocess, time, sys, os
from playwright.sync_api import sync_playwright
LING = os.environ.get("LING", "pt"); SHOT = os.environ.get("SHOT")
APP = "http://localhost:8929/"
NM = "/home/claude/rega-test/node_modules"
FOTO = "/home/claude/rega-test/foto_teste.jpg"
AQUI = os.path.dirname(os.path.abspath(__file__))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8929", "--directory", os.path.dirname(AQUI)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
UID = "22222222-2222-2222-2222-222222222222"
EXP = json.load(open(os.path.join(AQUI, "dados_v309_expansao.json")))
for e in EXP:
    if e["id"] == "exp-muangaza-ali-suale": e.update(estado="descartada", estado_condicao="Reunião de 01/12/2026: descartada (Valdo).", estado_em="2026-12-01T16:30:00+00:00", estado_por="Etevaldo Cheveia (Valdo)")
    if e["id"] == "exp2027-quirinde": e.update(estado="espera", estado_condicao="Entra se a área estiver limpa (plantio previsto para Fevereiro).", estado_em="2026-12-01T16:30:00+00:00", estado_por="Etevaldo Cheveia (Valdo)")
vis = {}
for e in EXP:
    for c in e.get("campos") or []:
        if c.get("lat") is None: continue
        vis[c["id"]] = {"id": c["id"], "pr": c["pr"], "area_n": c["area_n"], "comunidade": c["comunidade"], "produtor": c["produtor"], "instaladas": c["instaladas"], "vivas": c["vivas"],
                        "latitude": c["lat"], "longitude": c["lon"], "poligono": None, "activista_id": None, "activista_proposto": None, "activa": True, "na_rega": c.get("na_rega"), "data_plantio": "2026-02-11"}
areas = list(vis.values())
erros = []
PAPEL = os.environ.get("PAPEL", "gestor")
CHAM = []; REG = []; UP = []; EV = []
def mock(route):
    r = route.request; u = r.url
    def ok(b): route.fulfill(status=200, content_type="application/json", body=json.dumps(b))
    if "/auth/v1/token" in u:
        return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r",
                   "user": {"id": UID, "aud": "authenticated", "role": "authenticated", "email": "raul@rega-coco.example.com"}})
    if "/rest/v1/perfis" in u: return ok({"id": UID, "nome": "Paulo Teste", "papel": PAPEL, "activista_id": None, "gere_acessos": PAPEL == "gestor", "so_teste": False})
    if "/rest/v1/config" in u: return ok([{"chave": "rega_activa", "valor": "false"}])
    if "/rest/v1/areas" in u: return ok(areas if "offset=0" in u or "offset" not in u else [])
    if "/rpc/areas_expansao_lista" in u:
        return ok([dict(e, ultimo=dict(REG[-1], quem="Paulo Teste"), n_registos=1) if REG and e["id"] == REG[-1]["area_id"] else e for e in EXP])
    if "/rpc/definir_estado_expansao" in u:
        a = json.loads(r.post_data); CHAM.append(("estado", a)); return ok({"estado": a["p_estado"]})
    if "/rpc/gravar_registo_expansao" in u:
        a = json.loads(r.post_data); REG.append(a["p"]); return ok({"ok": True})
    if "/rpc/registos_expansao" in u: return ok([])
    if "/rpc/expansao_pontos" in u:
        return ok([dict(x, quem="Paulo Teste", meu=True, dist_m=x.get("_d", 0)) for x in EV] + [dict(id=x["id"], area_id=x["area_id"], tipo="avaliacao", feito_em=x["feito_em"], lat=x["lat"], lon=x["lon"], dist_m=x.get("dist_m"), quem="Paulo Teste", fotos=[]) for x in REG if x.get("lat") is not None])
    if "/rpc/gravar_evidencia_expansao" in u:
        a = json.loads(r.post_data)["p"]; EV.append(a); return ok({"ok": True})
    if "/storage/v1/object/rega-fotos/" in u and r.method == "POST":
        UP.append(u.split("/rega-fotos/")[1]); return ok({"Key": "rega-fotos/" + u.split("/rega-fotos/")[1]})
    return ok({}) if r.method != "GET" else ok([])
ok = True
def verifica(nome, cond, info=""):
    global ok
    print(("OK  " if cond else "FALHA ") + nome, info); ok = ok and bool(cond)
PT = ["Avaliação no campo", "Registar a avaliação", "Em espera", "Descartada", "Condição", "Limpeza", "Medir a parte limpa", "Medir a área total", "Água (obrigatório)", "Outras informações", "Situação do dono", "Por medir"]
QUADRADO = lambda lon, lat, d: [[lon, lat], [lon + d, lat], [lon + d, lat + d], [lon, lat + d]]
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
    pg = ctx.new_page(); pg.add_init_script("localStorage.setItem('rega.lingua', %r); window.__REGA_ON = false" % LING); pg.add_init_script("window.__POS = {latitude: -10.75, longitude: 40.47, accuracy: 5}; const __g = { getCurrentPosition(ok) { setTimeout(() => ok({ coords: { ...window.__POS }, timestamp: Date.now() }), 50); }, watchPosition(ok) { return setInterval(() => ok({ coords: { ...window.__POS }, timestamp: Date.now() }), 300); }, clearWatch(i) { clearInterval(i); } }; Object.defineProperty(navigator, 'geolocation', { value: __g, configurable: true });")
    pg.on("pageerror", lambda e: erros.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.goto(APP); pg.wait_for_selector("#l-entrar", state="visible")
    pg.evaluate("document.querySelectorAll('button').forEach(b=>{if(/Técnico|Technician|Fundi/.test(b.textContent)&&b.offsetParent)b.click()})")
    pg.fill("#l-user", "paulo"); pg.fill("#l-senha" if pg.is_visible("#l-senha") else "#l-pin", "abcdef1"); pg.click("#l-entrar")
    pg.wait_for_function("S.areas && S.areas.length && (S.expansao||[]).length", timeout=15000); pg.wait_for_timeout(2000)
    while pg.is_visible("#folha.on"): pg.evaluate("fecharFolha()"); pg.wait_for_timeout(300)
    pg.click("nav button[data-e=mapa]"); pg.wait_for_timeout(800)
    pg.click("#ver-mapa button[data-v=exp]"); pg.wait_for_timeout(500)
    PT = ["Trabalho registado na área", "Registar trabalho na área", "Está fora da área", "Trabalho feito", "Reunião com o dono", "Cada fotografia fica", "Ler de novo a posição"]
    pg.evaluate("window.__CARIMBOS = []; const _c = carimbarFoto; window.carimbarFoto = async (f, m, p) => { window.__CARIMBOS.push(p || null); return _c(f, m, p); }; 0")
    pg.evaluate("fichaExpansao('exp-mbuize')"); pg.wait_for_timeout(400)
    verifica("1 ficha: cartão do trabalho registado com o botão", pg.locator("#exp-evid").count() == 1 and pg.locator("#exp-ev").count() == 1, pg.inner_text("#exp-evid")[:120].replace("\n", " | "))
    # 2 fora da área (Mbuize fica a ~14 km da posição do teste): aviso e regista na mesma
    pg.evaluate("S.fix = null"); pg.click("#exp-ev")
    pg.wait_for_selector("#ev-ok", timeout=30000)
    av = pg.inner_text("#folha .msg")
    if LING != "pt": verifica("2a traduzido", not any(t in pg.inner_text("#folha") for t in PT), pg.inner_text("#folha")[:400].replace("\n", " | "))
    if SHOT: pg.screenshot(path=f"{SHOT}/v329_fora_{LING}.png", full_page=True)
    pg.click("#ev-ok"); pg.wait_for_timeout(200); m1 = pg.inner_text("#ev-msg")
    pg.click("#ev-tipo .chip[data-v=outro]"); pg.click("#ev-ok"); pg.wait_for_timeout(200); m2 = pg.inner_text("#ev-msg")
    pg.fill("#ev-outro", "Conversa com vizinhos"); pg.click("#ev-ok"); pg.wait_for_timeout(200); m3 = pg.inner_text("#ev-msg")
    pg.set_input_files("#ev-f", FOTO); pg.wait_for_timeout(1000)
    pg.fill("#ev-obs", "Registo de teste fora")
    pg.click("#ev-ok"); pg.wait_for_timeout(3000)
    x = EV[-1] if EV else {}
    verifica("2 fora: aviso com a distância; pede tipo, texto e fotografia; grava com a posição e 1 fotografia",
             ("km" in av) and m1 and m2 and m3 and len({m1, m2, m3}) == 3 and x.get("tipo") == "outro" and x.get("tipo_outro") == "Conversa com vizinhos"
             and abs(x.get("lat", 0) + 10.75) < 0.001 and len(x.get("fotos") or []) == 1 and x["fotos"][0].endswith(".jpg") and "/expev-" in x["fotos"][0] and "dist_m" not in x,
             f"{av[:90]!r} | {m1!r} {m2!r} {m3!r} | { {k: x.get(k) for k in ['tipo','tipo_outro','lat','fotos']} }")
    car = pg.evaluate("window.__CARIMBOS")
    verifica("3 fotografia carimbada com a posição lida", car and car[-1] and abs(car[-1]["lat"] + 10.75) < 0.001, str(car))
    # 4 dentro da área: ponto no centro da Mbuize
    c = pg.evaluate("centroPol(S.expansao.find(e=>e.id==='exp-mbuize').poligono)")
    pg.evaluate("window.__POS = {latitude: %f, longitude: %f, accuracy: 5}" % (c[0], c[1])); pg.evaluate("S.fix = null"); pg.wait_for_timeout(300)
    pg.evaluate("fichaExpansao('exp-mbuize')"); pg.wait_for_timeout(300); pg.click("#exp-ev")
    pg.wait_for_selector("#ev-ok", timeout=30000)
    dentro = pg.evaluate("document.querySelector('#folha .msg.ok') !== null && document.querySelector('#folha .msg.erro') === null")
    pg.click("#ev-tipo .chip[data-v=limpeza]"); pg.set_input_files("#ev-f", FOTO); pg.wait_for_timeout(1000); pg.set_input_files("#ev-f", FOTO); pg.wait_for_timeout(1000)
    pg.click("#ev-ok"); pg.wait_for_timeout(3000)
    y = EV[-1] if len(EV) > 1 else {}
    verifica("4 dentro: aviso verde; grava limpeza com 2 fotografias", dentro and y.get("tipo") == "limpeza" and len(y.get("fotos") or []) == 2, str({k: y.get(k) for k in ['tipo', 'fotos']}))
    # 5 mapa: pontos na área (o de fora com anel vermelho)
    EV[0]["_d"] = 14000.5
    pg.evaluate("carregarExpansao()"); pg.wait_for_timeout(1200)
    pg.evaluate("fecharFolha(); mudar('mapa')"); pg.wait_for_timeout(500); pg.click("#ver-mapa button[data-v=exp]"); pg.wait_for_timeout(400); pg.evaluate("fecharListaExp && fecharListaExp(); desenharMapa()"); pg.wait_for_timeout(600)
    n_ev = pg.locator(".leaflet-marker-icon .ic-ev").count(); n_fora = pg.locator(".leaflet-marker-icon .ic-ev.fora").count(); lab = pg.inner_text(".ic-ev-d") if pg.locator(".ic-ev-d").count() else ""
    leg = pg.evaluate("$('#leg-ev').style.display")
    verifica("5 mapa: 2 pontos, 1 com anel vermelho e a distância; linha na legenda", n_ev == 2 and n_fora == 1 and "km" in lab and leg == "", f"{n_ev} {n_fora} {lab!r} leg={leg!r}")
    if SHOT: pg.evaluate("mapa.setView([%f,%f], 12); 0" % (c[0], c[1])); pg.wait_for_timeout(500); pg.screenshot(path=f"{SHOT}/v329_mapa_{LING}.png")
    # 6 ficha do ponto de fora
    pg.evaluate("fichaPontoExp(%r)" % EV[0]["id"]); pg.wait_for_timeout(300)
    fp = pg.inner_text("#folha")
    verifica("6 ficha do ponto: fora da área, a distância, quem e posição", pg.locator("#folha .msg.erro").count() == 1 and "14" in fp and "Paulo Teste" in fp and "-10.75" in fp, fp[:200].replace("\n", " | "))
    if SHOT: pg.screenshot(path=f"{SHOT}/v329_ponto_{LING}.png", full_page=True)
    # 7 avaliação: GPS no momento, ponto no mapa
    pg.evaluate("fichaExpansao('exp-mbuize')"); pg.wait_for_timeout(300); pg.click("#exp-reg"); pg.wait_for_selector("#rx2-ok"); pg.wait_for_timeout(1500)
    pos = pg.inner_text("#rx2-pos")
    pg.click("#rx2-limp .chip[data-v=limpa]"); pg.click("#rx2-agua .chip[data-v=poco]"); pg.set_input_files("#rx2-f", FOTO); pg.wait_for_timeout(1000)
    pg.click("#rx2-ok"); pg.wait_for_timeout(3000)
    z = REG[-1] if REG else {}
    verifica("7 avaliação: mostra a posição; grava com lat, lon e distância 0; fotografia carimbada", pos.strip() != "" and abs(z.get("lat", 0) - c[0]) < 0.001 and z.get("dist_m") == 0 and len(z.get("fotos") or []) == 1 and pg.evaluate("window.__CARIMBOS.length") >= 4, f"{pos[:80]!r} {z.get('lat')} {z.get('dist_m')}")
    pg.evaluate("carregarExpansao()"); pg.wait_for_timeout(1000)
    verifica("8 a avaliação aparece nos pontos", any(p.get("tipo") == "avaliacao" for p in pg.evaluate("pontosExp()")))
    verifica("sem erros", not erros, erros)
    b.close(); srv.terminate()
print("RESULTADO", "OK" if ok else "FALHA")
