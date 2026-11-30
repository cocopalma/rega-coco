import json, subprocess, time, sys, os
LING = os.environ.get("LING", "pt")
from playwright.sync_api import sync_playwright
# v299 (30/11/2026, Valdo): «O meu dia» do técnico mostra os inventários de plantas mórbidas e os acompanhamentos que fez no dia (servidor + telefone). LING=en / sw
APP = "http://localhost:8901/"
NM = "/home/claude/rega-test/node_modules"
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8901", "--directory", "/home/claude/rega-coco"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
ACT = "11111111-1111-1111-1111-111111111111"; UID = "22222222-2222-2222-2222-222222222222"
PROP = [[40.6336,-10.6831],[40.6346,-10.6831],[40.6346,-10.6841],[40.6336,-10.6841]]
areas = [{"id": "PR9-1", "pr": "PR9", "area_n": 1, "comunidade": "Senga", "produtor": "Produtor Nove", "instaladas": 97, "vivas": 97, "latitude": None, "longitude": None, "poligono": None, "limites_abertos": True, "poligono_proposto": PROP, "area_m2_proposta": 5595.9, "proposta_em": "2026-11-07T06:22:22Z", "activista_id": ACT, "activista_proposto": None, "data_plantio": "2026-02-11"}]
PAPEL = os.environ.get("PAPEL", "tecnico"); REGA = os.environ.get("REGA") == "1"
POL = [[40.5810674,-10.6857676],[40.5827412,-10.6827865],[40.5855598,-10.6859502],[40.5851765,-10.6882276],[40.5810324,-10.688033],[40.5810674,-10.6857676]]
areas = [{"id": "PR396327-1", "pr": "PR396327", "area_n": 1, "comunidade": "Quiwia", "produtor": "Sufo Muemede Nfaume", "instaladas": 140, "vivas": 140, "latitude": -10.685376, "longitude": 40.584116, "poligono": None, "activista_id": ACT, "activista_proposto": None, "data_plantio": "2026-02-11", "na_rega": True},
         {"id": "PR693502-1", "pr": "PR693502", "area_n": 1, "comunidade": "Quiwia", "produtor": "Amido Saide Amurane", "instaladas": 140, "vivas": 0, "latitude": -10.686209, "longitude": 40.581303, "poligono": None, "activista_id": None, "activista_proposto": None, "data_plantio": "2026-02-11", "na_rega": False}]
EXP = [{"id": "exp2027-quiwia", "nome": "Área de expansão 2027", "ano": 2027, "comunidade": "Quiwia", "area_m2": 170800, "nota": "O Paulo informou que antigamente este espaço era uma plantação de coco de uma companhia alemã.", "poligono": POL,
        "campos": [{"id": "PR396327-1", "pr": "PR396327", "area_n": 1, "produtor": "Sufo Muemede Nfaume", "comunidade": "Quiwia", "activa": True, "na_rega": True, "nao_existe": False, "vivas": 140, "instaladas": 140, "activista": "Alafo Arlindo Jose", "lat": -10.685376, "lon": 40.584116},
                   {"id": "PR693502-1", "pr": "PR693502", "area_n": 1, "produtor": "Amido Saide Amurane", "comunidade": "Quiwia", "activa": not REGA, "na_rega": False, "nao_existe": False, "vivas": 0, "instaladas": 140, "activista": None, "lat": -10.686209, "lon": 40.581303}]}]
