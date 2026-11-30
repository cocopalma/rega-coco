# v291 (29/11/2026, Valdo: «Quando se clica num cartão a legenda também deve acompanhar a mudança»): a legenda do mapa mostra só
# o que cada vista desenha («Áreas de expansão»: só a área de expansão; «Sem activista» só na vista «Campos»). Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8893"').replace("localhost:8858", "localhost:8893"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
VIS = "[...document.querySelectorAll('#leg-rega > div, #leg-etiq')].filter(e => e.offsetParent !== null).map(e => e.id || e.className || e.textContent.trim().slice(0, 20))"
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-11-30T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); mudar('mapa')"); pg.wait_for_timeout(1500)
    ids = pg.evaluate("S.areas.slice(0, 2).map(a => a.id)")
    pg.evaluate(f"""S.expansao = [{{ id: 'x1', nome: 'Área de expansão teste', poligono: [[40.46,-10.73],[40.47,-10.73],[40.47,-10.74]], campos: [{{ id: '{ids[1]}', activa: true }}] }}]; setVerAct('campos'); verLegenda(true)""")
    pg.wait_for_timeout(700)
    v = pg.evaluate(VIS)
    passo("1 Campos: «Sem activista», queimada e pluviómetro", any("leg-sem" in x for x in v) and any("leg-cp" in x for x in v) and "leg-etiq" in v, str(v))
    pg.click("#ver-mapa button[data-v='exp']"); pg.wait_for_timeout(800); pg.evaluate("verLegenda(true)"); pg.wait_for_timeout(300)
    v = pg.evaluate(VIS)
    passo("2 Áreas de expansão: área, campos dentro e etiqueta; sem «Sem activista» (v295)", "leg-exp" in v and "leg-ex" in v and not any("leg-sem" in x for x in v), str(v))
    pg.screenshot(path=f"/home/claude/rega-test/v291_leg_exp_{LG}.png")
    pg.click("#ver-mapa button[data-v='man']"); pg.wait_for_timeout(800); pg.evaluate("verLegenda(true)"); pg.wait_for_timeout(300)
    v = pg.evaluate(VIS)
    passo("3 Manutenção: cores da cava-roda, sem «Sem activista» nem área de expansão", any("leg-cr" in x for x in v) and not any("leg-sem" in x for x in v) and "leg-exp" not in v, str(v))
    pg.click("#ver-mapa button[data-v='morb']"); pg.wait_for_timeout(800); pg.evaluate("verLegenda(true)"); pg.wait_for_timeout(300)
    v = pg.evaluate(VIS)
    passo("4 Plantas mórbidas: cores das mórbidas", any("leg-mb" in x for x in v) and not any("leg-cr" in x for x in v), str(v))
    passo("5 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("6 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
