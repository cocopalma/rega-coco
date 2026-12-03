# v327 (03/12/2026, Valdo: «O módulo de plantio é apenas para as mudas que vão ser plantadas em 2027»; opção 3, «mas os técnicos e
# supervisores têm de poder testar o módulo»): sem campos de 2027 a vista «🌳 Plantio (teste)» fica sem campos (lista e mapa) com o
# aviso; o teste continua na ficha de cada campo. Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8927"').replace("localhost:8858", "localhost:8927"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
T = {"pt": ("Plantio (teste)", "Ainda não há campos da campanha de 2027", "abra a ficha de qualquer campo"), "en": ("Planting (test)", "There are no fields from the 2027 campaign", "open the card of any field"),
     "sw": ("Upandaji (jaribio)", "Bado hakuna mashamba ya kampeni ya 2027", "fungua kadi ya shamba lolote")}[LG]
BLOB = "(() => new Promise((r) => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; c.getContext('2d').fillRect(0, 0, 64, 48); c.toBlob(r, 'image/jpeg', .8); }))()"
SEM27 = "S.areas.forEach(a => { if (+a.campanha === 2027) { a._c27 = 1; a.campanha = 2026; } }); S._cpC = null; mostrarVerAct()"
COM27 = "S.areas.forEach(a => { if (a._c27) a.campanha = 2027; }); S._cpC = null; mostrarVerAct()"
C = "PR900101-1"
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-03T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); mudar('lista')"); pg.wait_for_timeout(1200)
    pg.evaluate(SEM27); pg.wait_for_timeout(500)
    bt = pg.locator("#ver-lista button[data-v=plt]")
    passo("1 sem campos de 2027: botão «Plantio (teste)»", pg.evaluate("camposPlantio().length") == 0 and bt.count() == 1 and T[0] in bt.inner_text(), bt.inner_text() if bt.count() else "")
    pg.evaluate("setVerAct('plt')"); pg.wait_for_timeout(1200)
    nl = pg.evaluate("S.nLista"); it = pg.locator("#lista .item").count(); av = pg.inner_text("#plt-info") if pg.is_visible("#plt-info") else ""
    passo("2 lista sem campos e com o aviso", nl == 0 and it == 0 and T[1] in av and T[2] in av, f"{nl}/{it} {av[:80]}")
    pg.screenshot(path=f"/home/claude/rega-test/v327_lista_{LG}.png")
    pg.evaluate("mudar('mapa')"); pg.wait_for_timeout(1500)
    mb = pg.locator("#ver-mapa button[data-v=plt]")
    nm = pg.evaluate("(() => { let n = 0; mapa.eachLayer(l => { if (l.options && l.options.areaId) n++; }); return n; })()")
    ri = pg.inner_text("#ronda-info") if pg.is_visible("#ronda-info") else ""
    passo("3 mapa: botão activo, sem campos e com o aviso", mb.count() == 1 and T[0] in mb.inner_text() and "on" in (mb.get_attribute("class") or "") and pg.evaluate("$('#leg-tot').textContent.trim()") == "" and T[1] in ri, ri)
    pg.screenshot(path=f"/home/claude/rega-test/v327_mapa_{LG}.png")
    pg.evaluate(f"abrirFicha('{C}')"); pg.wait_for_timeout(1200)
    passo("3b ficha: cartão «Plantio (teste)» para testar", pg.is_visible("#plt-teste-bts") and pg.is_visible("#b-plt-t"))
    pg.evaluate("fecharFolha()")
    # registo de teste: o campo passa a «em curso» na vista
    pg.evaluate(f"DEMO.irPara('{C}')"); pg.wait_for_timeout(3000)
    pg.evaluate(f"ecraPltEtapa('{C}', true)"); pg.wait_for_timeout(500); pg.click("#pl-ok"); pg.wait_for_timeout(6000)
    pg.evaluate(f"(async () => {{ const b = await {BLOB}; await guardarFotoPlt('entrada', b); await guardarFotoPlt('durante', b); }})()"); pg.wait_for_timeout(800)
    pg.evaluate("ecraFimPlt()"); pg.wait_for_timeout(500); pg.fill("#pf-q", "40"); pg.fill("#pf-pess", "3")
    pg.evaluate(f"(async () => {{ S.pltFoto = await {BLOB}; }})()"); pg.wait_for_timeout(300); pg.click("#pf-ok"); pg.wait_for_timeout(1500)
    s = pg.evaluate(f"situacao(S.areas.find(a => a.id === '{C}'))")
    passo("4 registo de teste na ficha funciona", s["cod"] == "pltcurso" and "40" in s["txt"], str(s))
    # activista: sem o botão
    demo(pg, "activista"); pg.evaluate("fecharFolha(); mudar('lista')"); pg.wait_for_timeout(1200); pg.evaluate(SEM27); pg.wait_for_timeout(500)
    passo("5 activista: sem o plantio", pg.locator("#ver-lista button[data-v=plt]").count() == 0)
    # com campos de 2027: volta a vista real
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); mudar('lista')"); pg.wait_for_timeout(1200); pg.evaluate(COM27 + "; setVerAct('plt')"); pg.wait_for_timeout(1200)
    bt = pg.locator("#ver-lista button[data-v=plt]")
    passo("6 com campos de 2027: «Plantio» e só esses campos", bt.count() == 1 and T[0] not in bt.inner_text() and not pg.is_visible("#plt-info") and pg.evaluate("S.nLista === camposPlantio().length && S.nLista > 0"), str(pg.evaluate("[S.nLista, camposPlantio().length]")))
    passo("7 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("8 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
