# v366 (10/12/2026, Valdo): telefone do produtor obrigatório em todo o condicional; condicional sem telefone vai ao técnico
# que o visitou («O meu dia»); a lista da limpeza da Janisse só com os condicionais. Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8919"').replace("localhost:8858", "localhost:8919"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
POS = "(() => { const c = centroCampo(S.areas[0]); window.__POS = { lat: c[0], lon: c[1], prec: 4, t: Date.now() }; window.sincronizar = async () => {}; })()"
FOTO = "(async () => { const c = document.createElement('canvas'); c.width = c.height = 20; const b = await new Promise((r) => c.toBlob(r, 'image/jpeg')); S.candFotos = [b]; S.candMeta = [null]; })()"
MED = "(() => { const c = centroCampo(S.areas[0]); const d = 0.0003; const pts = [[c[1]-d,c[0]-d],[c[1]+d,c[0]-d],[c[1]+d,c[0]+d],[c[1]-d,c[0]+d]]; const r = rascLer('rascCand') || {}; r.med = { pts, m2: 4000, prec: 3 }; rascGuardar('rascCand', r); })()"
fila = lambda pg: pg.evaluate("LS.get('filaCand', [])")
def crit(pg, a, l, q, c):
    for k, v in (("agua", a), ("limpo", l), ("queimada", q), ("corte", c)): pg.click(f"#rc-k-{k} .chip[data-v='{v}']"); pg.wait_for_timeout(80)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-10T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500)
    pg.evaluate(POS); pg.evaluate("carregarCands(true)"); pg.wait_for_timeout(1500)
    alvo = pg.evaluate("candsTodos()[0].id")
    pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{alvo}', estado: 'condicional', pos: window.__POS }})"); pg.evaluate(MED)
    pg.evaluate(f"ecraRegCand('{alvo}', 'condicional', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    passo("1 condicional mostra o telefone (com o campo medido)", pg.is_visible("#rc-tel"))
    pg.evaluate(FOTO); pg.fill("#rc-cnd", "Limpar até Janeiro"); crit(pg, "sim", "parte", "nao", "nao")
    pg.click("#rc-ok"); pg.wait_for_timeout(500)
    passo("2 sem telefone não grava", len(fila(pg)) == 0, pg.text_content("#rc-msg")[:100])
    pg.fill("#rc-tel", "84 123 4567"); pg.click("#rc-ok"); pg.wait_for_timeout(900); f = fila(pg)
    passo("3 grava com o telefone e tel_obrig", len(f) == 1 and f[0].get("telefone_produtor") == "841234567" and f[0].get("tel_obrig") is True and f[0].get("poligono"), str(f[:1])[:200])
    # não validado com o campo medido: não pede telefone
    a2 = pg.evaluate("candsTodos()[1].id")
    pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{a2}', estado: 'nao_validado', pos: window.__POS }})"); pg.evaluate(MED)
    pg.evaluate(f"ecraRegCand('{a2}', 'nao_validado', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    passo("4 não validado medido sem telefone", not pg.is_visible("#rc-tel"))
    pg.evaluate("fecharFolha()")
    # condicional sem telefone no «O meu dia»
    pg.evaluate("(() => { const d = LS.get('ligCampo', null) || { visitas: [], telefones: [] }; d.sem_telefone = [{ lista: 'limpeza', alvo: 'Pr9812187', nome: 'Produtor Exemplo', comunidade: 'Namanengo', pr: 'Pr9812187', visita_em: '2026-12-07T12:20:00Z', visita_por: 'Técnico Exemplo', motivo: 'sem_telefone' }]; LS.set('ligCampo', d); window.carregarLigCampo = async () => {}; window.__TAR_ABERTAS = true; mudar('hoje'); })()"); pg.wait_for_timeout(1500)
    ok = pg.locator("#meu-dia details[data-k='ls']").count() > 0
    passo("5 linha «Condicionais sem o telefone do produtor»", ok, pg.text_content("#meu-dia")[:120] if pg.locator("#meu-dia").count() else "sem meu-dia")
    if ok:
        pg.screenshot(path=f"/home/claude/rega-test/v366_meudia_{LG}.png", full_page=True)
        pg.locator("#meu-dia details[data-k='ls'] .chip").first.click(); pg.wait_for_timeout(500)
        t = pg.text_content(".folha") if pg.locator(".folha").count() else pg.content()[:0]
        passo("6 ecrã explica o telefone em falta", "Janisse" in t, t[:160])
        pg.click("#lv-res .chip[data-v='telefone_novo']"); pg.fill("#lv-tel", "841234567"); pg.click("#lv-ok"); pg.wait_for_timeout(600)
        F = pg.evaluate("LS.get('filaLigC', [])")
        passo("7 número na fila e a linha sai", any(x.get("resultado") == "telefone_novo" and x.get("alvo") == "Pr9812187" for x in F) and pg.evaluate("ligCampo().semTel.length") == 0)
    b.close()
print("RESUMO", sum(res.values()), "/", len(res))
