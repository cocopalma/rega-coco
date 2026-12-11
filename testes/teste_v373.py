# v373 (11/12/2026, Valdo): a validação de um activista no NAVUNA fica pendente até o técnico aprovar. LING=en / sw.
import os, sys, json
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8921"').replace("localhost:8858", "localhost:8921"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-11T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}")
    pg.evaluate("""(() => { const db = JSON.parse(sessionStorage.getItem('rega.demo.db')); db.candReg = (db.candReg || []).concat([
      { id: 'nav-act', candidato_id: 'PrX000002', tipo: 'navuna', estado: 'validado', area_m2: 7500, observacao: 'Validado no NAVUNA', quem: 'Activista Exemplo', papel: 'activista', aprovacao: 'por_aprovar', feito_em: '2026-12-10T10:00:00Z', fotos: [] },
      { id: 'nav-tec', candidato_id: 'PrX000003', tipo: 'navuna', estado: 'validado', area_m2: 5000, observacao: 'Validado no NAVUNA', quem: 'Técnico Exemplo', papel: 'tecnico', feito_em: '2026-12-10T10:00:00Z', fotos: [] }]);
      sessionStorage.setItem('rega.demo.db', JSON.stringify(db)); })()""")
    pg.reload(); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(3000); pg.evaluate("fecharFolha(); window.sincronizar = async () => {}")
    pg.evaluate("carregarCands(true).then(() => fichaCandidato('PrX000002'))"); pg.wait_for_timeout(1500)
    passo("1 pendente: aviso e botões de aprovar", pg.locator("#cd-nav-pend").count() == 1 and pg.locator("#cd-nav-ap").count() == 1 and pg.locator("#cd-nav").count() == 0)
    passo("2 pendente: não conta como validado", pg.evaluate("estCand(candsTodos().find((x) => x.id === 'PrX000002')).estado") == "por_visitar")
    passo("3 pendente: sem «Já validei…» nem «Registar os 4 critérios»", pg.locator("#cd-crit-antes").count() == 0 and pg.locator("#cd-crit").count() == 0)
    pg.evaluate("fichaCandidato('PrX000003')"); pg.wait_for_timeout(1000)
    passo("4 técnico no NAVUNA: validado como antes", pg.locator("#cd-nav").count() == 1 and pg.locator("#cd-nav-pend").count() == 0)
    pg.evaluate("fecharFolha(); window.__TAR_ABERTAS = true; mudar('hoje')"); pg.wait_for_timeout(2500)
    passo("5 «O meu dia» com a linha das validações por aprovar", pg.locator("#meu-dia details[data-k=pp]").count() == 1)
    pg.evaluate("fichaCandidato('PrX000002')"); pg.wait_for_timeout(1000)
    pg.click("#cd-nav-ap"); pg.wait_for_timeout(800)
    passo("6 ecrã de aprovar com título do NAVUNA", "NAVUNA" in (pg.text_content("#folha h2") or ""), pg.text_content("#folha h2"))
    pg.fill("#ac-mot", "Confirmei no campo"); pg.click("#ac-ok"); pg.wait_for_timeout(1500)
    passo("7 aprovado no telefone: deixa de estar pendente", pg.locator("#cd-nav-pend").count() == 0 and pg.locator("#cd-nav").count() == 1)
    pg.screenshot(path=f"/home/claude/rega-test/v373_{LG}.png", full_page=True)
    b.close()
print(json.dumps(res)); print("TUDO OK" if all(res.values()) else "HÁ FALHAS")
