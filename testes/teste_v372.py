# v372 (10/12/2026, Valdo): queimada e corte só contam se foram depois do engajamento do produtor. Simulação; LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8878"').replace("localhost:8858", "localhost:8878"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch()
    PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-10T19:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()")
    passo("1 perguntas dizem depois do engajamento", pg.evaluate("CRIT_CAND.filter(([k]) => k === 'queimada' || k === 'corte').every(([, t]) => t.includes('depois do engajamento'))"))
    K = "{agua:'sim',limpo:'sim',queimada:'sim',corte:'sim'}"
    ant = pg.evaluate(f"linhaCritCand({K}, '2026-12-08T09:00:00Z')"); nov = pg.evaluate(f"linhaCritCand({K}, '2026-12-10T18:00:00Z')")
    passo("2 resposta antiga com (?) e nota, sem vermelho", "(?)" in ant and "#c62828" not in ant and "depois do engajamento" in ant, ant[:200])
    passo("3 resposta nova a vermelho, sem (?)", "(?)" not in nov and "#c62828" in nov and "depois do engajamento" in nov)
    passo("4 água «não» antiga continua a vermelho", "#c62828" in pg.evaluate("linhaCritCand({agua:'nao',limpo:'sim',queimada:'nao',corte:'nao'}, '2026-12-08T09:00:00Z')"))
    if LG != "pt":
        pg.set_content(f"<div id=x>{nov}</div>") if False else None
    passo("5 nenhum pedido ao servidor", PEDIDOS["n"] == 0, PEDIDOS["n"])
    b.close()
print("TUDO OK" if all(res.values()) else "FALHOU: " + ", ".join(k for k, v in res.items() if not v))
