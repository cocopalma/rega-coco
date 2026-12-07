# v340 (06/12/2026, Valdo): validação dos campos candidatos ao plantio de 2027. Simulação. LING=en / sw.
# Técnico: cartão no Hoje, lista, ficha, «Não validado» exige polígono + fotografia + motivo; condicional exige a condição.
# Activista: registo preliminar (polígono, fotografia e proposta); técnico aprova com motivo.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8915"').replace("localhost:8858", "localhost:8915"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
POS = "(() => { const c = centroCampo(S.areas[0]); window.__POS = { lat: c[0], lon: c[1], prec: 4, t: Date.now() }; const d = 0.0004;"\
      " window.__MED = { pts: [[c[1]-d, c[0]-d],[c[1]+d, c[0]-d],[c[1]+d, c[0]+d],[c[1]-d, c[0]+d]], m2: 7800, prec: 3 }; window.sincronizar = async () => {}; })()"
FOTO = "(async () => { const c = document.createElement('canvas'); c.width = c.height = 20; const b = await new Promise((r) => c.toBlob(r, 'image/jpeg')); S.candFotos = [b]; S.candMeta = [null]; })()"
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-07T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500)
    pg.evaluate(POS); pg.evaluate("carregarCands(true).then(() => mudar('hoje'))"); pg.wait_for_timeout(2500)
    passo("1 cartão no Hoje com 4 campos por visitar", pg.locator("#hoje-cand").count() == 1 and "4" in pg.text_content("#hoje-cand"))
    pg.screenshot(path=f"/home/claude/rega-test/v340_hoje_{LG}.png", full_page=True)
    pg.evaluate("ecraCandidatos()"); pg.wait_for_timeout(600)
    passo("2 lista com os 4, prioritários primeiro", pg.locator(".cand-it").count() == 4 and "⭐" in pg.locator(".cand-it").first.text_content())
    pg.locator(".cand-it").nth(2).click(); pg.wait_for_timeout(600)
    cid = pg.evaluate("document.querySelector('#folha h2').textContent")
    passo("3 ficha com os três botões", pg.locator("#folha .btn", has_text="✓").count() >= 1 and pg.locator("#folha .btn", has_text="✗").count() >= 1)
    pg.screenshot(path=f"/home/claude/rega-test/v340_ficha_{LG}.png", full_page=True)
    alvo = pg.evaluate("candsTodos().find((c) => document.querySelector('#folha h2').textContent.includes(c.nome)).id")
    pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{alvo}', estado: 'nao_validado', pos: window.__POS }}); ecraRegCand('{alvo}', 'nao_validado', rascLer('rascCand'))"); pg.wait_for_timeout(600)
    pg.click("#rc-ok"); pg.wait_for_timeout(400)
    passo("4 não validado sem motivo não grava", len(pg.evaluate("LS.get('filaCand', [])")) == 0 and pg.text_content("#rc-msg").strip() != "")
    pg.click("#rc-mot .chip[data-v='corte_arvores']"); pg.wait_for_timeout(200)
    passo("5 corte de árvores mostra a data de referência do engajamento", pg.is_visible("#rc-ref"))
    pg.click("#rc-ok"); pg.wait_for_timeout(400)
    passo("6 sem polígono não grava", len(pg.evaluate("LS.get('filaCand', [])")) == 0)
    pg.evaluate(f"rascGuardar('rascCand', {{ med: window.__MED }}); ecraRegCand('{alvo}', 'nao_validado', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    pg.click("#rc-ok"); pg.wait_for_timeout(400)
    passo("7 sem fotografia não grava", len(pg.evaluate("LS.get('filaCand', [])")) == 0)
    pg.evaluate(FOTO); pg.wait_for_timeout(200)
    for k, v in (("agua", "sim"), ("limpo", "sim"), ("queimada", "nao"), ("corte", "sim")): pg.click(f"#rc-k-{k} .chip[data-v='{v}']")   # v348
    pg.click("#rc-ok"); pg.wait_for_timeout(800)
    f = pg.evaluate("LS.get('filaCand', [])")
    passo("8 gravado com polígono, motivo e GPS dentro", len(f) == 1 and f[0]["estado"] == "nao_validado" and f[0]["motivo"] == "corte_arvores" and f[0]["dist_m"] == 0 and f[0]["poligono"], str(f[:1])[:160])
    # condicional
    alvo2 = pg.evaluate("candsTodos()[0].id")
    pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{alvo2}', estado: 'condicional', pos: window.__POS, med: window.__MED }}); ecraRegCand('{alvo2}', 'condicional', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    pg.evaluate(FOTO); pg.click("#rc-ok"); pg.wait_for_timeout(400)
    ok1 = len(pg.evaluate("LS.get('filaCand', [])")) == 1
    for k, v in (("agua", "sim"), ("limpo", "parte"), ("queimada", "nao"), ("corte", "nao")): pg.click(f"#rc-k-{k} .chip[data-v='{v}']")   # v348
    pg.fill("#rc-cnd", "Limpar a parte norte até ao fim do mês"); pg.click("#rc-ok"); pg.wait_for_timeout(800)
    f = pg.evaluate("LS.get('filaCand', [])")
    passo("9 condicional só com a condição escrita", ok1 and len(f) == 2 and f[1]["condicao"].startswith("Limpar"))
    pg.evaluate("enviarCand()"); pg.wait_for_timeout(1200)
    pg.evaluate("carregarCands(true)"); pg.wait_for_timeout(800)
    passo("10 enviados e com a situação nova", len(pg.evaluate("LS.get('filaCand', [])")) == 0 and pg.evaluate(f"estCand(candsTodos().find((c) => c.id === '{alvo}')).estado") == "nao_validado")
    # activista: registo preliminar
    demo(pg, "activista"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate(POS); pg.evaluate("carregarCands(true)"); pg.wait_for_timeout(800)
    alvo3 = pg.evaluate("candsTodos().find((c) => !c.estado).id")
    pg.evaluate(f"fichaCandidato('{alvo3}')"); pg.wait_for_timeout(500)
    passo("11 activista vê «Validação preliminar»", pg.locator("#folha .btn", has_text="📝").count() == 1)
    pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{alvo3}', pos: window.__POS, med: window.__MED }}); ecraRegCand('{alvo3}', '', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    pg.evaluate(FOTO); pg.click("#rc-ok"); pg.wait_for_timeout(400)
    ok2 = len(pg.evaluate("LS.get('filaCand', [])")) == 0
    pg.click("#rc-est .chip[data-v='validado']"); pg.wait_for_timeout(150)
    for k, v in (("agua", "sim"), ("limpo", "sim"), ("queimada", "nao"), ("corte", "nao")): pg.click(f"#rc-k-{k} .chip[data-v='{v}']")   # v353: critérios também no validado
    pg.click("#rc-ok"); pg.wait_for_timeout(800)
    f = pg.evaluate("LS.get('filaCand', [])")
    passo("12 preliminar só com a proposta escolhida", ok2 and len(f) == 1 and f[0]["tipo"] == "preliminar" and f[0]["estado"] == "validado")
    pg.evaluate("enviarCand()"); pg.wait_for_timeout(1000)
    # técnico aprova
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}; carregarCands(true)"); pg.wait_for_timeout(800)
    passo("13 técnico vê 1 preliminar por aprovar", pg.evaluate(f"porAprovarCand(candsTodos().find((c) => c.id === '{alvo3}'))") == 1)
    pg.evaluate(f"fichaCandidato('{alvo3}')"); pg.wait_for_timeout(1200)
    pg.locator("#cd-hist .btn", has_text="✓").first.click(); pg.wait_for_timeout(400)
    pg.click("#ac-ok"); pg.wait_for_timeout(300)
    ok3 = len(pg.evaluate("LS.get('filaCand', [])")) == 0
    pg.fill("#ac-mot", "Confirmei no campo"); pg.click("#ac-ok"); pg.wait_for_timeout(600)
    pg.evaluate("enviarCand()"); pg.wait_for_timeout(1000); pg.evaluate("carregarCands(true)"); pg.wait_for_timeout(800)
    passo("14 aprovação exige motivo e o campo fica validado", ok3 and pg.evaluate(f"estCand(candsTodos().find((c) => c.id === '{alvo3}')).estado") == "validado")
    pg.screenshot(path=f"/home/claude/rega-test/v340_aprovado_{LG}.png", full_page=True)
    passo("15 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("16 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
