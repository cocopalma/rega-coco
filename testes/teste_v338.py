# v338 (05/12/2026, Valdo: «Sim, faz as 2»): 1) campos dos produtores dentro de uma área de expansão: sem «Medir a área», com a nota do NAVUNA;
# 2) medição da avaliação da área de expansão que cai em cima de um campo já carregado: aviso com «Não gravar» / «Gravar mesmo assim». Simulação. LING=en / sw.
import os, sys, json
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8913"').replace("localhost:8858", "localhost:8913"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
NAV = {"pt": "mede-se no NAVUNA", "en": "measured in NAVUNA", "sw": "hupimwa katika NAVUNA"}[LG]
NAOG = {"pt": "não foi gravada", "en": "was not saved", "sw": "hakikuhifadhiwa"}[LG]
INJ = """(() => { const c = centroCampo(S.areas[0]); const la = c[0], lo = c[1];
  const pol = [[lo-0.02, la-0.02],[lo+0.02, la-0.02],[lo+0.02, la+0.02],[lo-0.02, la+0.02]];
  S.expansao = [{ id: 'exp-t', nome: 'Área de expansão · Teste', comunidade: 'Exemplo', poligono: pol, area_m2: 190000, estado: 'avaliacao', campos: [] }]; })()"""
QMED = "[...document.querySelectorAll('.fi-reg [onclick]')].some((x) => /ecraMedir\\(/.test(x.getAttribute('onclick')))"
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-05T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500)
    pg.evaluate(INJ)
    fid = pg.evaluate("(S.areas.find((a) => !temPoligono(a) && a.latitude != null) || {}).id")
    pg.evaluate(f"abrirFicha('{fid}')"); pg.wait_for_timeout(600)
    passo("1 campo fora de área de expansão: «Medir a área» à vista", pg.evaluate(QMED) and pg.locator("#f-navuna").count() == 0, fid)
    pg.evaluate(f"S.emExp = [{{ id: '{fid}', exp: 'exp-t' }}]; fecharFolha(); abrirFicha('{fid}')"); pg.wait_for_timeout(600)
    passo("2 campo dentro: sem «Medir a área» e com a nota do NAVUNA", (not pg.evaluate(QMED)) and pg.locator("#f-navuna").count() == 1 and NAV in pg.text_content("#f-navuna"))
    passo("3 a nota diz o nome da área", "Teste" in pg.text_content("#f-navuna"))
    pg.screenshot(path=f"/home/claude/rega-test/v338_ficha_{LG}.png")
    pg.evaluate(f"fecharFolha(); ecraMedir('{fid}')"); pg.wait_for_timeout(500)
    passo("4 ecraMedir recusa o campo dentro", pg.locator("#md-ir").count() == 0)
    # 2) medição da avaliação em cima de um campo
    gid = pg.evaluate("(S.areas.find((a) => temPoligono(a)) || {}).id")
    pg.evaluate("fecharFolha(); LS.del('rascExp'); ecraRegExp('exp-t')"); pg.wait_for_timeout(500)
    pg.evaluate(f"(() => {{ const a = S.areas.find((x) => x.id === '{gid}'); gravarMedicaoExp({{ id: 'expm:exp-t:total', melhor: 3 }}, a.poligono); }})()"); pg.wait_for_timeout(500)
    passo("5 medição em cima de um campo: aviso", pg.locator("#mx-sob").count() == 1 and gid in pg.text_content(".folha, body"))
    pg.screenshot(path=f"/home/claude/rega-test/v338_aviso_{LG}.png")
    pg.click("#mx-nao"); pg.wait_for_timeout(500)
    med = pg.evaluate("(rascLer('rascExp') || {}).med || {}")
    passo("6 «Não gravar»: volta ao formulário sem a medição", pg.locator("#rx2-ok").count() == 1 and NAOG in pg.text_content("#rx2-msg") and "total" not in med)
    pg.evaluate(f"(() => {{ const a = S.areas.find((x) => x.id === '{gid}'); gravarMedicaoExp({{ id: 'expm:exp-t:total', melhor: 3 }}, a.poligono); }})()"); pg.wait_for_timeout(400)
    pg.click("#mx-sim"); pg.wait_for_timeout(500)
    med = pg.evaluate("(rascLer('rascExp') || {}).med || {}")
    passo("7 «Gravar mesmo assim»: medição guardada", "total" in med and pg.locator("#rx2-ok").count() == 1)
    pg.evaluate("""(() => { const e = S.expansao[0].poligono, lo = e[0][0] + 0.001, la = e[0][1] + 0.001; const P = [[lo, la],[lo+0.0005, la],[lo+0.0005, la+0.0005],[lo, la+0.0005]];
      const longe = !S.areas.some((a) => temPoligono(a) && P.some(([x, y]) => dentroPoligono(y, x, a.poligono))); window.__longe = longe; gravarMedicaoExp({ id: 'expm:exp-t:limpa', melhor: 3 }, P); })()"""); pg.wait_for_timeout(500)
    med = pg.evaluate("(rascLer('rascExp') || {}).med || {}")
    passo("8 medição em terreno sem campos: grava logo", pg.evaluate("window.__longe") and pg.locator("#mx-sob").count() == 0 and "limpa" in med)
    passo("9 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("10 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
