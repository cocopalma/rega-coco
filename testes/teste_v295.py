# v295 (30/11/2026, Valdo): na vista «Áreas de expansão» aparecem só os campos que caem dentro das áreas (mapa e lista). Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8897"').replace("localhost:8858", "localhost:8897"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
CAMPOS = "(() => { let n = 0; mapa.eachLayer((l) => { if ((l instanceof L.CircleMarker || l instanceof L.Polygon) && l.options.interactive !== false && !(l.options.radius === 6 && l.options.color === '#fff')) n++; }); return n; })()"
VIS = "[...document.querySelectorAll('#legenda > div > div, #legenda .leg-ex, #legenda .leg-pluv')].filter(e => e.offsetParent !== null).map(e => e.className || e.id).join(' ')"
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-11-30T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); mudar('mapa')"); pg.wait_for_timeout(1500)
    ids = pg.evaluate("S.areas.filter(a => a.latitude != null).slice(0, 2).map(a => a.id)")
    tot = pg.evaluate("S.areas.length")
    pg.evaluate(f"""S.expansao = [{{ id: 'x1', nome: 'Área teste', poligono: [[40.46,-10.73],[40.47,-10.73],[40.47,-10.74]], area_m2: 100000, campos: [{{ id: '{ids[0]}', activa: true }}, {{ id: '{ids[1]}', activa: true }}] }}]; S._expIdx = null; setVerAct('campos'); desenharMapa()"""); pg.wait_for_timeout(900)
    n_campos = pg.evaluate(CAMPOS)
    pg.evaluate("setVerAct('exp'); verLegenda(true)"); pg.wait_for_timeout(900)
    n_exp = pg.evaluate(CAMPOS)
    passo("1 mapa: só os campos dentro das áreas", n_exp >= 2 and n_exp < n_campos, f"campos={n_campos} exp={n_exp}")
    passo("2 etiqueta da área no mapa", pg.evaluate("document.querySelectorAll('.ic-exp').length") > 0)
    v = pg.evaluate(VIS)
    passo("3 legenda: «Dentro de uma área de expansão», sem pluviómetro", "leg-ex" in v and "leg-pluv" not in v, v)
    pg.screenshot(path=f"/home/claude/rega-test/v295_mapa_{LG}.png")
    pg.evaluate("verLegenda(false); mudar('lista')"); pg.wait_for_timeout(900)
    n_lista = pg.evaluate("document.querySelectorAll('#lista .item').length")
    passo("4 lista: só os 2 campos dentro", n_lista == 2, f"{n_lista} de {tot}")
    pg.screenshot(path=f"/home/claude/rega-test/v295_lista_{LG}.png")
    pg.evaluate("setVerAct('campos')"); pg.wait_for_timeout(700)
    passo("5 vista Campos continua com todos", pg.evaluate("document.querySelectorAll('#lista .item').length") > 2)
    b.close()
print("TUDO OK" if all(res.values()) else "FALHOU")
