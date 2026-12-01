# v301 (01/12/2026, Valdo: «O plantio vai começar em Fevereiro, mas eu queria que o módulo já estivesse ligado para teste»):
# plantio em teste em qualquer campo (técnico, supervisor, gestor); o activista não; o plantio real conta como actividade do dia;
# interruptor em Gestão › Configurações. Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8903"').replace("localhost:8858", "localhost:8903"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
T = {"pt": ("Plantio: registar um teste", "Plantio em teste", "Plantio deste campo", "Teste guardado"),
     "en": ("Planting: record a test", "Planting in test mode", "Planting in this field", "Test saved"),
     "sw": ("Upandaji: rekodi jaribio", "Upandaji kwa majaribio", "Upandaji wa shamba hili", "Jaribio limehifadhiwa")}[LG]
BLOB = "(() => new Promise((r) => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; c.getContext('2d').fillRect(0, 0, 64, 48); c.toBlob(r, 'image/jpeg', .8); }))()"
C = "PR900101-1"   # campo de 2026 da simulação
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-01T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "activista"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(800)
    passo("1 config: teste ligado", pg.evaluate("pltCfg().teste === true"))
    ficha(pg, C)
    passo("2 activista: sem o plantio em teste", pg.locator("#plt-teste-bts").count() == 0)
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(800)
    ficha(pg, C); tf = pg.inner_text("#folha-c")
    passo("3 técnico: ficha de um campo de 2026 com o plantio em teste", pg.locator("#plt-teste-bts").count() == 1 and T[0] in tf, tf[-400:].replace("\n", " | "))
    pg.evaluate(f"DEMO.irPara('{C}')"); pg.wait_for_timeout(3000)
    pg.evaluate(f"ecraPltEtapa('{C}', true)"); pg.wait_for_timeout(500)
    passo("4 teste: aviso e sem a pergunta «pela equipa»", pg.locator("#plt-teste-av").count() == 1 and pg.locator("#pl-tec").count() == 0)
    pg.click("#pl-ok"); pg.wait_for_timeout(6000)
    passo("5 início marcado em teste", pg.evaluate("!!pltCurso() && pltCurso().teste === true && pltCurso().activista_id === null"), str(pg.evaluate("pltCurso()"))[:200])
    pg.evaluate(f"(async () => {{ const b = await {BLOB}; await guardarFotoPlt('entrada', b); await guardarFotoPlt('durante', b); }})()"); pg.wait_for_timeout(800)
    pg.evaluate("ecraFimPlt()"); pg.wait_for_timeout(500)
    pg.fill("#pf-q", "40"); pg.fill("#pf-pess", "3")
    pg.evaluate(f"(async () => {{ S.pltFoto = await {BLOB}; }})()"); pg.wait_for_timeout(300)
    pg.click("#pf-ok"); pg.wait_for_timeout(1500)
    passo("6 guardado como teste (totais de teste 40, reais 0)", pg.evaluate(f"totaisPlt('{C}', true).demarcacao === 40 && totaisPlt('{C}').demarcacao === 0"), str(pg.evaluate(f"[totaisPlt('{C}', true), totaisPlt('{C}')]")))
    pg.evaluate(f"ecraMudas('{C}', '', null, true)"); pg.wait_for_timeout(500)
    passo("7 mudas em teste: aviso e sem a pergunta «pela equipa»", pg.locator("#plt-teste-av").count() == 1 and pg.locator("#mu-tec").count() == 0)
    pg.fill("#mu-n", "30"); pg.click("#mu-tr .chip[data-k=camiao]"); pg.evaluate(f"(async () => {{ S.mudasFoto = await {BLOB}; }})()"); pg.wait_for_timeout(300)
    pg.click("#mu-ok"); pg.wait_for_timeout(5000)
    passo("8 mudas de teste guardadas", pg.evaluate(f"totaisPlt('{C}', true).mudas") == 30)
    pg.evaluate("sincronizar(true)"); pg.wait_for_timeout(5000)
    passo("9 enviado (filas vazias)", pg.evaluate("filaPlt().length === 0 && filaMudas().length === 0"), str(pg.evaluate("[filaPlt(), filaMudas()].map(f=>f.map(x=>x._recusa))")))
    ficha(pg, C); pg.wait_for_timeout(1500); tp = pg.inner_text("#f-plt")
    passo("10 ficha: plantio deste campo (teste) com 🧪", T[2] in tp and "🧪" in tp and "40" in tp and "30" in tp, tp[:400].replace("\n", " | "))
    pg.screenshot(path=f"/home/claude/rega-test/v301_ficha_{LG}.png", full_page=True)
    passo("11 temAct: o plantio conta como actividade", pg.evaluate("temAct({ plantio: { campos: 1, abertura: 10 } }) && !temAct({}) && linhaPltEquipa({ plantio: { campos: 1, abertura: 10 } }).includes('10')"))
    # gestor: interruptor
    demo(pg, "gestor"); pg.evaluate("fecharFolha(); mudar('gestao')"); pg.wait_for_timeout(1500)
    pg.evaluate("document.querySelectorAll('details.gac').forEach(d=>d.open=true)"); pg.wait_for_timeout(500)
    passo("12 Gestão: cartão «Plantio em teste»", pg.locator("#plt-onoff").count() == 1 and T[1] in pg.text_content("#plt-onoff"), pg.text_content("#plt-onoff")[:200] if pg.locator("#plt-onoff").count() else "")
    pg.evaluate("window.confirm = () => true"); pg.evaluate("mudarPltTeste(false)"); pg.wait_for_timeout(1500)
    passo("13 desligado: config no telefone", pg.evaluate("pltCfg().teste === false"))
    ficha(pg, C)
    passo("14 desligado: sem o plantio em teste na ficha", pg.locator("#plt-teste-bts").count() == 0)
    passo("15 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("16 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
