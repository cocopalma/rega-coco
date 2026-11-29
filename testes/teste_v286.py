# v286 (29/11/2026, Valdo): sem filtro nenhum botão dos filtros rápidos fica a verde; tocar de novo no escolhido tira o filtro. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8894"').replace("localhost:8858", "localhost:8894"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-11-30T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(600)
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); filtroRapido(''); mudar('lista')"); pg.wait_for_timeout(900)
    on = pg.evaluate("[...document.querySelectorAll('#f-rap button.on')].length")
    passo("1 sem filtro nenhum botão a verde", on == 0, str(on))
    pg.evaluate("filtroRapido('crpor')"); pg.wait_for_timeout(400)
    passo("2 «Por fazer» escolhido fica a verde", pg.evaluate("[...document.querySelectorAll('#f-rap button.on')].map(b=>b.getAttribute('onclick')).join()") == "filtroRapido('')")
    pg.click("#f-rap button.on"); pg.wait_for_timeout(400)
    passo("3 tocar de novo tira o filtro", pg.evaluate("$('#f-sit').value") == "" and pg.evaluate("document.querySelectorAll('#f-rap button.on').length") == 0)
    passo("4 sem erros", not erros, "; ".join(erros[:2]))
    b.close()
print("TUDO OK" if all(res.values()) else "FALHAS: " + ", ".join(k for k, v in res.items() if not v))
