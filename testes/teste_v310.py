# v310 (01/12/2026, Valdo: «coloca um botao para eu retirar as areas de expansao que eu quiser retirar»): só o gestor principal retira e repõe.
# Dados das 8 áreas em testes/dados_v309_expansao.json. PAPEL=supervisor (não vê os botões). LING=en / sw. SHOT=pasta para capturas.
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
vis = {}
for e in EXP:
    for c in e.get("campos") or []:
        if c.get("lat") is None: continue
        vis[c["id"]] = {"id": c["id"], "pr": c["pr"], "area_n": c["area_n"], "comunidade": c["comunidade"], "produtor": c["produtor"], "instaladas": c["instaladas"], "vivas": c["vivas"],
                        "latitude": c["lat"], "longitude": c["lon"], "poligono": None, "activista_id": None, "activista_proposto": None, "activa": True, "na_rega": c.get("na_rega"), "data_plantio": "2026-02-11"}
areas = list(vis.values())
NAG = next(e for e in EXP if e["id"] == "exp2027-nagamede")
erros = []
PAPEL = os.environ.get("PAPEL", "gestor")
RET = {}   # id -> motivo
CHAM = []
def mock(route):
    r = route.request; u = r.url
    def ok(b): route.fulfill(status=200, content_type="application/json", body=json.dumps(b))
    if "/auth/v1/token" in u:
        return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r",
                   "user": {"id": UID, "aud": "authenticated", "role": "authenticated", "email": "raul@rega-coco.example.com"}})
    if "/rest/v1/perfis" in u: return ok({"id": UID, "nome": "Etevaldo Cheveia (Valdo)", "papel": PAPEL, "activista_id": None, "gere_acessos": True, "so_teste": False})
    if "/rest/v1/config" in u: return ok([{"chave": "rega_activa", "valor": "false"}])
    if "/rest/v1/areas" in u: return ok(areas if "offset=0" in u or "offset" not in u else [])
    if "/rpc/areas_expansao_lista" in u: return ok([e for e in EXP if e["id"] not in RET])
    if "/rpc/retirar_areas_expansao" in u:
        a = json.loads(r.post_data); CHAM.append(("retirar", a))
        if len(a["p_motivo"].strip()) < 3: return route.fulfill(status=400, content_type="application/json", body=json.dumps({"message": "Escreva o motivo"}))
        for i in a["p_ids"]: RET[i] = a["p_motivo"]
        return ok({"retiradas": len(a["p_ids"])})
    if "/rpc/repor_area_expansao" in u:
        a = json.loads(r.post_data); CHAM.append(("repor", a)); RET.pop(a["p_id"], None); return ok({"repostas": 1})
    if "/rpc/areas_expansao_retiradas" in u:
        return ok([{"id": e["id"], "nome": e["nome"], "comunidade": e["comunidade"], "removida_em": "2026-12-01T12:00:00+00:00", "por": "Etevaldo Cheveia (Valdo)", "motivo": RET[e["id"]]} for e in EXP if e["id"] in RET])
    return ok({}) if r.method != "GET" else ok([])
ok = True
def verifica(nome, cond, info=""):
    global ok
    print(("OK  " if cond else "FALHA ") + nome, info); ok = ok and bool(cond)
