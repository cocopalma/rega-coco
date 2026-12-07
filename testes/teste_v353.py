# v353 (07/12/2026, Valdo: «Sim»): o «Validado» também responde aos quatro critérios; critério mau pede confirmação. Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8919"').replace("localhost:8858", "localhost:8919"))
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
    pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{alvo}', estado: 'validado', pos: window.__POS }}); ecraRegCand('{alvo}', 'validado', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    passo("1 validado mostra os 4 critérios", pg.is_visible("#rc-crit"))
    pg.click("#rc-ok"); pg.wait_for_timeout(400)
    passo("2 sem critérios não grava", len(fila(pg)) == 0 and pg.text_content("#rc-msg").strip() != "", pg.text_content("#rc-msg")[:80])
    crit(pg, "nao", "sim", "nao", "nao")
    pg.evaluate("window.__conf = 0; window.__cm = []; window.confirm = (m) => { window.__conf++; window.__cm.push(m); return false; }"); pg.click("#rc-ok"); pg.wait_for_timeout(500)
    passo("3 critério mau: pergunta e «Cancelar» não grava", len(fila(pg)) == 0 and sum(1 for m in pg.evaluate("window.__cm") if m and "crit" in m.lower()) == 1, "")
    pg.set_input_files("#rc-f", "/home/claude/rega-test/foto_teste.jpg"); pg.wait_for_timeout(2500)   # v354: fotografia obrigatória
    pg.click("#rc-k-agua .chip[data-v='sim']"); pg.click("#rc-ok"); pg.wait_for_timeout(800); f = fila(pg)
    passo("4 validado gravado com os critérios", len(f) == 1 and f[0]["criterios"] == {"agua": "sim", "limpo": "sim", "queimada": "nao", "corte": "nao"}, str(f)[:200])
    alvo2 = pg.evaluate("candsTodos()[1].id")
    pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{alvo2}', estado: 'validado', pos: window.__POS }}); ecraRegCand('{alvo2}', 'validado', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    pg.set_input_files("#rc-f", "/home/claude/rega-test/foto_teste.jpg"); pg.wait_for_timeout(2500)
    crit(pg, "sim", "parte", "nao", "nao"); pg.evaluate("window.confirm = () => true"); pg.click("#rc-ok"); pg.wait_for_timeout(800); f = fila(pg)
    passo("5 critério mau confirmado: grava", len(f) == 2 and f[1]["criterios"]["limpo"] == "parte")
    pg.evaluate("enviarCand()"); pg.wait_for_timeout(1200); pg.evaluate(f"fichaCandidato('{alvo}')"); pg.wait_for_timeout(1500)
    h = pg.text_content("#cd-hist")
    passo("6 histórico mostra os critérios do validado", ("DAP" in h or "DBH" in h or "12" in h), h[:200])
    pg.screenshot(path=f"/home/claude/rega-test/v353_hist_{LG}.png", full_page=True)
    demo(pg, "activista"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate(POS); pg.evaluate("carregarCands(true)"); pg.wait_for_timeout(800)
    alvo4 = pg.evaluate("candsTodos().find((c) => !c.estado).id")
    pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{alvo4}', pos: window.__POS, med: window.__MED }}); ecraRegCand('{alvo4}', '', rascLer('rascCand'))"); pg.wait_for_timeout(500)
    v0 = pg.is_visible("#rc-crit"); pg.click("#rc-est .chip[data-v='validado']"); pg.wait_for_timeout(200)
    passo("7 activista: critérios aparecem ao propor validado", (not v0) and pg.is_visible("#rc-crit"))
    b.close()
print(res); print("TUDO OK" if all(res.values()) else "HÁ FALHAS")
