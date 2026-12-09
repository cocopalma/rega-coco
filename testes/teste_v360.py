# v360 (09/12/2026, Valdo: «Nos campos que vêm do NAVUNA deve-se escrever a nota validados através do NAVUNA»): ficha do candidato
# validado no NAVUNA diz «Validado através do NAVUNA» (na ficha e no histórico). LING=en / sw.
import os, sys, json
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8921"').replace("localhost:8858", "localhost:8921"))
LG = os.environ.get("LING", "pt"); res = {}
ESP = {"pt": "Validado através do NAVUNA", "en": "Validated through NAVUNA", "sw": "Imethibitishwa kupitia NAVUNA"}[LG]
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-09T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}")
    pg.evaluate("""(() => { const db = JSON.parse(sessionStorage.getItem('rega.demo.db')); db.candReg = (db.candReg || []).concat([{ id: 'nav-1', candidato_id: 'PrX000002', tipo: 'navuna', estado: 'validado',
      area_m2: 7500, observacao: 'Validado no NAVUNA', quem: 'Técnico Exemplo', papel: 'tecnico', feito_em: '2026-12-05T10:00:00Z', fotos: [] }]);
      sessionStorage.setItem('rega.demo.db', JSON.stringify(db)); })()""")
    pg.reload(); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(3000); pg.evaluate("fecharFolha(); window.sincronizar = async () => {}")
    pg.evaluate("carregarCands(true).then(() => fichaCandidato('PrX000002'))"); pg.wait_for_timeout(2500)
    t = pg.text_content("#cd-nav") or ""
    passo("1 ficha diz «" + ESP + "»", ESP in t, t[:120])
    f = pg.text_content("#folha") or ""
    passo("2 sem «medição no NAVUNA»", "pela medição no NAVUNA" not in f and "by the NAVUNA measurement" not in f, "")
    passo("3 histórico com o mesmo texto", f.count(ESP) >= 2, str(f.count(ESP)))
    b.close()
print(json.dumps(res)); print("TUDO OK" if all(res.values()) else "HÁ FALHAS")
