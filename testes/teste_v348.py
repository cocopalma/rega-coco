# v348 (07/12/2026, Valdo): condicional e não validado medem a área, dizem o motivo e respondem aos quatro critérios
# (fonte de água, campo limpo, queimada, corte de árvores com DAP > 12 cm). Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8916"').replace("localhost:8858", "localhost:8916"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
POS = "(() => { const c = centroCampo(S.areas[0]); window.__POS = { lat: c[0], lon: c[1], prec: 4, t: Date.now() }; const d = 0.0004;"\
      " window.__MED = { pts: [[c[1]-d, c[0]-d],[c[1]+d, c[0]-d],[c[1]+d, c[0]+d],[c[1]-d, c[0]+d]], m2: 7800, prec: 3 }; window.sincronizar = async () => {}; })()"
FOTO = "(async () => { const c = document.createElement('canvas'); c.width = c.height = 20; const b = await new Promise((r) => c.toBlob(r, 'image/jpeg')); S.candFotos = [b]; S.candMeta = [null]; })()"
fila = lambda pg: pg.evaluate("LS.get('filaCand', [])")
def crit(pg, a, l, q, c):
    for k, v in (("agua", a), ("limpo", l), ("queimada", q), ("corte", c)): pg.click(f"#rc-k-{k} .chip[data-v='{v}']"); pg.wait_for_timeout(80)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-07T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500)
    pg.evaluate(POS); pg.evaluate("carregarCands(true)"); pg.wait_for_timeout(1500)
    alvo = pg.evaluate("candsTodos()[0].id")
    # condicional
    pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{alvo}', estado: 'condicional', pos: window.__POS }}); ecraRegCand('{alvo}', 'condicional', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    passo("1 condicional mostra os 4 critérios e o polígono obrigatório", pg.is_visible("#rc-crit") and pg.locator("#rc-crit .chips, #rc-crit [id^='rc-k-']").count() >= 4)
    pg.evaluate(FOTO); pg.fill("#rc-cnd", "Limpar a parte norte até ao fim do mês"); pg.fill("#rc-tel", "841234567"); pg.click("#rc-ok"); pg.wait_for_timeout(400)
    passo("2 sem critérios não grava", len(fila(pg)) == 0 and pg.text_content("#rc-msg").strip() != "", pg.text_content("#rc-msg")[:80])
    crit(pg, "sim", "parte", "nao", "nao"); pg.click("#rc-ok"); pg.wait_for_timeout(400)
    passo("3 sem polígono não grava", len(fila(pg)) == 0, pg.text_content("#rc-msg")[:80])
    pg.evaluate(f"rascGuardar('rascCand', {{ med: window.__MED }}); ecraRegCand('{alvo}', 'condicional', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    passo("4 o que foi escolhido volta depois de medir", pg.locator("#rc-k-limpo .chip.on[data-v='parte']").count() == 1 and pg.input_value("#rc-cnd").startswith("Limpar"))
    pg.evaluate(FOTO); pg.wait_for_timeout(200); pg.click("#rc-ok"); pg.wait_for_timeout(800)
    f = fila(pg)
    passo("5 condicional gravado com polígono e critérios", len(f) == 1 and f[0]["poligono"] and f[0]["criterios"] == {"agua": "sim", "limpo": "parte", "queimada": "nao", "corte": "nao"}, str(f[:1])[:200])
    # não validado: contradição
    alvo2 = pg.evaluate("candsTodos()[1].id")
    pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{alvo2}', estado: 'nao_validado', pos: window.__POS, med: window.__MED }}); ecraRegCand('{alvo2}', 'nao_validado', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    pg.evaluate(FOTO); pg.click("#rc-mot .chip[data-v='queimada']"); crit(pg, "sim", "sim", "nao", "nao"); pg.click("#rc-ok"); pg.wait_for_timeout(400)
    passo("6 motivo «queimada» com «não houve queimada» não grava", len(fila(pg)) == 1 and pg.text_content("#rc-msg").strip() != "", pg.text_content("#rc-msg")[:90])
    pg.click("#rc-k-queimada .chip[data-v='sim']"); pg.click("#rc-ok"); pg.wait_for_timeout(800)
    f = fila(pg)
    passo("7 não validado gravado com os critérios", len(f) == 2 and f[1]["criterios"]["queimada"] == "sim" and f[1]["motivo"] == "queimada")
    # validado: sem critérios
    alvo3 = pg.evaluate("candsTodos()[2].id")
    pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{alvo3}', estado: 'validado', pos: window.__POS }}); ecraRegCand('{alvo3}', 'validado', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    vis = pg.is_visible("#rc-crit"); crit(pg, "sim", "sim", "nao", "nao"); pg.click("#rc-ok"); pg.wait_for_timeout(800); f = fila(pg)
    passo("8 validado sem polígono, com critérios (v353)", vis and len(f) == 3 and f[2].get("criterios", {}).get("agua") == "sim")
    pg.evaluate("enviarCand()"); pg.wait_for_timeout(1200); pg.evaluate(f"fichaCandidato('{alvo2}')"); pg.wait_for_timeout(1500)
    h = pg.text_content("#cd-hist")
    passo("9 histórico mostra os critérios", ("DAP" in h or "DBH" in h or "sm 12" in h), h[:200])
    pg.screenshot(path=f"/home/claude/rega-test/v348_hist_{LG}.png", full_page=True)
    # activista: proposta condicional pede critérios
    demo(pg, "activista"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate(POS); pg.evaluate("carregarCands(true)"); pg.wait_for_timeout(800)
    alvo4 = pg.evaluate("candsTodos().find((c) => !c.estado).id")
    pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{alvo4}', pos: window.__POS, med: window.__MED }}); ecraRegCand('{alvo4}', '', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    pg.evaluate(FOTO); vis0 = pg.is_visible("#rc-crit")
    pg.click("#rc-est .chip[data-v='condicional']"); pg.wait_for_timeout(200); vis1 = pg.is_visible("#rc-crit")
    pg.fill("#rc-cnd", "Limpar até Janeiro"); pg.fill("#rc-tel", "841234567"); pg.click("#rc-ok"); pg.wait_for_timeout(400); ok = len(fila(pg)) == 0
    pg.screenshot(path=f"/home/claude/rega-test/v348_activista_{LG}.png", full_page=True)
    crit(pg, "nao", "nao", "nao", "nao"); pg.click("#rc-ok"); pg.wait_for_timeout(800); f = fila(pg)
    passo("10 activista: critérios só aparecem ao propor condicional e são obrigatórios", not vis0 and vis1 and ok and len(f) == 1 and f[0]["criterios"]["agua"] == "nao")
    passo("11 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("12 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
