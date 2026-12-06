# v341 (06/12/2026, Valdo): acompanhamento individual com metas (Alafo). Simulação. LING=en / sw.
# Supervisor: cartão no Hoje, «Metas por definir», define as metas, escreve o ponto de situação; activista vê sem botões; cliente não vê.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8916"').replace("localhost:8858", "localhost:8916"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-09T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "supervisor"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500)
    pg.evaluate("window.sincronizar = async () => {}; carregarPI(true).then(() => mudar('hoje'))"); pg.wait_for_timeout(2500)
    passo("1 cartão no Hoje com o activista e metas por definir", pg.locator("#hoje-pi").count() == 1 and pg.locator("#hoje-pi .pi-it").count() == 1 and "⏳" in pg.text_content("#hoje-pi"))
    pg.screenshot(path=f"/home/claude/rega-test/v341_hoje_{LG}.png", full_page=True)
    pg.locator("#hoje-pi .pi-it").first.click(); pg.wait_for_timeout(1500)
    passo("2 ecrã com «Definir as metas», tabela por semana e pontos de situação", pg.locator("#pi-ed").count() == 1 and pg.locator("#pi-sem tbody tr").count() >= 1 and pg.locator("#pi-pt").count() == 1)
    pg.click("#pi-ed"); pg.wait_for_timeout(500)
    pg.fill("#pm-fim", "06:00"); pg.click("#pm-ok"); pg.wait_for_timeout(400)
    passo("3 fim antes do início não grava", pg.text_content("#pm-msg").strip() != "")
    pg.fill("#pm-fim", "14:30"); pg.fill("#pm-ap", "80"); pg.click("#pm-ok"); pg.wait_for_timeout(1500)
    passo("4 metas gravadas e mostradas", pg.locator("#pi-metas ol li").count() >= 4 and "80%" in pg.text_content("#pi-metas"))
    pg.screenshot(path=f"/home/claude/rega-test/v341_metas_{LG}.png", full_page=True)
    pg.click("#pi-pt"); pg.wait_for_timeout(500)
    pg.fill("#pp-txt", "A semana correu bem na presença; faltam registos preliminares."); pg.click("#pp-ok"); pg.wait_for_timeout(400)
    passo("5 ponto de situação sem avaliar as metas não grava", pg.text_content("#pp-msg").strip() != "")
    for k in ["presenca", "prelim", "qualidade", "grupos"]: pg.click(f"#pp-{k} .chip[data-v='parte']")
    pg.click("#pp-ok"); pg.wait_for_timeout(1500)
    passo("6 ponto de situação gravado", pg.locator("#pi-pts").count() == 1 and "faltam registos" in pg.text_content("#pi-pts"))
    pg.screenshot(path=f"/home/claude/rega-test/v341_ponto_{LG}.png", full_page=True)
    pg.evaluate("fecharFolha()")
    # activista: vê as suas metas, sem botões
    demo(pg, "activista"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}; carregarPI(true).then(() => mudar('hoje'))"); pg.wait_for_timeout(2000)
    ok7 = pg.locator("#hoje-pi").count() == 1
    pg.locator("#hoje-pi .pi-it").first.click(); pg.wait_for_timeout(1500)
    passo("7 activista vê as metas sem botões de mudar", ok7 and pg.locator("#pi-metas ol li").count() >= 4 and pg.locator("#pi-ed").count() == 0 and pg.locator("#pi-pt").count() == 0)
    pg.evaluate("fecharFolha()")
    demo(pg, "cliente"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("carregarPI(true).then(() => mudar('hoje'))"); pg.wait_for_timeout(1500)
    passo("8 cliente não vê o acompanhamento", pg.locator("#hoje-pi").count() == 0)
    passo("9 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("10 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
