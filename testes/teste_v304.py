# v304 (01/12/2026, Valdo: "5%"): amostra do inventário de plantas mórbidas com margem ±5 % (Cochran 95 %, p = 50 %, correcção para
# população finita); a monitoria continua com ±15 %. Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8904"').replace("localhost:8858", "localhost:8904"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-01T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    m = pg.evaluate("[50, 165, 300, 1000].map(amostraMorb)")
    passo("1 mórbidas ±5 %: 50→45, 165→116, 300→169, 1000→278", m == [45, 116, 169, 278], str(m))
    t = pg.evaluate("[50, 140, 300].map((n) => tamanhoAmostra(n))")
    passo("2 monitoria sem mudança (±15 %, p 80 %)", t == [18, 23, 26], str(t))
    passo("3 campo pequeno: todas", pg.evaluate("amostraMorb(6)") == 6)
    passo("4 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
