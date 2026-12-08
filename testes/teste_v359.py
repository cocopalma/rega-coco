# v359 (08/12/2026, sugestão do Gito, aprovada pelo Valdo): marcar campos candidatos 2027 para visitar hoje / no dia seguinte (no telefone). LING=en / sw.
import os, sys, json
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8922"').replace("localhost:8858", "localhost:8922"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-05T09:00:00+02:00")   # sábado: o dia seguinte é segunda
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    demo(pg, "activista"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}")
    pg.evaluate("carregarCands(true).then(() => fichaCandidato(candsTodos().find(c => c.fase1).id))"); pg.wait_for_timeout(1500)
    id_ = pg.evaluate("candsTodos().find(c => c.fase1).id")
    passo("1 botões de marcar na ficha", pg.locator("#cd-vis-hoje").count() == 1 and pg.locator("#cd-vis-seg").count() == 1)
    pg.click("#cd-vis-seg"); pg.wait_for_timeout(600)
    m = pg.evaluate("LS.get('candVisita', {})")
    passo("2 marcado para segunda 07/12", m.get(id_) == "2026-12-07" and pg.locator("#cd-vis-tirar").count() == 1, str(m))
    pg.evaluate("ecraCandidatos('vis')"); pg.wait_for_timeout(800)
    passo("3 filtro «Para visitar» só com esse campo", pg.locator(".cand-it").count() == 1 and pg.locator(f".cand-it[data-id='{id_}']").count() == 1)
    pg.screenshot(path=f"/home/claude/rega-test/v359_{LG}.png", full_page=True)
    pg.evaluate(f"fichaCandidato('{id_}')"); pg.wait_for_timeout(500); pg.click("#cd-vis-tirar"); pg.wait_for_timeout(500)
    passo("4 tirar", pg.evaluate("Object.keys(LS.get('candVisita', {})).length") == 0 and pg.locator("#cd-vis-hoje").count() == 1)
    pg.click("#cd-vis-hoje"); pg.wait_for_timeout(500); pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_timeout(2500)
    passo("5 Hoje mostra os marcados para hoje", pg.locator("#cd-vis-hoje-n").count() == 1 and "1" in (pg.text_content("#cd-vis-hoje-n") or ""))
    if LG != "pt":
        t = pg.text_content("#cd-vis-hoje-n") or ""
        passo("6 traduzido", "Marcados" not in t, t)
    b.close()
print(json.dumps(res)); print("TUDO OK" if all(res.values()) else "HÁ FALHAS")
