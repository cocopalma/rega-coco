# v367 (10/12/2026, Valdo: «954 por atribuir… não temos esse número de áreas para plantio»): na vista Plantio os avisos da lista
# (por atribuir, sem limite, medições por aprovar) contam só os campos da campanha do plantio; sem «undefined» no texto. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8912"').replace("localhost:8858", "localhost:8912"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-10T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500)
    pg.evaluate("mudar('lista'); setVerAct('campos')"); pg.wait_for_timeout(1000)
    tudo = pg.evaluate("porAtribuir().length")
    plt = pg.evaluate("porAtribuir().filter(campoPlantio).length")
    pg.evaluate("setVerAct('plt')"); pg.wait_for_timeout(1000)
    av = pg.evaluate("avisosLista('').find((x) => x.k === 'atr')")
    passo("1 vista Plantio: por atribuir = só os campos de 2027", (av["n"] if av else 0) == plt and plt < tudo, f"aviso={av} plt={plt} todos={tudo}")
    lim = pg.evaluate("avisosLista('').find((x) => x.k === 'lim')")
    lim27 = pg.evaluate("S.areas.filter((a) => campoPlantio(a) && (semCoord(a) || soPonto(a))).length")
    passo("2 vista Plantio: sem limite = só os campos de 2027", (lim["n"] if lim else 0) == lim27, f"{lim} {lim27}")
    lt = pg.text_content("#lista")
    passo("3 sem «undefined» na lista", "undefined" not in lt, lt[:200])
    pg.evaluate("setVerAct('campos')"); pg.wait_for_timeout(800)
    av2 = pg.evaluate("avisosLista('').find((x) => x.k === 'atr')")
    passo("4 vista Campos: conta todos", (av2["n"] if av2 else 0) == tudo, f"{av2} {tudo}")
    passo("5 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("6 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
