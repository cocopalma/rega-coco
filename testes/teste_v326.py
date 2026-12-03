# v326 (03/12/2026, Valdo: «Aqui não está o módulo de plantio»): sem campos da campanha do plantio e com o plantio em teste ligado,
# a barra «Ver por actividade» mostra «🌳 Plantio (teste)» a técnicos, supervisores e gestores, com todos os campos e os registos de
# teste. Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8926"').replace("localhost:8858", "localhost:8926"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
T = {"pt": ("Plantio (teste)", "Plantio em teste: ainda não há"), "en": ("Planting (test)", "Planting test: there are no"),
     "sw": ("Upandaji (jaribio)", "Jaribio la upandaji: bado")}[LG]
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
    nl = pg.evaluate("S.nLista"); vis = pg.evaluate("visiveis().length")
    passo("2 lista com todos os campos e o aviso do teste", nl == vis and nl > 0 and pg.is_visible("#plt-info") and T[1] in pg.inner_text("#plt-info"), f"{nl}/{vis}")
    pg.screenshot(path=f"/home/claude/rega-test/v326_lista_{LG}.png")
    pg.evaluate("mudar('mapa')"); pg.wait_for_timeout(1500)
    mb = pg.locator("#ver-mapa button[data-v=plt]")
    passo("3 mapa: botão «Plantio (teste)» activo", mb.count() == 1 and T[0] in mb.inner_text() and "on" in (mb.get_attribute("class") or ""))
    pg.screenshot(path=f"/home/claude/rega-test/v326_mapa_{LG}.png")
    # registo de teste: o campo passa a «em curso» na vista
    pg.evaluate(f"DEMO.irPara('{C}')"); pg.wait_for_timeout(3000)
    pg.evaluate(f"ecraPltEtapa('{C}', true)"); pg.wait_for_timeout(500); pg.click("#pl-ok"); pg.wait_for_timeout(6000)
    pg.evaluate(f"(async () => {{ const b = await {BLOB}; await guardarFotoPlt('entrada', b); await guardarFotoPlt('durante', b); }})()"); pg.wait_for_timeout(800)
    pg.evaluate("ecraFimPlt()"); pg.wait_for_timeout(500); pg.fill("#pf-q", "40"); pg.fill("#pf-pess", "3")
    pg.evaluate(f"(async () => {{ S.pltFoto = await {BLOB}; }})()"); pg.wait_for_timeout(300); pg.click("#pf-ok"); pg.wait_for_timeout(1500)
    s = pg.evaluate(f"situacao(S.areas.find(a => a.id === '{C}'))")
    passo("4 campo com teste: «em curso» na vista do plantio", s["cod"] == "pltcurso" and "40" in s["txt"], str(s))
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
