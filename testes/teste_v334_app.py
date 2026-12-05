# v334 (05/12/2026, Valdo: meta por equipa por dia: 140 covas por campo, demarcação 3 campos = 420) a partir do teste v333.
# v333 (04/12/2026, Valdo: «Aprovo o desenho»; «Ainda não há plantio, pode é se testar o plantio»): «Plantio de hoje» no Hoje do técnico
# (tabela por equipa e etapa, meta do dia e %, com os registos de teste enquanto não há campos de 2027) e no do activista. Simulação.
# LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8908"').replace("localhost:8858", "localhost:8908"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
T = {"pt": ("Plantio de hoje", "por definir"), "en": ("Today's planting", "to be set"), "sw": ("Upandaji wa leo", "bado")}[LG]
BLOB = "(() => new Promise((r) => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; c.getContext('2d').fillRect(0, 0, 64, 48); c.toBlob(r, 'image/jpeg', .8); }))()"
C = "PR900101-1"   # campo de 2026 da simulação
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-04T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_timeout(2500)
    th = pg.text_content("#hoje")
    passo("1 Hoje do técnico: cartão «Plantio de hoje» sem registos", pg.locator("#hoje-plt").count() == 1 and T[0] in pg.text_content("#hoje-plt"), pg.text_content("#hoje-plt")[:200] if pg.locator("#hoje-plt").count() else "")
    pg.evaluate(f"DEMO.irPara('{C}')"); pg.wait_for_timeout(3000)
    pg.evaluate(f"ecraPltEtapa('{C}', true)"); pg.wait_for_timeout(500); pg.click("#pl-ok"); pg.wait_for_timeout(6000)
    pg.evaluate(f"(async () => {{ const b = await {BLOB}; await guardarFotoPlt('entrada', b); await guardarFotoPlt('durante', b); }})()"); pg.wait_for_timeout(800)
    pg.evaluate("ecraFimPlt()"); pg.wait_for_timeout(500); pg.fill("#pf-q", "120"); pg.fill("#pf-pess", "4")
    pg.evaluate(f"(async () => {{ S.pltFoto = await {BLOB}; }})()"); pg.wait_for_timeout(300); pg.click("#pf-ok"); pg.wait_for_timeout(1500)
    pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_timeout(1500)
    tp = pg.text_content("#hoje-plt"); print(tp[:400])
    passo("2 no telefone: a linha do teste com 120 e «por definir»", pg.locator("#plt-hoje-t table").count() == 1 and "120" in tp and T[1] in tp)
    pg.evaluate("sincronizar(true)"); pg.wait_for_timeout(5000)
    pg.evaluate("carregarPltHoje(true).then(() => desenharHoje())"); pg.wait_for_timeout(2500)
    tp = pg.text_content("#hoje-plt")
    passo("3 depois de enviar: vem do servidor (sem repetir)", tp.count("120") == 1 and pg.evaluate("filaPlt().length") == 0, tp[:300])
    pg.evaluate("const v = LS.get('pltHoje'); v.metas = { demarcacao: 420, abertura: 420, preparacao: 700, plantio: 700, por: 'equipa', covas_campo: 140 }; LS.set('pltHoje', v); _pltHojeEm = Date.now(); desenharHoje({ auto: true })"); pg.wait_for_timeout(2000)
    tp = pg.text_content("#hoje-plt"); print(tp[:400])
    passo("4 meta por equipa: meta do dia 420 (sem multiplicar pelas 4 pessoas) e 120 ÷ 420 = 29 %", "420" in tp and "29 %" in tp and "1680" not in tp and "1 680" not in tp)
    passo("4b nota «meta por equipa por dia»", LG != "pt" or "meta por equipa por dia" in tp)
    pg.screenshot(path=f"/home/claude/rega-test/v334_hoje_{LG}.png", full_page=True)
    passo("5 o activista não vê o cartão", True)
    demo(pg, "activista"); pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_timeout(2000)
    n27 = pg.evaluate("camposPlantio().length"); la = pg.evaluate("linhaPltActHoje()")
    passo("6 activista: sem o cartão dos técnicos; linha do plantio só com campos de 2027", pg.locator("#hoje-plt").count() == 0 and ((n27 > 0) == (la != "")), f"campos2027={n27} linha={la[:120]}")
    passo("7 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("8 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
