# v330 (04/12/2026, Valdo): na avaliação da área de expansão medir, estimar e o dono são opcionais; situação do dono com «sem dono» e «vários produtores». LING=en / sw.
import json, subprocess, time, sys, os
from playwright.sync_api import sync_playwright
LING = os.environ.get("LING", "pt"); SHOT = os.environ.get("SHOT")
APP = "http://localhost:8930/"
NM = "/home/claude/rega-test/node_modules"
FOTO = "/home/claude/rega-test/foto_teste.jpg"
AQUI = os.path.dirname(os.path.abspath(__file__))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8930", "--directory", os.path.dirname(AQUI)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
    pg.click("#exp-reg"); pg.wait_for_selector("#rx2-ok"); pg.wait_for_timeout(500)
    txt = pg.inner_text("#folha")
    verifica("1 textos: medir, estimar e dono opcionais", txt.count("(opcional)") + txt.count("(optional)") + txt.count("(si lazima)") >= 4 and ("Opcional." in txt or "Optional." in txt or "Si lazima." in txt), "")
    pg.click("#rx2-limp .chip[data-v=parcial]"); pg.click("#rx2-agua .chip[data-v=nenhuma]")
    if SHOT: pg.screenshot(path=f"{SHOT}/v330_form_{LING}.png", full_page=True)
    pg.click("#rx2-ok"); pg.wait_for_timeout(2500)
    x = REG[-1] if REG else {}
    verifica("2 só uma parte limpa, sem medir, sem estimativa e sem dono: grava", REG and x.get("limpeza") == "parcial" and not x.get("dono") and x.get("area_limpa_m2") is None and x.get("ha_possiveis") is None and x.get("lat") is not None,
             f"{ {k: x.get(k) for k in ['limpeza','agua','dono','dono_situacao','ha_limpos','ha_possiveis','lat']} }")
    pg.evaluate("fichaExpansao('exp-mbuize')"); pg.wait_for_timeout(300); pg.click("#exp-reg"); pg.wait_for_selector("#rx2-ok"); pg.wait_for_timeout(500)
    ops = pg.locator("#rx2-dsit .chip").count()
    pg.click("#rx2-limp .chip[data-v=por_limpar]"); pg.click("#rx2-agua .chip[data-v=poco]"); pg.click("#rx2-dsit .chip[data-v=varios]")
    n = len(REG); pg.click("#rx2-ok"); pg.wait_for_timeout(2500)
    y = REG[-1] if len(REG) > n else {}
    verifica("3 situação do dono: «Vários produtores dentro da área» e «Sem dono ou dono desconhecido»", ops == 6 and y.get("dono_situacao") == "varios" and pg.locator("#rx2-dsit").count() == 0, f"{ops} {y.get('dono_situacao')}")
    pg.evaluate("fichaExpansao('exp-mbuize')"); pg.wait_for_timeout(300); pg.click("#exp-reg"); pg.wait_for_selector("#rx2-ok"); pg.wait_for_timeout(300)
    pg.click("#rx2-ok"); pg.wait_for_timeout(300); v = pg.inner_text("#rx2-msg")
    verifica("4 continua a pedir a limpeza e a água", bool(v) and len(REG) == n + 1, repr(v))
    verifica("sem erros", not erros, erros)
    b.close(); srv.terminate()
print("RESULTADO", "OK" if ok else "FALHA")
