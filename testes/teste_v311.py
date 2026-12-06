# v311 (01/12/2026, Valdo, depois da reunião «Revisão das áreas de expansão de plantio»): estado de cada área (Em avaliação / Prioritária /
# Em espera / Descartada; só o gestor muda) e avaliação no campo (limpeza, medição da parte limpa e da área total, água, dono, o que falta,
# outras informações, até 4 fotografias; técnico, supervisor e gestor; sem rede pela fila filaExp).
# Dados das áreas em testes/dados_v309_expansao.json. PAPEL=supervisor / tecnico (não muda o estado). LING=en / sw. SHOT=pasta para capturas.
import json, subprocess, time, sys, os
from playwright.sync_api import sync_playwright
LING = os.environ.get("LING", "pt"); SHOT = os.environ.get("SHOT")
APP = "http://localhost:8914/"
NM = "/home/claude/rega-test/node_modules"
FOTO = "/home/claude/rega-test/foto_teste.jpg"
AQUI = os.path.dirname(os.path.abspath(__file__))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8914", "--directory", os.path.dirname(AQUI)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
    # 1 lista: a descartada no fim, com a etiqueta; mapa com as cores do estado
    ultimo = pg.evaluate("[...document.querySelectorAll('#dd-exp .dd-i[data-id]')].filter(x=>x.dataset.id).pop()?.dataset.id")
    txt = pg.inner_text("#dd-exp")
    cores = pg.evaluate("camada.getLayers().filter(l=>l instanceof L.Polygon).map(l=>l.options.color)")
    verifica("1 lista: Muangaza (descartada) no fim; cores no mapa", ultimo == "exp-muangaza-ali-suale" and "#9e9e9e" in cores and "#ef8f00" in cores and cores.count("#ad1457") == 6, f"{ultimo} {cores}")
    if SHOT: pg.screenshot(path=f"{SHOT}/v311_1_lista_{LING}.png")
    pg.evaluate("fecharListaExp()")
    # 2 ficha da Quirinde: estado em espera com a condição
    pg.evaluate("fichaExpansao('exp2027-quirinde')"); pg.wait_for_timeout(500)
    est = pg.inner_text("#exp-estado")
    tem_mudar = pg.locator("#exp-mudar-estado").count() == 1; tem_reg = pg.locator("#exp-reg").count() == 1
    verifica("2 ficha: estado e botões pelo papel", (("Em espera" in est and "Fevereiro" in est) if LING == "pt" else "Fevereiro" in est) and tem_mudar == (PAPEL == "gestor") and tem_reg, est.replace("\n", " | "))
    if SHOT: pg.screenshot(path=f"{SHOT}/v311_2_ficha_{LING}.png", full_page=True)
    if PAPEL == "gestor":
        # 3 mudar o estado da Mbuize: em espera exige condição
        pg.evaluate("ecraEstadoExp('exp-mbuize')"); pg.wait_for_timeout(300)
        pg.click("#ex-est .chip[data-v=espera]"); pg.fill("#ex-cond", ""); pg.click("#ex-ok"); pg.wait_for_timeout(300)
        m1 = pg.inner_text("#ex-msg")
        pg.fill("#ex-cond", "Entra se o dono limpar mais 10 ha"); pg.click("#ex-ok"); pg.wait_for_timeout(800)
        e = pg.evaluate("S.expansao.find(x=>x.id==='exp-mbuize')")
        verifica("3 estado: pede a condição; grava", m1 and CHAM and CHAM[-1][1] == {"p_id": "exp-mbuize", "p_estado": "espera", "p_condicao": "Entra se o dono limpar mais 10 ha"} and e["estado"] == "espera", m1)
    # 4 avaliação: validações, medir as duas partes, fotografias, gravar e enviar
    pg.evaluate("fichaExpansao('exp-mbuize')"); pg.wait_for_timeout(300)
    pg.click("#exp-reg"); pg.wait_for_selector("#rx2-ok")
    if LING != "pt":
        verifica("4a traduzido", not any(t in pg.inner_text("#folha") for t in PT), pg.inner_text("#folha")[:500].replace("\n", " | "))
    if SHOT: pg.screenshot(path=f"{SHOT}/v311_3_form_{LING}.png", full_page=True)
    pg.click("#rx2-ok"); pg.wait_for_timeout(200); v1 = pg.inner_text("#rx2-msg")
    pg.click("#rx2-limp .chip[data-v=parcial]"); pg.click("#rx2-ok"); pg.wait_for_timeout(200); v2 = pg.inner_text("#rx2-msg")
    pg.click("#rx2-agua .chip[data-v=poco]"); pg.click("#rx2-aquem .chip[data-v=dono]"); pg.fill("#rx2-dono", "Senhor X"); pg.click("#rx2-dsit .chip[data-v=interessado]")
    pg.fill("#rx2-falta", "Limpar mais 6 ha"); pg.fill("#rx2-notas", "Coqueiros velhos no meio")
    verifica("4b pede limpeza e água (desde a v330 medir é opcional)", v1 and v2 and v1 != v2, f"{v1!r} | {v2!r}")
    pg.set_input_files("#rx2-f", FOTO); pg.wait_for_timeout(2500); pg.set_input_files("#rx2-f", FOTO); pg.wait_for_timeout(2500)
    nf = pg.locator("#rx2-fotos img").count()
    # medir a parte limpa (o ecrã da medição dos campos) e voltar ao formulário com tudo preenchido
    pg.click("#rx2-m-limpa"); pg.wait_for_selector("#md-ir")
    titulo = pg.inner_text("#folha h2")
    pg.evaluate("S.medir.final = %s; gravarMedicao()" % json.dumps(QUADRADO(40.55, -10.6, 0.002)))
    pg.wait_for_selector("#rx2-ok"); pg.wait_for_timeout(600)
    mantem = pg.input_value("#rx2-dono") == "Senhor X" and pg.evaluate("document.querySelector('#rx2-limp .chip.on')?.dataset.v") == "parcial"
    nf2 = pg.locator("#rx2-fotos img").count()
    pg.click("#rx2-m-total"); pg.wait_for_selector("#md-ir")
    pg.evaluate("S.medir.final = %s; gravarMedicao()" % json.dumps(QUADRADO(40.549, -10.601, 0.004)))
    pg.wait_for_selector("#rx2-ok"); pg.wait_for_timeout(600)
    med = pg.inner_text("#rx2-med")
    verifica("4c medições: volta ao formulário com os dados e as fotografias; parte limpa e área total", nf == 2 and nf2 == 2 and mantem and med.count("✓") == 2, f"fotos {nf}/{nf2} mantem={mantem} | {titulo} | {med.replace(chr(10), ' | ')}")
    if SHOT: pg.screenshot(path=f"{SHOT}/v311_4_medido_{LING}.png", full_page=True)
    if pg.locator("#pos-fora").count(): pg.check("#pos-fora")   # v339: fora da área pede «gravar mesmo assim»
    pg.click("#rx2-ok"); pg.wait_for_timeout(2500)
    x = REG[-1] if REG else {}
    verifica("4d enviado ao servidor com as duas áreas e 2 fotografias", REG and x.get("limpeza") == "parcial" and x.get("agua") == "poco" and len(x.get("poligono_limpo") or []) == 4
             and len(x.get("poligono_total") or []) == 4 and x.get("area_total_m2", 0) > x.get("area_limpa_m2", 0) > 40000 and len(x.get("fotos") or []) == 2 and len(UP) == 2
             and x.get("notas") == "Coqueiros velhos no meio" and "nfotos" not in x and not pg.evaluate("LS.get('filaExp', []).length"),
             f"{ {k: x.get(k) for k in ['limpeza','agua','area_limpa_m2','area_total_m2','fotos','dono']} } up={UP}")
    # 5 ficha e mapa com a última avaliação
    aval = pg.inner_text("#exp-aval") if pg.locator("#exp-aval").count() else ""
    verdes = pg.evaluate("(mudar('mapa'), desenharMapa(), camada.getLayers().filter(l=>l instanceof L.Polygon && l.options.color==='#1b5e20').length)")
    verifica("5 ficha mostra a avaliação; mapa com a parte limpa", ("Senhor X" in aval and "ha" in aval) and verdes == 1, aval.replace("\n", " | ")[:300])
    verifica("sem erros", not erros, erros)
    b.close(); srv.terminate()
print("RESULTADO", "OK" if ok else "FALHA")
