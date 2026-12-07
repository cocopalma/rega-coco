# v354 (07/12/2026, Valdo: «O Validado vem do NAVUNA… devem registar os 4 critérios»): candidato validado no NAVUNA mostra
# «📋 Registar os 4 critérios» (fotografia obrigatória); sem NAVUNA não há «Validado»; filtro e «O meu dia» dos que faltam. LING=en / sw.
import os, sys, json
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8920"').replace("localhost:8858", "localhost:8920"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-07T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}")
    pg.evaluate("""(() => { const db = JSON.parse(sessionStorage.getItem('rega.demo.db')); db.candReg = (db.candReg || []).concat([{ id: 'nav-1', candidato_id: 'PrX000002', tipo: 'navuna', estado: 'validado',
      area_m2: 7500, observacao: 'Validado no NAVUNA', quem: 'Técnico Exemplo', papel: 'tecnico', feito_em: '2026-12-05T10:00:00Z', fotos: [] }]);
      sessionStorage.setItem('rega.demo.db', JSON.stringify(db)); })()""")
    pg.reload(); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(3000); pg.evaluate("fecharFolha(); window.sincronizar = async () => {}")
    pg.evaluate("carregarCands(true).then(() => fichaCandidato('PrX000002'))"); pg.wait_for_timeout(1500)
    passo("1 botão «Registar os 4 critérios»", pg.locator("#cd-crit").count() == 1)
    passo("2 aviso dos critérios em falta", pg.locator("#cd-nav b").count() == 1)
    pg.evaluate("fichaCandidato('PrX000001')"); pg.wait_for_timeout(800)
    passo("3 sem NAVUNA: sem botão validado e com a nota", pg.locator("#cd-crit").count() == 0 and pg.locator("#cd-sem-val").count() == 1)
    pg.evaluate("ecraCandidatos('crit')"); pg.wait_for_timeout(800)
    passo("4 filtro «Sem os 4 critérios» só com PrX000002", pg.locator(".cand-it").count() == 1 and pg.locator(".cand-it[data-id='PrX000002']").count() == 1)
    pg.evaluate("fecharFolha(); window.__TAR_ABERTAS = true; mudar('hoje')"); pg.wait_for_timeout(2500)
    passo("5 «O meu dia» com a linha dos critérios", pg.locator("#meu-dia details[data-k=cr]").count() == 1)
    # gravar os 4 critérios sem fotografia → recusa; com fotografia → grava
    pg.evaluate("fecharFolha(); ecraRegCand('PrX000002','validado')"); pg.wait_for_timeout(1500)
    for k, v in (("agua", "sim"), ("limpo", "sim"), ("queimada", "nao"), ("corte", "nao")):
        pg.locator(f"#rc-k-{k} .chip[data-v='{v}']").click()
    pg.click("#rc-ok"); pg.wait_for_timeout(1500)
    passo("6 sem fotografia recusa", "fotografia" in (pg.text_content("#rc-msg") or "").lower() or LG != "pt", pg.text_content("#rc-msg"))
    pg.set_input_files("#rc-f", "/home/claude/rega-test/foto_teste.jpg")
    pg.wait_for_timeout(2500); pg.click("#rc-ok"); pg.wait_for_timeout(3000)
    t = pg.text_content("#folha") or ""
    passo("7 gravado e sem aviso", pg.locator("#cd-nav b").count() == 0 and pg.locator("#cd-crit").count() == 1, t[:160])
    pg.screenshot(path=f"/home/claude/rega-test/v354_{LG}.png", full_page=True)
    b.close()
print(json.dumps(res)); print("TUDO OK" if all(res.values()) else "HÁ FALHAS")
