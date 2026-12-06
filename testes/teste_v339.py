# v339 (06/12/2026, Valdo: «…se o técnico… percebesse que abriu a área de expansão errada» → «sim»): fora da área, a app diz em que outra
# área de expansão está, com «Mudar para…»; fora de todas, só grava com «Estou fora da área, gravar mesmo assim». Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8914"').replace("localhost:8858", "localhost:8914"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
FORA = {"pt": "gravar mesmo assim", "en": "save anyway", "sw": "hifadhi hata hivyo"}[LG]
INJ = """(() => { const c = centroCampo(S.areas[0]); const la = c[0], lo = c[1];
  const sq = (x, y, d) => [[x-d, y-d],[x+d, y-d],[x+d, y+d],[x-d, y+d]];
  S.expansao = [{ id: 'exp-a', nome: 'Área de expansão · Alfa', comunidade: 'Exemplo', poligono: sq(lo, la, 0.003), area_m2: 400000, estado: 'avaliacao', campos: [] },
                { id: 'exp-b', nome: 'Área de expansão · Beta', comunidade: 'Exemplo', poligono: sq(lo + 0.2, la, 0.003), area_m2: 400000, estado: 'avaliacao', campos: [] }];
  window.__P_A = { lat: la, lon: lo, prec: 4, t: Date.now() }; window.__P_FORA = { lat: la + 0.1, lon: lo, prec: 4, t: Date.now() };
  LS.del('filaEvid'); LS.del('filaExp'); window.sincronizar = async () => {}; })()"""
FOTO = "(async () => { const c = document.createElement('canvas'); c.width = c.height = 20; const b = await new Promise((r) => c.toBlob(r, 'image/jpeg')); S.evFotos = [b]; S.evMeta = [null]; })()"
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-06T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500)
    pg.evaluate(INJ)
    # trabalho registado na área errada
    pg.evaluate("ecraEvidExp('exp-b', { perfil: S.perfil.id, eid: 'exp-b', pos: window.__P_A })"); pg.wait_for_timeout(700)
    passo("1 diz em que área está, com «Mudar para»", pg.locator("#pos-outra").count() == 1 and "Alfa" in pg.text_content("#pos-outra") and pg.locator("#pos-mudar").count() == 1)
    pg.screenshot(path=f"/home/claude/rega-test/v339_outra_{LG}.png")
    pg.click("#ev-tipo .chip[data-v='visita']"); pg.evaluate(FOTO); pg.wait_for_timeout(300)
    pg.click("#ev-ok"); pg.wait_for_timeout(400)
    passo("2 não grava sem «gravar mesmo assim»", FORA in pg.text_content("#ev-msg") and len(pg.evaluate("LS.get('filaEvid', [])")) == 0)
    pg.click("#pos-mudar"); pg.wait_for_timeout(700)
    passo("3 «Mudar para» abre a área certa, dentro, com o trabalho escolhido", pg.locator("#pos-outra").count() == 0 and "Alfa" in pg.text_content("#folha") and pg.evaluate("vEsc('ev-tipo')") == "visita")
    pg.evaluate(FOTO); pg.click("#ev-ok"); pg.wait_for_timeout(600)
    f = pg.evaluate("LS.get('filaEvid', [])")
    passo("4 gravado na área certa", len(f) == 1 and f[0]["area_id"] == "exp-a" and f[0]["dist_m"] == 0, str(f[:1])[:120])
    # fora de todas as áreas
    pg.evaluate("ecraEvidExp('exp-b', { perfil: S.perfil.id, eid: 'exp-b', pos: window.__P_FORA })"); pg.wait_for_timeout(700)
    passo("5 fora de todas: aviso com a caixa, sem «Mudar para»", pg.locator("#pos-fora-msg").count() == 1 and pg.locator("#pos-mudar").count() == 0)
    pg.click("#ev-tipo .chip[data-v='visita']"); pg.evaluate(FOTO); pg.click("#ev-ok"); pg.wait_for_timeout(400)
    ok1 = len(pg.evaluate("LS.get('filaEvid', [])")) == 1
    pg.check("#pos-fora"); pg.click("#ev-ok"); pg.wait_for_timeout(600)
    f = pg.evaluate("LS.get('filaEvid', [])")
    passo("6 só grava com a caixa marcada", ok1 and len(f) == 2 and f[1]["area_id"] == "exp-b" and f[1]["dist_m"] > 0)
    # avaliação na área errada
    pg.evaluate("rascGuardar('rascExp', { perfil: S.perfil.id, eid: 'exp-b', pos: window.__P_A, limpeza: 'limpa', agua: 'furo', notas: 'teste v339' }); ecraRegExp('exp-b', rascLer('rascExp'))"); pg.wait_for_timeout(800)
    passo("7 avaliação: diz em que área está", pg.locator("#pos-outra").count() == 1 and "Alfa" in pg.text_content("#pos-outra"))
    pg.click("#rx2-ok"); pg.wait_for_timeout(500)
    passo("8 avaliação: não grava sem confirmar", FORA in pg.text_content("#rx2-msg") and len(pg.evaluate("LS.get('filaExp', [])")) == 0)
    pg.click("#pos-mudar"); pg.wait_for_timeout(800)
    passo("9 avaliação: muda de área e guarda o que estava escrito", "Alfa" in pg.text_content("#folha") and pg.input_value("#rx2-notas") == "teste v339" and pg.evaluate("vEsc('rx2-limp')") == "limpa")
    pg.click("#rx2-ok"); pg.wait_for_timeout(800)
    f = pg.evaluate("LS.get('filaExp', [])")
    passo("10 avaliação gravada na área certa", len(f) == 1 and f[0]["area_id"] == "exp-a", str(f[:1])[:120])
    passo("11 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("12 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
