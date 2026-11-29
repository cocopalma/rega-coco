# v276: no cartão «Planos das equipas» do Hoje, em cima só os planos que ainda não estão aprovados; os aprovados numa linha
# fechada «Aprovados (N)» que abre ao tocar. Simulação, supervisor. LING=en / sw.
import os, sys, json
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8886"').replace("localhost:8858", "localhost:8886"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
T = {"pt": ("Aprovados (2)", "Nenhum plano por aprovar."), "en": ("Approved (2)", "No plans to approve."),
     "sw": ("Zilizoidhinishwa (2)", "Hakuna mipango ya kuidhinisha.")}[LG]
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-11-21T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "supervisor"); pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_selector("#meu-dia", timeout=10000); pg.wait_for_timeout(1500)
    pg.evaluate("""(() => { const eq = [...new Set(S.areas.filter((a) => a.activista_id).map((a) => a.activista_id))];
      const A = eq[0], B = eq[1] || eq[0];
      const nome = (i) => (S.activistas.find((x) => x.id === i) || {}).nome || i;
      const dias = [{ n: 1, campos: [{ area_id: S.areas[0].id, plantas: 50 }], plantas: 50 }];
      const pl = (id, act, nm, est) => ({ id, activista_id: act, activista: nome(act) + ' ' + nm, ronda: rondaEquipa(act) || 1, estado: est, dias, criado_em: new Date().toISOString() });
      LS.set('planos', [pl('pl-ok', A, 'POR', 'por_supervisor'), pl('pl-a1', A, 'APR1', 'aprovado'), pl('pl-a2', B, 'APR2', 'aprovado')]);
      S.visiveis = [A, B]; S.plApr = false })()""")
    pg.evaluate("$('#hoje').innerHTML = cartaoPlanos()"); pg.wait_for_timeout(300)
    t = pg.inner_text("#hoje-planos")
    passo("1 plano por aprovar à vista", pg.locator("#hoje-planos > .lin").count() == 1 and "POR" in t, t[:160].replace("\n", " | "))
    sm = pg.locator("#pl-apr > summary")
    passo("2 linha «Aprovados (2)» fechada", sm.count() == 1 and T[0] in sm.inner_text() and not pg.evaluate("$('#pl-apr').open"), sm.inner_text() if sm.count() else "")
    passo("3 aprovados escondidos", not pg.locator("#pl-apr .lin").first.is_visible())
    pg.screenshot(path=f"/home/claude/rega-test/v276_a_{LG}.png")
    sm.click(); pg.wait_for_timeout(300)
    passo("4 tocar abre os aprovados com «Ver»", pg.locator("#pl-apr .lin").count() == 2 and pg.locator("#pl-apr .lin").first.is_visible() and pg.locator("#pl-apr .chip").count() == 2)
    pg.evaluate("$('#hoje').innerHTML = cartaoPlanos()"); pg.wait_for_timeout(200)
    passo("5 continua aberta depois de redesenhar", pg.evaluate("$('#pl-apr').open"))
    pg.click("#pl-apr .chip >> nth=0"); pg.wait_for_timeout(500)
    passo("6 «Ver» abre o plano aprovado", pg.locator("#folha.on").count() == 1 and "APR" in pg.inner_text("#folha"))
    pg.evaluate("fecharFolha(); LS.set('planos', planos().map((p) => ({ ...p, estado: 'aprovado' }))); S.plApr = false; $('#hoje').innerHTML = cartaoPlanos()"); pg.wait_for_timeout(300)
    t = pg.inner_text("#hoje-planos")
    passo("7 todos aprovados: «Nenhum plano por aprovar.» e a linha fechada", T[1] in t and pg.locator("#pl-apr").count() == 1 and pg.locator("#hoje-planos > .lin").count() == 0, t[:160].replace("\n", " | "))
    pg.screenshot(path=f"/home/claude/rega-test/v276_b_{LG}.png")
    passo("8 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    b.close()
print("TUDO OK" if all(res.values()) else "FALHAS: " + ", ".join(k for k, v in res.items() if not v))
