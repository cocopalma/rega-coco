# v300 (30/11/2026, Valdo: «o módulo do plantio pode ser colocado mesmo sem termos já área de 2027»): plantio (4 etapas) e chegada
# das mudas, só nos campos da campanha do plantio (2027). Simulação: PR900501-1 e PR900502-1 são da campanha 2027. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8902"').replace("localhost:8858", "localhost:8902"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
T = {"pt": ("Plantio: registar o trabalho de hoje", "Chegaram mudas ao campo", "Calcário", "Plantio deste campo", "🌳 Plantio"),
     "en": ("Planting: record today's work", "Seedlings arrived at the field", "Lime", "Planting in this field", "🌳 Planting"),
     "sw": ("Upandaji: rekodi kazi ya leo", "Miche imefika shambani", "Chokaa", "Upandaji wa shamba hili", "🌳 Upandaji")}[LG]
BLOB = "(() => new Promise((r) => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; c.getContext('2d').fillRect(0, 0, 64, 48); c.toBlob(r, 'image/jpeg', .8); }))()"
P = "PR900501-1"
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-11-30T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "activista"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(800)
    passo("1 config do plantio no telefone (campanha 2027)", pg.evaluate("pltCfg().campanha === 2027 && pltCfg().doses.calcario === 0.2"))
    passo("2 campo da campanha 2027 no telefone", pg.evaluate(f"campoPlantio(S.areas.find(a=>a.id==='{P}'))") and not pg.evaluate("campoPlantio(S.areas.find(a=>a.id==='PR900101-1'))"))
    pg.evaluate("mudar('lista')"); pg.wait_for_timeout(700)
    passo("3 vista «Plantio» nos botões da lista", T[4] in pg.inner_text("#ver-lista"), pg.inner_text("#ver-lista"))
    pg.evaluate("setVerAct('plt')"); pg.wait_for_timeout(600)
    ids = pg.evaluate("[...document.querySelectorAll('#lista .item')].map(e=>e.dataset.id)")
    passo("4 na vista «Plantio» só os campos de 2027 do activista", ids == [P], str(ids))
    ficha(pg, P); tf = pg.inner_text("#folha-c")
    passo("5 ficha: botões do plantio e das mudas, sem a cava-roda", T[0] in tf and T[1] in tf and pg.locator("#b-act").count() == 0, tf[:500].replace("\n", " | "))
    ficha(pg, "PR900101-1")
    passo("6 campo de 2026: cava-roda, sem plantio", pg.locator("#b-act").count() == 1 and pg.locator("#b-plt").count() == 0)
    # demarcação
    pg.evaluate("LS.set('jornada', { id: crypto.randomUUID(), activista_id: S.perfil.activista_id, data: hojeISO(), pessoas: 5, inicio_em: new Date().toISOString() })")
    pg.evaluate(f"DEMO.irPara('{P}')"); pg.wait_for_timeout(3000)
    pg.evaluate(f"ecraPltEtapa('{P}')"); pg.wait_for_timeout(500)
    passo("7 etapa sugerida: demarcação", pg.evaluate("document.querySelector('#pl-et .chip.on')?.dataset.k") == "demarcacao")
    pg.click("#pl-ok"); pg.wait_for_timeout(6000)
    passo("8 início marcado (pltCurso)", pg.evaluate("!!pltCurso() && pltCurso().etapa === 'demarcacao'"), str(pg.evaluate("pltCurso()"))[:200])
    pg.evaluate(f"(async () => {{ const b = await {BLOB}; await guardarFotoPlt('entrada', b); await guardarFotoPlt('durante', b); }})()"); pg.wait_for_timeout(800)
    ficha(pg, P)
    passo("9 ficha com o trabalho em curso", pg.locator("#plt-curso").count() == 1 and pg.locator("#b-plt-fim").count() == 1)
    pg.evaluate("ecraFimPlt()"); pg.wait_for_timeout(500)
    pg.fill("#pf-q", "150"); pg.fill("#pf-pess", "5")
    pg.evaluate(f"(async () => {{ S.pltFoto = await {BLOB}; }})()"); pg.wait_for_timeout(300)
    pg.click("#pf-ok"); pg.wait_for_timeout(6000)
    passo("10 demarcação guardada (150 covas)", pg.evaluate(f"totaisPlt('{P}').demarcacao") == 150 and not pg.evaluate("pltCurso()"), str(pg.evaluate(f"totaisPlt('{P}')")))
    # preparação com mais covas do que as abertas: aviso e insumos
    pg.evaluate(f"S.pltPend = {{ id: '{P}', etapa: 'preparacao', motivo_tecnico: null }}; pltEntrada('{P}')"); pg.wait_for_timeout(6000)
    pg.evaluate(f"(async () => {{ const b = await {BLOB}; await guardarFotoPlt('entrada', b); await guardarFotoPlt('durante', b); }})()"); pg.wait_for_timeout(800)
    pg.evaluate("ecraFimPlt()"); pg.wait_for_timeout(500); pg.fill("#pf-q", "100"); pg.wait_for_timeout(300)
    av = pg.inner_text("#pf-aviso")
    passo("11 aviso: mais covas preparadas do que abertas (não bloqueia)", pg.locator("#pf-av").count() == 1, av[:300].replace("\n", " | "))
    passo("12 insumos para 100 covas: 20 kg calcário, 30 kg superfosfato, 2 kg hidrogel", T[2] in av and "20 kg" in av and "30 kg" in av and "2 kg" in av, av[:300])
    pg.screenshot(path=f"/home/claude/rega-test/v300_fim_{LG}.png", full_page=True)
    pg.fill("#pf-pess", "5"); pg.evaluate(f"(async () => {{ S.pltFoto = await {BLOB}; }})()"); pg.wait_for_timeout(300)
    pg.click("#pf-ok"); pg.wait_for_timeout(6000)
    # mudas
    pg.evaluate(f"ecraMudas('{P}')"); pg.wait_for_timeout(500)
    pg.fill("#mu-n", "160"); pg.click("#mu-tr .chip[data-k=tuktuk]"); pg.wait_for_timeout(200)
    pg.evaluate(f"(async () => {{ S.mudasFoto = await {BLOB}; }})()"); pg.wait_for_timeout(300)
    pg.click("#mu-ok"); pg.wait_for_timeout(1000)
    passo("13 tuk-tuk sem código: recusa", "tuk" in pg.inner_text("#mu-msg").lower(), pg.inner_text("#mu-msg"))
    pg.select_option("#mu-cod", "12"); pg.click("#mu-ok"); pg.wait_for_timeout(6000)
    passo("14 mudas guardadas (160)", pg.evaluate(f"totaisPlt('{P}').mudas") == 160, str(pg.evaluate(f"totaisPlt('{P}')")))
    pg.evaluate("sincronizar(true)"); pg.wait_for_timeout(5000)
    passo("15 enviado (filas vazias)", pg.evaluate("filaPlt().length === 0 && filaMudas().length === 0"), str(pg.evaluate("[filaPlt(), filaMudas()].map(f=>f.map(x=>x._recusa))")))
    ficha(pg, P); pg.wait_for_timeout(1500); tp = pg.inner_text("#f-plt")
    passo("16 ficha: plantio deste campo com os registos", T[3] in tp and "150" in tp and "160" in tp, tp[:500].replace("\n", " | "))
    pg.screenshot(path=f"/home/claude/rega-test/v300_ficha_{LG}.png", full_page=True)
    pg.evaluate("fecharFolha(); mudar('lista'); setVerAct('plt')"); pg.wait_for_timeout(800)
    passo("17 situação na lista: em curso", pg.evaluate(f"situacao(S.areas.find(a=>a.id==='{P}')).cod") == "pltcurso")
    # técnico regista pela equipa
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(500)
    pg.evaluate(f"ecraPltEtapa('{P}')"); pg.wait_for_timeout(500)
    passo("18 técnico: pergunta porque regista pela equipa", pg.locator("#pl-tec").count() == 1)
    pg.evaluate("fecharFolha(); mudar('mapa'); setVerAct('plt')"); pg.wait_for_timeout(1200)
    passo("19 legenda do plantio no mapa", pg.evaluate("[...document.querySelectorAll('.leg-pl')].some(e => e.style.display !== 'none')"))
    passo("20 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("21 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