PT = ["Retirar", "Escolha", "Áreas retiradas", "campos dentro", "Motivo", "Repor", "Retirada a"]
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
    pg.fill("#l-user", "valdo"); pg.fill("#l-senha" if pg.is_visible("#l-senha") else "#l-pin", "abcdef1"); pg.click("#l-entrar")
    pg.wait_for_function("S.areas && S.areas.length && (S.expansao||[]).length", timeout=15000); pg.wait_for_timeout(2000)
    while pg.is_visible("#folha.on"): pg.evaluate("fecharFolha()"); pg.wait_for_timeout(300)
    pg.click("nav button[data-e=mapa]"); pg.wait_for_timeout(800)
    pg.click("#ver-mapa button[data-v=exp]"); pg.wait_for_timeout(500)
    tem = pg.locator("#dd-ret").count() == 1
    if PAPEL != "gestor":
        pg.evaluate("fecharListaExp(); fichaExpansao('exp-mbuize')"); pg.wait_for_timeout(400)
        verifica("supervisor não vê os botões", not tem and pg.locator("#exp-ret").count() == 0)
    else:
        verifica("1 «Retirar áreas de expansão…» no fim da lista", tem, pg.inner_text("#dd-ret") if tem else "")
        if SHOT: pg.screenshot(path=f"{SHOT}/v310_1_lista_{LING}.png")
        pg.click("#dd-ret"); pg.wait_for_selector("#rx-ok"); pg.wait_for_timeout(600)
        n = pg.locator("#rx-lista input[type=checkbox]").count()
        verifica("2 folha com as 8 áreas", n == 8 and pg.locator("#dd-exp").count() == 0, f"{n}")
        pg.click("#rx-ok"); pg.wait_for_timeout(300)
        m1 = pg.inner_text("#rx-msg")
        pg.check("#rx-lista input[value=exp-mbuize]"); pg.check("#rx-lista input[value=exp-mondlane-200ha]"); pg.click("#rx-ok"); pg.wait_for_timeout(300)
        m2 = pg.inner_text("#rx-msg")
        verifica("3 pede área e motivo", m1 and m2 and not CHAM, f"{m1!r} {m2!r}")
        pg.fill("#rx-mot", "Áreas repetidas"); pg.click("#rx-ok"); pg.wait_for_timeout(1200)
        nexp = pg.evaluate("S.expansao.length"); npol = pg.evaluate("camada.getLayers().filter(l=>l instanceof L.Polygon && l.options.color==='#ad1457').length")
        rt = pg.inner_text("#rx-ret") if pg.is_visible("#rx-ret") else ""
        verifica("4 retiradas: 6 no mapa e 2 em «Áreas retiradas»", CHAM and CHAM[-1][1]["p_ids"] == ["exp-mbuize", "exp-mondlane-200ha"] and nexp == 6 and npol == 6 and pg.locator("#rx-lista input").count() == 6 and pg.locator(".rx-rep").count() == 2, f"exp={nexp} pol={npol} | {rt[:160]!r}")
        if LING == "pt": verifica("4b texto das retiradas", "Áreas repetidas" in rt and "Etevaldo" in rt and "Mbuize" in rt)
        else: verifica("4b traduzido", not any(t in pg.inner_text("#folha") for t in PT), pg.inner_text("#folha")[:400].replace("\n", " | "))
        if SHOT: pg.screenshot(path=f"{SHOT}/v310_2_folha_{LING}.png", full_page=True)
        pg.click(".rx-rep[data-id=exp-mbuize]"); pg.wait_for_timeout(1500)
        nexp2 = pg.evaluate("S.expansao.length")
        verifica("5 repor Mbuize", CHAM[-1][0] == "repor" and nexp2 == 7 and pg.locator(".rx-rep").count() == 1, f"exp={nexp2}")
        # 6 a área escolhida retirada deixa de estar escolhida; botão na ficha da área
        pg.evaluate("fecharFolha(); escolherExp('exp2027-nagamede')"); pg.wait_for_timeout(500)
        pg.evaluate("fichaExpansao('exp2027-nagamede')"); pg.wait_for_timeout(400)
        pg.click("#exp-ret"); pg.wait_for_selector("#rx-ok"); pg.wait_for_timeout(400)
        pre = pg.evaluate("document.querySelector('#rx-lista input[value=exp2027-nagamede]').checked")
        pg.fill("#rx-mot", "teste"); pg.click("#rx-ok"); pg.wait_for_timeout(1200)
        verifica("6 ficha: área já marcada; retirada a escolhida volta a «Todas»", pre and pg.evaluate("expSel()") is None and pg.evaluate("S.expansao.length") == 6, f"pre={pre}")
    verifica("sem erros", not erros, erros)
    b.close(); srv.terminate()
print("RESULTADO", "OK" if ok else "FALHA")
