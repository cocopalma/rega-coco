# v336 (05/12/2026, Valdo): campos de 2027 que sobrepõem campos de campanhas anteriores: cor e nome à parte na vista «Plantio».
# Técnico na simulação: PR900501-1 (2027) passa a sobrepor PR900101-1; lista, filtro rápido, legenda, cor do mapa e aviso na ficha. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8911"').replace("localhost:8858", "localhost:8911"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
T = {"pt": ("Sobrepõe campo de campanha anterior", "Sobrepõe campo antigo", "sobrepõe campos de campanhas anteriores"),
     "en": ("Overlaps a field from an earlier campaign", "Overlaps an old field", "overlaps fields from earlier campaigns"),
     "sw": ("Inaingiliana na shamba la kampeni iliyopita", "Inaingiliana na shamba la zamani", "linaingiliana na mashamba ya kampeni zilizopita")}[LG]
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-05T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500)
    pg.evaluate("S.areas.find((a) => a.id === 'PR900501-1').sobrepoe = [{ id: 'PR900101-1', campanha: 2025, pct: 60 }, { id: 'PR900102-1', campanha: 2026, ponto: true }]; S._cpC = null")
    pg.evaluate("mudar('lista'); setVerAct('plt')"); pg.wait_for_timeout(1200)
    s = pg.evaluate("situacaoPlt(S.areas.find((a) => a.id === 'PR900501-1'))")
    passo("1 situação pltsob", s["cod"] == "pltsob", str(s))
    passo("1b o outro campo de 2027 continua «por começar»", pg.evaluate("situacaoPlt(S.areas.find((a) => a.id === 'PR900502-1')).cod") == "pltpor")
    lt = pg.text_content("#lista")
    passo("2 lista com o nome", T[0] in lt, lt[:300])
    rp = pg.text_content("#f-rap")
    passo("3 filtro rápido «Sobrepõe campo antigo»", T[1] in rp, rp)
    pg.evaluate("filtroRapido('pltsob')"); pg.wait_for_timeout(500)
    n = pg.evaluate("document.querySelectorAll('#lista .item').length")
    passo("3b o filtro mostra só esse campo", n == 1, f"n={n}")
    passo("4 cor própria no mapa", pg.evaluate("COR.pltsob") == "#8e24aa")
    pg.evaluate("filtroRapido(''); mudar('mapa')"); pg.wait_for_timeout(1500)
    lg = pg.evaluate("[...document.querySelectorAll('#legenda .leg-pl')].filter((d) => getComputedStyle(d).display !== 'none').map((d) => d.textContent.trim())")
    passo("5 legenda com a linha nova e o número", any(T[0] in x and "1" in x for x in lg), str(lg))
    pg.evaluate("abrirFicha('PR900501-1')"); pg.wait_for_timeout(1000)
    ft = pg.text_content(".folha")
    passo("6 ficha: aviso com os dois campos", pg.locator("#f-sob").count() == 1 and T[2] in ft and "PR900101-1" in ft and "60 %" in ft and "PR900102-1" in ft, ft[:400])
    passo("6b ficha: etiqueta", T[1] in ft)
    pg.screenshot(path=f"/home/claude/rega-test/v336_ficha_{LG}.png", full_page=False)
    pg.evaluate("abrirFicha('PR900502-1')"); pg.wait_for_timeout(800)
    passo("7 campo sem sobreposição: sem aviso", pg.locator("#f-sob").count() == 0)
    # v336b: fora da vista Plantio, os campos de 2027 têm cor e nome próprios; etiquetas com hectares; letra da área de expansão
    pg.evaluate("fecharFolha(); mudar('mapa'); setVerAct('campos')"); pg.wait_for_timeout(1200)
    passo("10 vista Campos: situação plt27", pg.evaluate("situacao(S.areas.find((a) => a.id === 'PR900502-1')).cod") == "plt27")
    lg2 = pg.evaluate("[...document.querySelectorAll('#legenda .leg-27')].filter((d) => getComputedStyle(d).display !== 'none').map((d) => d.textContent.trim())")
    passo("11 legenda «Campo de plantio 2027» com 2", len(lg2) == 1 and lg2[0].split()[-2] == "2", str(lg2))
    pg.evaluate("setVerAct('man')"); pg.wait_for_timeout(800)
    passo("12 vista Manutenção: também plt27", pg.evaluate("situacao(S.areas.find((a) => a.id === 'PR900501-1')).cod") == "plt27")
    pg.evaluate("setVerAct('campos'); S.etiq.add('PR900501-1'); S.etiq.add('PR900101-1'); desenharRotulos()"); pg.wait_for_timeout(600)
    r27 = pg.evaluate("(() => { const e = [...document.querySelectorAll('.rot-campo')].find((x) => x.dataset.id === 'PR900501-1'); return e ? [e.className, e.textContent] : null; })()")
    r1 = pg.evaluate("(() => { const e = [...document.querySelectorAll('.rot-campo')].find((x) => x.dataset.id === 'PR900101-1'); return e ? e.textContent : null; })()")
    passo("13 etiqueta do campo de 2027: cor própria, «Plantio 2027» e hectares", r27 and "rot-27" in r27[0] and "2027" in r27[1] and " ha" in r27[1], str(r27))
    passo("14 etiqueta de outro campo com hectares", r1 and " ha" in r1, str(r1))
    fs = pg.evaluate("(() => { const d = document.createElement('div'); d.className = 'ic-exp'; document.body.appendChild(d); const v = getComputedStyle(d).fontSize; d.remove(); const e = document.createElement('div'); e.className = 'leaflet-tooltip rot-campo'; document.body.appendChild(e); const w = getComputedStyle(e).fontSize; e.remove(); return [v, w]; })()")
    passo("15 letra da área de expansão maior que a dos produtores", float(fs[0][:-2]) > float(fs[1][:-2]), str(fs))
    pg.screenshot(path=f"/home/claude/rega-test/v336_mapa_{LG}.png", full_page=False)
    passo("8 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("9 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
