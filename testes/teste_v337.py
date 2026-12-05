# v337 (05/12/2026, Valdo: «Falta mostrar a tracejado a distância entre onde ele devia estar e onde ele estava»):
# registo da área de expansão feito fora da área: linha tracejada do ponto até à borda da área, com a distância; ficha › «📏 Ver a distância até à área». Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8912"').replace("localhost:8858", "localhost:8912"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
T = {"pt": "Ver a distância até à área", "en": "See the distance to the area", "sw": "Tazama umbali hadi eneo"}[LG]
INJ = """(() => { const c = centroCampo(S.areas[0]); const la = c[0], lo = c[1];
  const pol = [[lo-0.002, la-0.002],[lo+0.002, la-0.002],[lo+0.002, la+0.002],[lo-0.002, la+0.002]];
  S.expansao = [{ id: 'exp-t', nome: 'Área de expansão · Teste', comunidade: 'Exemplo', poligono: pol, area_m2: 190000, estado: 'avaliacao', campos: [] }];
  S.expPontos = [{ id: 'p-fora', area_id: 'exp-t', tipo: 'avaliacao', lat: la + 0.02, lon: lo, dist_m: 1993, feito_em: new Date().toISOString(), quem: 'Fulano', fotos: [] },
                 { id: 'p-dentro', area_id: 'exp-t', tipo: 'visita', lat: la, lon: lo, dist_m: 0, feito_em: new Date().toISOString(), quem: 'Fulano', fotos: [] }];
  LS.set('expPontos', S.expPontos); })()"""
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-05T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500)
    pg.evaluate(INJ); pg.evaluate("mudar('mapa'); setVerAct('campos')"); pg.wait_for_timeout(1200)
    n = pg.evaluate("(() => { let n = 0; camada.eachLayer((l) => { if (l instanceof L.Polyline && !(l instanceof L.Polygon) && l.options.dashArray === '8 7') n++; }); return n; })()")
    passo("1 uma linha tracejada (só o ponto de fora)", n == 1, f"n={n}")
    d = pg.evaluate("[...document.querySelectorAll('.ic-ev-dist')].map((x) => x.textContent)")
    passo("2 distância escrita na linha", len(d) == 1 and ("km" in d[0] or "m" in d[0]), str(d))
    bd = pg.evaluate("(() => { const e = S.expansao[0], p = S.expPontos[0]; return bordaMaisPerto(p.lat, p.lon, e.poligono); })()")
    passo("3 a linha acaba na borda (lado de cima da área)", abs(bd[0] - pg.evaluate("S.expansao[0].poligono[2][1]")) < 1e-9, str(bd))
    pg.evaluate("fichaPontoExp('p-fora')"); pg.wait_for_timeout(500)
    passo("4 ficha do ponto de fora: botão da distância", pg.locator("#ev-dist").count() == 1 and T in pg.text_content("#ev-dist"))
    pg.click("#ev-dist"); pg.wait_for_timeout(1200)
    vis = pg.evaluate("(() => { const b = mapa.getBounds(), p = S.expPontos[0], e = S.expansao[0], bd = bordaMaisPerto(p.lat, p.lon, e.poligono); return b.contains([p.lat, p.lon]) && b.contains(bd); })()")
    passo("5 o mapa enquadra o ponto e a borda", vis)
    pg.screenshot(path=f"/home/claude/rega-test/v337_{LG}.png", full_page=False)
    pg.evaluate("fichaPontoExp('p-dentro')"); pg.wait_for_timeout(400)
    passo("6 ponto dentro: sem o botão", pg.locator("#ev-dist").count() == 0)
    passo("7 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("8 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