erros = []
import datetime
HOJE = (datetime.datetime.utcnow() + datetime.timedelta(hours=2)).strftime("%Y-%m-%d")
def mock(route):
    r = route.request; u = r.url
    def ok(b, st=200): route.fulfill(status=st, content_type="application/json", body=json.dumps(b))
    if "/auth/v1/token" in u:
        return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r",
                   "user": {"id": UID, "aud": "authenticated", "role": "authenticated", "email": "raul@rega-coco.example.com"}})
    if "/rest/v1/perfis" in u: return ok({"id": UID, "nome": "Raul Miquilange", "papel": PAPEL, "activista_id": ACT if PAPEL == "activista" else None})
    if "/rest/v1/activistas" in u: return ok([{"id": ACT, "nome": "Alafo Arlindo Jose", "comunidade_principal": "Quiwia", "supervisor": "Raul Miquilange"}])
    if "/rest/v1/areas" in u: return ok(areas)
    if "/rpc/meus_activistas" in u: return ok([ACT])
    if "/rpc/minhas_comunidades" in u: return ok(["Quiwia"])
    if "/rpc/meu_dia_feito" in u:
        d = json.loads(r.post_data or "{}").get("p_data") or HOJE
        return ok({"data": d, "morbidas": [{"id": "m1", "area_id": "PR396327-1", "produtor": "Sufo Muemede Nfaume", "comunidade": "Quiwia", "amostra": 39, "morbidas": 10, "metodo": "Z", "feito_em": d + "T07:25:00Z"}],
                   "acompanhamentos": [{"id": "a1", "area_id": "PR693502-1", "produtor": "Amido Saide Amurane", "comunidade": "Quiwia", "equipa": "Alafo Arlindo Jose", "actividade": "cavaroda", "actividade_outra": None, "teste": False, "feito_em": d + "T07:13:00Z"}] if d == HOJE else []})
    if "/rpc/meu_dia" in u:
        d = json.loads(r.post_data or "{}").get("p_data") or HOJE
        return ok({"data": d, "hora_chegada": "06:00", "trabalho_inicio": "2026-11-21", "equipas": [{"id": ACT, "nome": "Alafo Arlindo Jose", "regas": 0, "actividade": True, "motivos": []}], "alertas": [], "por_aprovar": [], "por_terminar": []})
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
    pg.evaluate("""() => { const f = [{ id: 'm2', area_id: 'PR693502-1', data: hojeISO(), feito_em: new Date().toISOString(), amostra: 30, morbidas: 3, metodo: 'W' }]; LS.set('filaMorb', f); }""")
    pg.click("nav button[data-e=hoje]"); pg.wait_for_timeout(3000)
    pg.wait_for_selector("#meu-dia", timeout=5000); pg.wait_for_timeout(1500)
    pg.evaluate("S.tarAbertas = new Set(['fe-mb','fe-ac']); desenharHoje()"); pg.wait_for_timeout(1200)
    mb = pg.inner_text("#meu-dia details[data-k=fe-mb]").replace(chr(10), " | "); ac = pg.inner_text("#meu-dia details[data-k=fe-ac]").replace(chr(10), " | ")
    cab = pg.inner_text("#meu-dia > p.pequeno")
    print("mb:", mb[:300]); print("ac:", ac[:300]); print("cab:", cab)
    pg.screenshot(path="/home/claude/rega-test/v299_%s.png" % LING, full_page=True)
    ok = pg.locator("#meu-dia details[data-k=fe-mb] .item").count() == 2 and pg.locator("#meu-dia details[data-k=fe-ac] .item").count() == 1
    if LING == "pt": ok = ok and "por enviar" in mb and "10 de 39" in mb and "Cava-roda e mulching" in ac and "Nada por tratar" in cab
    ontem = (datetime.datetime.utcnow() + datetime.timedelta(hours=2) - datetime.timedelta(days=1)).strftime("%Y-%m-%d")
    pg.evaluate("d => verDiaMD(d)", ontem); pg.wait_for_timeout(1500)
    n_h = pg.locator("#meu-dia details[data-k=fe-mb]").count(); t_h = pg.inner_text("#meu-dia details[data-k=fe-ac]") if pg.locator("#meu-dia details[data-k=fe-ac]").count() else ""
    print("dia anterior: linhas", n_h, "|", t_h.replace(chr(10), " | ")[:120])
    ok = ok and n_h == 1
    print("RESULTADO", "OK" if ok and not erros else "FALHA", erros)
    b.close()
srv.terminate()
