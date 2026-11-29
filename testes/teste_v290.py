# v290 (29/11/2026, Valdo: «Deve aparecer na aba mapa.»): no mapa, «Ver por actividade» com os mesmos botões da lista, numa barra
# no topo; os botões da direita, a faixa do topo e o zoom descem para não ficarem por baixo. Simulação, ecrã de 390 px. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8892"').replace("localhost:8858", "localhost:8892"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
def caixa(pg, sel): return pg.evaluate(f"(() => {{ const e = document.querySelector('{sel}'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }})()")
def sobre(a, b): return a and b and not (a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1])
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.set_viewport_size({"width": 390, "height": 780}); pg.clock.install(time="2026-11-30T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); mudar('mapa')"); pg.wait_for_timeout(1500)
    ids0 = pg.evaluate("S.areas.slice(0, 2).map(a => a.id)")
    pg.evaluate(f"""S.expansao = [{{ id: 'x1', nome: 'Área de expansão teste', poligono: [[40.46,-10.73],[40.47,-10.73],[40.47,-10.74]], campos: [{{ id: '{ids0[1]}', activa: true }}] }}]; mostrarVerAct()""")
    bts = pg.evaluate("[...document.querySelectorAll('#ver-mapa button')].map(b => b.dataset.v)")
    passo("1 botões no mapa (os mesmos da lista)", bts == ["campos", "man", "morb", "exp"], str(bts))
    passo("2 sem lista curta", pg.locator("#ver-mapa select").count() == 0)
    vm = caixa(pg, "#ver-mapa"); fl = caixa(pg, ".flutua"); zm = caixa(pg, ".leaflet-control-zoom")
    passo("3 a barra não tapa os botões da direita nem o zoom", not sobre(vm, fl) and not sobre(vm, zm), f"{vm} {fl} {zm}")
    passo("4 a barra cabe na largura do ecrã, com os 4 botões à vista", vm and vm[0] >= 0 and vm[2] <= 390 and all(c and c[2] <= 390 and c[0] >= 0 for c in [caixa(pg, f'#ver-mapa button[data-v="{k}"]') for k in ["campos","man","morb","exp"]]), str(vm))
    pg.screenshot(path=f"/home/claude/rega-test/v290_mapa_{LG}.png")
    pg.click("#ver-mapa button[data-v='man']"); pg.wait_for_timeout(600)
    passo("5 tocar muda a vista", pg.evaluate("verAct()") == "man" and pg.evaluate("document.querySelector('#ver-mapa button.on').dataset.v") == "man")
    ids = pg.evaluate("S.areas.slice(0, 2).map(a => a.id)")
    pg.evaluate(f"""S.expansao = [{{ id: 'x1', nome: 'Área de expansão teste', poligono: [[40.46,-10.73],[40.47,-10.73],[40.47,-10.74]], campos: [{{ id: '{ids[1]}', activa: true }}] }}]; mostrarVerAct()""")
    pg.click("#ver-mapa button[data-v='exp']"); pg.wait_for_timeout(800)
    passo("6 «Áreas de expansão» pelo botão do mapa", pg.evaluate("verAct()") == "exp")
    pg.screenshot(path=f"/home/claude/rega-test/v290_mapa_exp_{LG}.png")
    pg.evaluate("mudar('lista')"); pg.wait_for_timeout(400)
    passo("7 lista com a mesma escolha", pg.evaluate("document.querySelector('#ver-lista button.on').dataset.v") == "exp")
    pg.evaluate("setVerAct('campos'); mudar('mapa')"); pg.wait_for_timeout(500)
    demo(pg, "activista"); pg.evaluate("fecharFolha(); mudar('mapa')"); pg.wait_for_timeout(1000)
    passo("8 activista: sem barra e os botões no sítio de sempre", pg.evaluate("getComputedStyle(document.querySelector('#ver-mapa')).display") == "none" and not pg.evaluate("document.querySelector('#e-mapa').classList.contains('com-ver')"))
    passo("9 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("10 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
