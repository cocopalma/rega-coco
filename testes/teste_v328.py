# v328 (04/12/2026, Valdo: «Pode ser sim»): avaliação da área de expansão com só uma parte limpa aceita uma área medida e a outra estimada
# (ex.: medir a parte limpa e escrever a estimativa da área total, grande demais para andar à volta). LING=en / sw.
import json, subprocess, time, sys, os
from playwright.sync_api import sync_playwright
LING = os.environ.get("LING", "pt"); SHOT = os.environ.get("SHOT")
APP = "http://localhost:8928/"
NM = "/home/claude/rega-test/node_modules"
FOTO = "/home/claude/rega-test/foto_teste.jpg"
AQUI = os.path.dirname(os.path.abspath(__file__))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8928", "--directory", os.path.dirname(AQUI)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
CHAM = []; REG = []; UP = []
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
    pg = ctx.new_page(); pg.add_init_script("localStorage.setItem('rega.lingua', %r); window.__REGA_ON = false" % LING)
    pg.on("pageerror", lambda e: erros.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.goto(APP); pg.wait_for_selector("#l-entrar", state="visible")
    pg.evaluate("document.querySelectorAll('button').forEach(b=>{if(/Técnico|Technician|Fundi/.test(b.textContent)&&b.offsetParent)b.click()})")
    pg.fill("#l-user", "paulo"); pg.fill("#l-senha" if pg.is_visible("#l-senha") else "#l-pin", "abcdef1"); pg.click("#l-entrar")
    pg.wait_for_function("S.areas && S.areas.length && (S.expansao||[]).length", timeout=15000); pg.wait_for_timeout(2000)
    while pg.is_visible("#folha.on"): pg.evaluate("fecharFolha()"); pg.wait_for_timeout(300)
    pg.click("nav button[data-e=mapa]"); pg.wait_for_timeout(800)
    pg.click("#ver-mapa button[data-v=exp]"); pg.wait_for_timeout(500)
    pg.evaluate("fichaExpansao('exp-mbuize')"); pg.wait_for_timeout(300)
    pg.click("#exp-reg"); pg.wait_for_selector("#rx2-ok")
    pg.click("#rx2-limp .chip[data-v=parcial]"); pg.click("#rx2-agua .chip[data-v=poco]")
    pg.click("#rx2-ok"); pg.wait_for_timeout(200); v0 = pg.inner_text("#rx2-msg")
    # só a estimativa da área total: falta a parte limpa
    pg.evaluate("document.querySelector('#rx2-med details').open = true")
    pg.fill("#rx2-hat", "40"); pg.click("#rx2-ok"); pg.wait_for_timeout(200); v1 = pg.inner_text("#rx2-msg")
    verifica("1 sem nada pede as duas; com só a total pede a parte limpa", v0 and v1 and v0 != v1 and not REG, f"{v0!r} | {v1!r}")
    # mede a parte limpa e mantém a estimativa da total
    pg.click("#rx2-m-limpa"); pg.wait_for_selector("#md-ir")
    pg.evaluate("S.medir.final = %s; gravarMedicao()" % json.dumps(QUADRADO(40.55, -10.6, 0.002)))
    pg.wait_for_selector("#rx2-ok"); pg.wait_for_timeout(600)
    mant = pg.input_value("#rx2-hat")
    if SHOT: pg.screenshot(path=f"{SHOT}/v328_form_{LING}.png", full_page=True)
    pg.click("#rx2-ok"); pg.wait_for_timeout(2500)
    x = REG[-1] if REG else {}
    verifica("2 grava: parte limpa medida e área total estimada", mant == "40" and REG and x.get("area_limpa_m2", 0) > 40000 and x.get("ha_possiveis") == 40
             and x.get("area_total_m2") is None and x.get("ha_limpos") is None and len(x.get("poligono_limpo") or []) == 4,
             f"hat={mant} { {k: x.get(k) for k in ['area_limpa_m2','ha_limpos','area_total_m2','ha_possiveis']} }")
    aval = pg.inner_text("#exp-aval") if pg.locator("#exp-aval").count() else ""
    verifica("3 ficha: parte limpa (medida) e área total (estimativa)", aval.count("ha") >= 2, aval.replace("\n", " | ")[:300])
    # o contrário: total medida e parte limpa estimada
    pg.evaluate("fichaExpansao('exp-mbuize')"); pg.wait_for_timeout(300); pg.click("#exp-reg"); pg.wait_for_selector("#rx2-ok")
    pg.click("#rx2-limp .chip[data-v=parcial]"); pg.click("#rx2-agua .chip[data-v=nenhuma]")
    pg.click("#rx2-m-total"); pg.wait_for_selector("#md-ir")
    pg.evaluate("S.medir.final = %s; gravarMedicao()" % json.dumps(QUADRADO(40.549, -10.601, 0.004)))
    pg.wait_for_selector("#rx2-ok"); pg.wait_for_timeout(600)
    pg.click("#rx2-ok"); pg.wait_for_timeout(200); v2 = pg.inner_text("#rx2-msg")
    pg.evaluate("document.querySelector('#rx2-med details').open = true"); pg.fill("#rx2-hal", "3,5" if False else "3.5")
    n = len(REG); pg.click("#rx2-ok"); pg.wait_for_timeout(2500)
    y = REG[-1] if len(REG) > n else {}
    verifica("4 só a total medida pede a parte limpa; com a estimativa grava", v2 and y.get("ha_limpos") == 3.5 and y.get("area_total_m2", 0) > 100000, f"{v2!r} {y.get('ha_limpos')} {y.get('area_total_m2')}")
    verifica("sem erros", not erros, erros)
    b.close(); srv.terminate()
print("RESULTADO", "OK" if ok else "FALHA")
