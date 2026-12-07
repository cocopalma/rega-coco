# v357 (07/12/2026, Valdo: «Porque aparece Visitados 0 de 5? Os numeros no cartao nao estao alinhados.»). Simulação. LING=en / sw.
# Técnico: «Visitados hoje por si (meta: 5)»; gestor: «Campos visitados hoje (todas as pessoas)», sem «de 5»; números dos 4 estados alinhados.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8917"').replace("localhost:8858", "localhost:8917"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
ALIN = "(() => { const b = [...document.querySelectorAll('#hoje-cand .cd-est4 .chip b')].map((x) => Math.round(x.getBoundingClientRect().right)); return b.length === 4 && b[0] === b[2] && b[1] === b[3]; })()"
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-07T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    for papel in ("tecnico", "gestor"):
        demo(pg, papel); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500)
        pg.evaluate("carregarCands(true).then(() => mudar('hoje'))"); pg.wait_for_timeout(2500)
        t = pg.text_content("#hoje-cand") if pg.locator("#hoje-cand").count() else ""
        pg.locator("#hoje-cand").screenshot(path=f"/home/claude/rega-test/v357_{papel}_{LG}.png") if t else None
        if papel == "tecnico":
            passo("1 técnico: visitados por si com a meta", ("por si" in t or "by you" in t or "Uliyotembelea" in t) and "5" in t, t[:200])
        else:
            passo("2 gestor: total de todas as pessoas, sem a meta", ("todas as pessoas" in t or "everyone" in t or "watu wote" in t) and "por si" not in t and "by you" not in t, t[:200])
        passo(f"3 {papel}: números dos 4 estados alinhados", pg.evaluate(ALIN))
    print("RESULTADO", sum(res.values()), "/", len(res))
