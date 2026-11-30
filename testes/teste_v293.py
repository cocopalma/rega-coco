# v293 (30/11/2026, Valdo: «Tira» o 🌴): o mapa já não põe 🌴 nos campos com plantas marcadas. Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8895"').replace("localhost:8858", "localhost:8895"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
PALM = "[...document.querySelectorAll('.ic-fogo')].filter(e => e.textContent.includes('🌴')).length"
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-11-30T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); mudar('mapa')"); pg.wait_for_timeout(1500)
    ids = pg.evaluate("S.areas.filter(a => a.latitude != null).slice(0, 3).map(a => a.id)")
    pg.evaluate("S.nPlantas = Object.fromEntries(" + str(ids) + ".map(i => [i, { n: 12, v: 10, s: 1, m: 1 }])); LS.set('nPlantas', S.nPlantas); setVerAct('campos'); desenharMapa()")
    pg.wait_for_timeout(1000)
    passo("1 sem 🌴 no mapa (Campos)", pg.evaluate(PALM) == 0, f"{pg.evaluate(PALM)}")
    pg.evaluate("setVerAct('man')"); pg.wait_for_timeout(800)
    passo("2 sem 🌴 no mapa (Manutenção)", pg.evaluate(PALM) == 0)
    passo("3 legenda sem a linha das plantas marcadas", pg.locator("#legenda .leg-plantas").count() == 0)
    b.close()
print("TUDO OK" if all(res.values()) else "FALHOU")
