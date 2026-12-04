# v332 (04/12/2026, sugestão do Samugi pelo 💡): depois de marcar o fim da cava-roda, tocar outra vez no botão do mesmo campo
# pede confirmação (antes começava logo outra cava-roda). Simulação; LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
RESP = {"v": True}
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8874"').replace("localhost:8858", "localhost:8874").replace("d.accept()", '(d.accept() if RESP["v"] else d.dismiss())'))
LG = os.environ.get("LING", "pt"); FOTO = "/home/claude/rega-test/foto_teste.jpg"; res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch()
    PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-04T09:00:00+02:00"); pg.add_init_script("delete window.__HORA_TESTE;")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "activista"); pg.evaluate("fecharFolha()")
    id = pg.evaluate("S.areas.find(a => a.activista_id === S.perfil.activista_id && a.latitude != null).id")
    pg.evaluate(f"DEMO.irPara('{id}')"); pg.wait_for_timeout(500); ficha(pg, id)
    dialogos = dial; n0 = len(dial); resp = RESP
    def comecar():
        pg.click("#b-act"); pg.wait_for_timeout(600)
        if pg.locator("#ac-mot .chip[data-k=tuk_tuk]").count(): pg.click("#ac-mot .chip[data-k=tuk_tuk]"); pg.click("#ac-ok"); pg.wait_for_timeout(600)
        if pg.is_visible("#j-pessoas"): pg.fill("#j-pessoas", "5"); pg.click("#folha-c button.btn")
        elif pg.locator("#j-lista").count(): pg.click("#folha-c button.btn")
    comecar(); passo("1 1.ª cava-roda começa sem a pergunta nova", not any("Cancel" in x or "Ghairi" in x for x in dialogos[n0:]), dialogos[n0:])
    pg.wait_for_selector("#fa-foto", state="attached", timeout=30000)
    pg.set_input_files("#fa-foto", FOTO); pg.wait_for_selector("#act-curso", timeout=10000)
    pg.locator("#act-curso + .cartao button.chip").nth(1).click(); pg.wait_for_timeout(300)
    pg.set_input_files("#fa-foto", FOTO); pg.wait_for_selector("#act-curso", timeout=10000)
    pg.click("#b-act-fim"); pg.wait_for_selector("#af-ok")
    pg.fill("#af-cav", "25"); pg.fill("#af-mul", "25"); pg.set_input_files("#af-foto", FOTO); pg.wait_for_timeout(800)
    if not pg.input_value("#af-pess"): pg.fill("#af-pess", "5")
    pg.click("#af-ok"); pg.wait_for_timeout(3500)
    ficha(pg, id); resp["v"] = False
    n1 = len(dialogos); pg.click("#b-act"); pg.wait_for_timeout(800)
    m = dialogos[-1] if len(dialogos) > n1 else ""
    passo("2 2.º toque pede confirmação", len(dialogos) == n1 + 1 and ("Cancel" in m or "Ghairi" in m), m[:140])
    passo("3 «Cancelar» não começa nada", not pg.evaluate("!!LS.get('actCurso')"))
    resp["v"] = True; comecar(); pg.wait_for_timeout(1000)
    passo("4 «OK» começa outra vez", pg.evaluate("!!LS.get('actCurso')") or pg.locator("#fa-foto").count() == 1)
    if LG != "pt": passo("5 pergunta traduzida", "Já marcou" not in m, m[:80])
    passo("6 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    print("RESULTADO:", "OK" if all(res.values()) and not erros else "FALHOU")
    print("ERROS JS:", erros or "nenhum"); b.close()
srv.terminate()
