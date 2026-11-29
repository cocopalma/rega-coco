# v292 (29/11/2026, Valdo): sai da legenda «Campo com plantas marcadas»; a linha «🩺 Campo com inventário de plantas mórbidas»
# e o 🩺 no mapa só aparecem nas vistas «Campos» e «Plantas mórbidas». Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8894"').replace("localhost:8858", "localhost:8894"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
VIS = "[...document.querySelectorAll('#leg-rega > div, #leg-etiq')].filter(e => e.offsetParent !== null).map(e => e.className || e.id)"
ICON = "document.querySelectorAll('.ic-fogo').length ? [...document.querySelectorAll('.ic-fogo')].filter(e => e.textContent.includes('🩺')).length : 0"
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-11-30T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); mudar('mapa')"); pg.wait_for_timeout(1500)
    ids = pg.evaluate("S.areas.filter(a => a.latitude != null).slice(0, 2).map(a => a.id)")
    pg.evaluate(f"""S.nMorb = {{ '{ids[0]}': {{ n: 1, ultima: '2026-11-28', amostra: 30, morbidas: 6 }} }}; LS.set('nMorb', S.nMorb); setVerAct('campos'); verLegenda(true)""")
    pg.wait_for_timeout(800)
    passo("1 sem «Campo com plantas marcadas» na legenda", pg.locator("#legenda .leg-plantas").count() == 0)
    v = pg.evaluate(VIS)
    passo("2 Campos: linha 🩺 na legenda e 🩺 no mapa", any("leg-morb" in x for x in v) and pg.evaluate(ICON) > 0, f"{v} icones={pg.evaluate(ICON)}")
    pg.evaluate("setVerAct('man'); verLegenda(true)"); pg.wait_for_timeout(800)
    v = pg.evaluate(VIS)
    passo("3 Manutenção: sem a linha 🩺 e sem 🩺 no mapa", not any("leg-morb" in x for x in v) and pg.evaluate(ICON) == 0, f"{v} icones={pg.evaluate(ICON)}")
    pg.screenshot(path=f"/home/claude/rega-test/v292_leg_man_{LG}.png")
    pg.evaluate("setVerAct('morb'); verLegenda(true)"); pg.wait_for_timeout(800)
    v = pg.evaluate(VIS)
    passo("4 Plantas mórbidas: linha 🩺 e 🩺 no mapa", any("leg-morb" in x for x in v) and pg.evaluate(ICON) > 0, f"{v}")
    pg.evaluate(f"""S.expansao = [{{ id: 'x1', nome: 'Área teste', poligono: [[40.46,-10.73],[40.47,-10.73],[40.47,-10.74]], campos: [] }}]; setVerAct('exp'); verLegenda(true)"""); pg.wait_for_timeout(800)
    passo("5 Áreas de expansão: sem a linha 🩺", pg.evaluate("verAct()") == "exp" and not any("leg-morb" in x for x in pg.evaluate(VIS)), str(pg.evaluate(VIS)))
    passo("6 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("7 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
