# v375 (15/12/2026, problema registado pela app): as ligações (call center) não pedem a localização nem mostram «Localização bloqueada»;
# o técnico continua como antes. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8975"').replace("localhost:8858", "localhost:8975"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
NEG = "window.__gps = 0; navigator.geolocation.watchPosition = (ok, falha) => { window.__gps++; setTimeout(() => falha({ code: 1, message: 'User denied Geolocation' }), 50); return 1; };"
with sync_playwright() as p:
    b = p.chromium.launch()
    for papel in ("ligacoes", "tecnico"):
        PAPEL["v"] = papel
        ctx, pg = contexto(b); pg.add_init_script(NEG); erros.clear()
        entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500)
        pg.evaluate(f"escolherLingua('{LG}')"); pg.wait_for_timeout(500)
        n = pg.evaluate("window.__gps"); faixa = pg.evaluate("document.querySelector('#gps-neg').style.display !== 'none'")
        av = pg.evaluate("!!S.ajudaGpsVista"); prob = pg.evaluate("(LS.get('problemas', []) || []).filter((x) => x.tipo === 'gps').length")
        if papel == "ligacoes":
            passo("1 ligações: não pede a localização, sem faixa, sem aviso", n == 0 and not faixa and not av and prob == 0, f"{n} {faixa} {av} {prob}")
            passo("2 ligações: abre no Hoje com o cartão", pg.evaluate("document.querySelector('#e-hoje').offsetParent !== null") and pg.locator("#hoje-lig").count() == 1)
        else: passo("3 técnico: continua a pedir e a avisar", n == 1 and faixa and av, f"{n} {faixa} {av}")
        passo(f"4 sem erros ({papel})", not erros, str(erros)[:300])
        ctx.close()
    b.close()
srv.kill(); sys.exit(0 if all(res.values()) else 1)
