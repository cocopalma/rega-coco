# v346 (06/12/2026, Valdo: "Os sazonais estão de férias e não se usa mais tuk-tuks"): com a rega desligada, «Dia sem actividade»
# sem os motivos do tuk-tuk, do camião e da água; início do dia sem a lista dos sazonais; sem «Faltou». Simulação; LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8875"').replace("localhost:8858", "localhost:8875"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch()
    PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-07T08:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "activista"); pg.evaluate("fecharFolha()")
    passo("0 rega desligada", pg.evaluate("!regaOn()"))
    pg.evaluate("ecraDiaSemRega()"); pg.wait_for_timeout(800)
    ks = pg.evaluate("[...document.querySelectorAll('#dsr-mot input')].map(x => x.value)")
    passo("1 sem motivos do tuk-tuk, camião e água", ks and not any(k in ks for k in ["tuk_tuk", "avaria_tuk_tuk", "avaria_camiao", "sem_agua"]), ks)
    t = pg.inner_text("#dsr-mot")
    passo("2 sem rega, tuk-tuk nem regadores no texto", not any(w in t.lower() for w in ["tuk", "regar", "regou", "regador", "camião", "water", "kumwagilia"]), t.replace("\n", " | "))
    pg.evaluate("fecharFolha(); ecraJornada()"); pg.wait_for_timeout(600)
    passo("3 início do dia sem a lista dos sazonais", pg.locator("#j-lista").count() == 0 and pg.is_visible("#j-pessoas") and pg.input_value("#j-pessoas") == "1", pg.inner_text("#folha-c")[:160].replace("\n", " | "))
    pg.click("#folha-c button.btn"); pg.wait_for_timeout(1500); pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_timeout(1500)
    h = pg.inner_text("#e-hoje")
    bad = [l for l in h.split("\n") if any(w in l for w in ["Faltou", "falta", "Missing", "absent"]) and "…" not in l]; passo("4 Hoje sem «Faltou» nem faltas", not bad, bad)
    passo("5 nenhum pedido ao servidor", PEDIDOS["n"] == 0, PEDIDOS["n"])
    b.close()
print("TUDO OK" if all(res.values()) else "FALHOU: " + ", ".join(k for k, v in res.items() if not v))
