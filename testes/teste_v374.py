# v374 (11/12/2026, Valdo): campos com limites sobrepostos: ficha, filtro, etiqueta, «O meu dia» e painel. LING=en / sw.
import os, sys, json, subprocess, time
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8922"').replace("localhost:8858", "localhost:8922"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
SOB = None
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-11T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}")
    ids = pg.evaluate("S.areas.filter(meuCampo).slice(0, 2).map((a) => a.id)")
    SOB = [{"area_id": ids[0], "produtor": "P1", "comunidade": "C", "campanha": 2025, "tecnico": "Técnico Exemplo", "outra_id": ids[1], "outro_produtor": "P2", "outra_comunidade": "C", "outra_campanha": 2026, "mesmo_produtor": False, "m2": 1200, "pct": 62.5, "pct_outra": 30.1},
           {"area_id": ids[1], "produtor": "P2", "comunidade": "C", "campanha": 2026, "tecnico": "Técnico Exemplo", "outra_id": ids[0], "outro_produtor": "P1", "outra_comunidade": "C", "outra_campanha": 2025, "mesmo_produtor": False, "m2": 1200, "pct": 30.1, "pct_outra": 62.5}]
    pg.evaluate(f"S.sob = {json.dumps(SOB)}; LS.set('sob', S.sob)")
    pg.evaluate(f"abrirFicha('{ids[0]}')"); pg.wait_for_timeout(1000)
    t = pg.inner_text("#f-sobl") if pg.locator("#f-sobl").count() else ""
    passo("1 ficha com o aviso do limite sobreposto", "62" in t and ids[1] in t, t[:120])
    pg.evaluate("fecharFolha(); mudar('lista')"); pg.wait_for_timeout(800)
    pg.evaluate("$('#f-sit').value = 'sob'; desenharLista()"); pg.wait_for_timeout(800)
    n = pg.evaluate("document.querySelectorAll('#lista .item').length")
    passo("2 filtro: só os 2 campos", n == 2, str(n))
    passo("3 etiqueta na lista", pg.locator("#lista .tag.t-fogo").count() >= 2)
    pg.evaluate("$('#f-sit').value = ''; window.__TAR_ABERTAS = true; mudar('hoje')"); pg.wait_for_timeout(2500)
    passo("4 «O meu dia» com a linha dos campos sobrepostos", pg.locator("#meu-dia details[data-k=sb]").count() == 1)
    pg.screenshot(path=f"/home/claude/rega-test/v374_{LG}.png", full_page=True)
    b.close()
# painel
NM = "/home/claude/rega-test/node_modules"
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8872", "--directory", "/home/claude/rega-coco"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
D = {"gerado_em": "2026-12-11T19:00:00Z", "periodo": {"de": None, "ate": None}, "inicio": "2026-10-24", "fim": "2026-12-11", "universo": {"areas": 1900, "vivas": 186000},
     "areas_regadas": 0, "vivas_regadas": 0, "plantas_regadas_total": 0, "pessoas_dia_total": 0, "registos": 0, "por_dia": [], "por_comunidade": [], "por_equipa": [], "constrangimentos": {}, "chegadas_agua": []}
def mock(route):
    u = route.request.url; ok = lambda x: route.fulfill(status=200, content_type="application/json", body=json.dumps(x))
    if "/rpc/painel_resumo_periodo" in u: return ok(D)
    if "/rpc/sobreposicoes_lista" in u: return ok(SOB)
    if "/auth/v1/token" in u: return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r", "user": {"id": "u", "aud": "authenticated", "role": "authenticated", "email": "g@rega-coco.example.com"}})
    if "/rpc/" in u and "painel_" in u: return ok(None)
    if "/rpc/" in u: return ok([])
    return ok({})
erros = []
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 390, "height": 844})
    ctx.add_init_script(f"try{{localStorage.setItem('rega.lingua', '{LG}')}}catch(e){{}}")
    ctx.route("**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/*", lambda r: r.fulfill(path=f"{NM}/@supabase/supabase-js/dist/umd/" + r.request.url.split("/")[-1], content_type="application/javascript"))
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    ctx.route("**/fgzdqnvobgfzjetbbxcm.supabase.co/**", mock)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
    pg.goto("http://localhost:8872/painel.html?embutido=1"); pg.wait_for_selector("#l-entrar", state="visible")
    pg.fill("#l-user", "g"); pg.fill("#l-pin", "x"); pg.click("#l-entrar"); pg.wait_for_timeout(4000)
    passo("5 painel: secção visível", pg.is_visible("#s-slm"))
    passo("6 painel: 2 linhas e 1 técnico", pg.locator("#t-slm tbody tr").count() == 2 and pg.locator("#t-slm-tec tbody tr").count() == 1)
    if LG != "pt": passo("7 traduzido", "Campos com limites sobrepostos" not in pg.inner_text("#s-slm"))
    pg.locator("#s-slm").screenshot(path=f"/home/claude/rega-test/v374_painel_{LG}.png")
    passo("8 sem erros JS", not erros, str(erros)); b.close()
srv.terminate()
print(json.dumps(res)); print("TUDO OK" if all(res.values()) else "HÁ FALHAS")
