# v350 (07/12/2026, Valdo): ligações aos produtores (Janisse Passar, call center). Simulação. LING=en / sw.
# Técnico regista um condicional → Ligações: lista da limpeza com esse produtor; guião; «Sim, todo» → o técnico vê-o no «O meu dia».
# Lista do interesse: «Sim» → entra nos campos candidatos 2027; «Não atendeu» → ligar outra vez no dia seguinte.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8916"').replace("localhost:8858", "localhost:8916"))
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
    # técnico: um condicional
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500)
    pg.evaluate(POS); pg.evaluate("carregarCands(true)"); pg.wait_for_timeout(800)
    alvo = pg.evaluate("candsTodos()[0].id")
    pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{alvo}', estado: 'condicional', pos: window.__POS, med: window.__MED }}); ecraRegCand('{alvo}', 'condicional', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    pg.evaluate(FOTO); pg.wait_for_timeout(200)
    for k, v in (("agua", "sim"), ("limpo", "parte"), ("queimada", "nao"), ("corte", "nao")): pg.click(f"#rc-k-{k} .chip[data-v='{v}']")
    pg.fill("#rc-cnd", "Limpar a parte norte"); pg.fill("#rc-tel", "841234567"); pg.click("#rc-ok"); pg.wait_for_timeout(800)
    pg.evaluate("enviarCand()"); pg.wait_for_timeout(1000)
    passo("1 condicional registado pelo técnico", len(pg.evaluate("LS.get('filaCand', [])")) == 0)
    # Ligações
    demo(pg, "ligacoes"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}")
    vis = pg.evaluate("[...document.querySelectorAll('#nav button')].filter((b) => b.style.display !== 'none').map((b) => b.dataset.e)")
    passo("2 só o Hoje no menu", vis == ["hoje"], str(vis))
    pg.evaluate("carregarLig(true).then(() => mudar('hoje'))"); pg.wait_for_timeout(1500)
    passo("3 cartão das ligações, 1 para ligar na limpeza", pg.locator("#hoje-lig").count() == 1 and pg.locator("#lig-lista .item").count() == 1)
    pg.screenshot(path=f"/home/claude/rega-test/v350_lista_{LG}.png", full_page=True)
    pg.locator("#lig-lista .item").first.click(); pg.wait_for_timeout(500)
    passo("4 guião com a abertura", pg.locator("#folha .guiao").count() >= 1)
    pg.click("#lg-ok"); pg.wait_for_timeout(300)
    passo("5 sem «quem atendeu» não grava", len(pg.evaluate("LS.get('filaLig', [])")) == 0 and pg.text_content("#lg-msg").strip() != "")
    pg.click("#lg-cont .chip[data-v='produtor']"); pg.wait_for_timeout(200)
    pg.click("#lg-limpou .chip[data-v='sim']"); pg.wait_for_timeout(200)
    pg.click("#lg-ok"); pg.wait_for_timeout(300)
    ok = len(pg.evaluate("LS.get('filaLig', [])")) == 0
    pg.click("#lg-qq .chip"); pg.wait_for_timeout(200); pg.click("#lg-int .chip[data-v='sim']"); pg.wait_for_timeout(200)
    pg.screenshot(path=f"/home/claude/rega-test/v350_guiao_{LG}.png", full_page=True)
    pg.click("#lg-ok"); pg.wait_for_timeout(600)
    f = pg.evaluate("LS.get('filaLig', [])")
    passo("6 limpeza gravada (pede o dia do técnico)", ok and len(f) == 1 and f[0]["respostas"] == {"limpou": "sim", "interesse": "sim", "dia_tecnico": "qualquer"}, str(f)[:200])
    pg.evaluate("enviarLig()"); pg.wait_for_timeout(1000)
    # interesse
    pg.evaluate("S.ligAba = 'interesse'; mudar('hoje')"); pg.wait_for_timeout(800)
    passo("7 lista do interesse com 4", pg.locator("#lig-lista .item").count() == 4)
    pg.locator("#lig-lista .item").first.click(); pg.wait_for_timeout(400)
    pg.click("#lg-cont .chip[data-v='produtor']"); pg.click("#lg-quer .chip[data-v='sim']"); pg.wait_for_timeout(200)
    pg.click("#lg-ter .chip[data-v='por_limpar']"); pg.click("#lg-agua .chip[data-v='campo']"); pg.fill("#lg-area", "1"); pg.click("#lg-cuida .chip[data-v='sim']"); pg.fill("#lg-vis", "2026-12-10")   # v352: área, água no campo, cuida da rega
    pg.click("#lg-ok"); pg.wait_for_timeout(600)
    pg.locator("#lig-lista .item").nth(0).click(); pg.wait_for_timeout(400)
    pg.click("#lg-cont .chip[data-v='nao_atendeu']"); pg.wait_for_timeout(200)
    passo("8 «Não atendeu» propõe o dia seguinte", pg.input_value("#lg-prox") == "2026-12-08")
    pg.click("#lg-ok"); pg.wait_for_timeout(600)
    pg.evaluate("enviarLig()"); pg.wait_for_timeout(1200); pg.evaluate("mudar('hoje')"); pg.wait_for_timeout(800)
    passo("9 dois saíram de «para ligar hoje»", "(2)" in pg.text_content("#lig-lista h3"), pg.text_content("#lig-lista h3"))
    cand = pg.evaluate("JSON.parse(sessionStorage.getItem('rega.demo.db')).cand.filter((c) => c.origem === 'ligacao').map((c) => c.id)")
    passo("10 interessado entra nos campos candidatos", cand == ["PrX100001"], str(cand))
    # técnico vê
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}")
    pg.evaluate("Promise.all([carregarLigLimpos(), carregarCands(true)]).then(() => mudar('hoje'))"); pg.wait_for_timeout(1500)
    passo("11 «O meu dia» com quem diz que já limpou", pg.locator("#meu-dia details[data-k=lg]").count() == 1 or pg.evaluate("ligLimpos().length") == 1, str(pg.evaluate("ligLimpos().length")))
    passo("12 cartão da validação com as ligações", "📞" in (pg.text_content("#hoje-cand") or ""))
    pg.evaluate("fichaCandidato('PrX100001')"); pg.wait_for_timeout(1000)
    passo("13 ficha do interessado com a ligação", "📞" in pg.text_content("#folha") and pg.locator("#cd-lig .cartao").count() == 1)
    pg.screenshot(path=f"/home/claude/rega-test/v350_ficha_{LG}.png", full_page=True)
    passo("14 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("15 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
srv.terminate()
print("RESULTADO", sum(res.values()), "/", len(res))
