# v319 (03/12/2026, Valdo: «a percentagem de cada uma das cores. Em função do total»): legenda do mapa com nº e % de cada cor
# e o total de campos (com os sem coordenada). Simulação. LING=en / sw.
import os, sys, re
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8895"').replace("localhost:8858", "localhost:8895"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
LIN = "[...document.querySelectorAll('#leg-rega [data-c]')].filter(e => e.offsetParent !== null).map(e => [e.dataset.c, e.textContent])"
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-03T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); mudar('mapa')"); pg.wait_for_timeout(1500)
    tot = pg.evaluate("visiveis().length"); sc = pg.evaluate("visiveis().filter(a => a.latitude == null && !(Array.isArray(a.poligono_proposto) && a.poligono_proposto.length >= 3)).length")
    for v in ["man", "campos", "morb"]:
        pg.evaluate(f"setVerAct('{v}'); verLegenda(true)"); pg.wait_for_timeout(700)
        l = pg.evaluate(LIN)
        nums = [int(re.match(r"(\d+)", t).group(1)) for _, t in l if re.match(r"\d+", t)]
        pcts = [int(re.search(r"\((\d+)%\)", t).group(1)) for _, t in l if re.search(r"\(\d+%\)", t)]
        exp = {"man": {"crpor", "crcurso", "crfeito"}, "campos": {"campo", "sem"}, "morb": {"mbfeito", "mbsem"}}[v] | {"plt27"}   # v336: campos de plantio 2027 com cor própria
        passo(f"1 {v}: uma contagem por cor e somam o total ({tot})", {c for c, _ in l} == exp and sum(nums) == tot and 97 <= sum(pcts) <= 103, str(l))
        t = pg.inner_text("#leg-tot")
        passo(f"2 {v}: linha do total", str(tot) in t and (sc == 0 or str(sc) in t), t)
    pg.screenshot(path=f"/home/claude/rega-test/v319_legenda_{LG}.png")
    passo("3 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("4 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
