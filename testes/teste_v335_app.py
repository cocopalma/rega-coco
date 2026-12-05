# v335 (05/12/2026, Valdo: «A preparação e plantio devem estar juntos sempre»; um só registo; meta do dia = soma das partes de cada etapa).
# Técnico, plantio em teste na simulação: demarcação 140 + «Preparação e plantio» 140 no mesmo campo; o servidor guarda as duas etapas;
# Hoje: demarcação 140 de 420 (33 %), preparação e plantio 140 de 700 (20 %), «Dia (soma das etapas)» 53 %. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8910"').replace("localhost:8858", "localhost:8910"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
T = {"pt": ("Preparação e plantio", "Dia (soma das etapas)"), "en": ("Hole preparation and planting", "Day (sum of the stages)"), "sw": ("Maandalizi ya mashimo na upandaji", "Siku (jumla ya hatua)")}[LG]
BLOB = "(() => new Promise((r) => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; c.getContext('2d').fillRect(0, 0, 64, 48); c.toBlob(r, 'image/jpeg', .8); }))()"
C = "PR900101-1"
def registar(pg, chip, q):
    pg.evaluate(f"ecraPltEtapa('{C}', true)"); pg.wait_for_timeout(500)
    pg.click(f"#pl-et .chip[data-k='{chip}']"); pg.click("#pl-ok"); pg.wait_for_timeout(6000)
    pg.evaluate(f"(async () => {{ const b = await {BLOB}; await guardarFotoPlt('entrada', b); await guardarFotoPlt('durante', b); }})()"); pg.wait_for_timeout(800)
    pg.evaluate("ecraFimPlt()"); pg.wait_for_timeout(500); pg.fill("#pf-q", str(q)); pg.fill("#pf-pess", "4")
    pg.evaluate(f"(async () => {{ S.pltFoto = await {BLOB}; }})()"); pg.wait_for_timeout(300)
    t = pg.text_content(".folha") if pg.locator(".folha").count() else ""
    pg.click("#pf-ok"); pg.wait_for_timeout(1500); return t
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-05T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.evaluate(f"DEMO.irPara('{C}')"); pg.wait_for_timeout(3000)
    pg.evaluate(f"ecraPltEtapa('{C}', true)"); pg.wait_for_timeout(500)
    ks = pg.evaluate("[...document.querySelectorAll('#pl-et .chip')].map((b) => b.dataset.k)")
    passo("1 três etapas para escolher: demarcação, abertura, preparação e plantio", ks == ["demarcacao", "abertura", "preparacao_plantio"], str(ks))
    passo("1b o nome «Preparação e plantio»", T[0] in pg.text_content("#pl-et"))
    pg.evaluate(f"abrirFicha('{C}')"); pg.wait_for_timeout(500)
    registar(pg, "demarcacao", 140)
    tf = registar(pg, "preparacao_plantio", 140)
    passo("2 fim: insumos da preparação para 140 covas", "28" in tf and "42" in tf, tf[:300])
    tot = pg.evaluate(f"totaisPlt('{C}', true)")
    passo("3 no telefone: 140 preparadas e 140 plantadas", tot.get("preparacao") == 140 and tot.get("plantio") == 140, str(tot))
    pg.evaluate("sincronizar(true)"); pg.wait_for_timeout(5000)
    srv = pg.evaluate("(async () => (await sb.rpc('plantio_campo', { p_area: '%s' })).data.registos.map((x) => x.etapa).sort())()" % C)
    passo("4 o servidor guardou as duas etapas", srv == ["demarcacao", "plantio", "preparacao"] and pg.evaluate("filaPlt().length") == 0, str(srv))
    tot2 = pg.evaluate(f"totaisPlt('{C}', true)")
    passo("5 depois de enviar: os totais não dobram", tot2.get("preparacao") == 140 and tot2.get("plantio") == 140, str(tot2))
    pg.evaluate("carregarPltHoje(true).then(() => { const v = LS.get('pltHoje'); v.metas = { demarcacao: 420, abertura: 420, preparacao: 700, plantio: 700, por: 'equipa', covas_campo: 140 }; LS.set('pltHoje', v); _pltHojeEm = Date.now(); mudar('hoje'); })"); pg.wait_for_timeout(3000)
    tp = pg.text_content("#hoje-plt"); print(tp[:500])
    passo("6 Hoje: uma linha «Preparação e plantio» com 140 (não 280) e 20 %", T[0] in tp and "20 %" in tp and "280" not in tp)
    passo("7 Hoje: demarcação 33 % e «Dia (soma das etapas)» 53 %", "33 %" in tp and T[1] in tp and "53 %" in tp)
    pg.screenshot(path=f"/home/claude/rega-test/v335_hoje_{LG}.png", full_page=True)
    passo("8 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("9 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
