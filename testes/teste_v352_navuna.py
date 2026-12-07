# v352 (07/12/2026, Valdo): candidato com campo medido no NAVUNA conta como validado (registo «navuna»); a ficha diz que falta
# a visita na app; o histórico mostra «Medição no NAVUNA». Simulação. LING=en / sw.
import os, sys, json
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8918"').replace("localhost:8858", "localhost:8918"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-07T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}")
    pg.evaluate("""(() => { const db = JSON.parse(sessionStorage.getItem('rega.demo.db')); db.candReg = (db.candReg || []).concat([{ id: 'nav-1', candidato_id: 'PrX000002', tipo: 'navuna', estado: 'validado',
      area_m2: 7500, observacao: 'Validado no NAVUNA: PRX000002-1 medido a 05/12/2026 por Supervisor Exemplo.', quem: 'Supervisor Exemplo', papel: 'supervisor', feito_em: '2026-12-05T10:00:00Z', fotos: [] }]);
      sessionStorage.setItem('rega.demo.db', JSON.stringify(db)); })()""")
    pg.reload(); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(3000); pg.evaluate("fecharFolha(); window.sincronizar = async () => {}")
    pg.evaluate("carregarCands(true).then(() => fichaCandidato('PrX000002'))"); pg.wait_for_timeout(1500)
    t = pg.text_content("#folha")
    passo("1 situação validado", "Validado" in t or "Validated" in t or LG == "sw", t[:200])
    passo("2 aviso da medição no NAVUNA e da ficha em falta", pg.locator("#folha .msg.info", has_text="NAVUNA").count() >= 1)
    passo("3 histórico com «Medição no NAVUNA»", ("Medição no NAVUNA" in t) if LG == "pt" else ("NAVUNA" in t), "")
    pg.screenshot(path=f"/home/claude/rega-test/v352_navuna_{LG}.png", full_page=True)
    b.close()
print(json.dumps(res)); print("TUDO OK" if all(res.values()) else "HÁ FALHAS")
