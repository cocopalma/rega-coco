# v289 (29/11/2026, Valdo: «a aba Campos vai ter todas as actividades»): «Ver por actividade» (Manutenção, Plantas mórbidas,
# Áreas de expansão) muda a situação, as cores, os filtros rápidos e a legenda; o activista só tem a manutenção. Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8891"').replace("localhost:8858", "localhost:8891"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
T = {"pt": ("Plantas mórbidas", "Com inventário", "Dentro de uma área de expansão"),
     "en": ("Weak plants", "With inventory", "Inside an expansion area"),
     "sw": ("Mimea dhaifu", "Yenye hesabu", "Ndani ya eneo la upanuzi")}[LG]
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-11-30T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico")
    ids = pg.evaluate("S.areas.slice(0, 3).map(a => a.id)")
    pg.evaluate(f"""S.nMorb = {{ '{ids[0]}': {{ n: 1, ultima: '2026-11-28', amostra: 30, morbidas: 6 }} }}; LS.set('nMorb', S.nMorb);
      S.expansao = [{{ id: 'x1', nome: 'Área de expansão teste', poligono: [[40.46,-10.73],[40.47,-10.73],[40.47,-10.74]], campos: [{{ id: '{ids[1]}', activa: true }}] }}]; LS.set('expansao', S.expansao);
      fecharFolha(); mudar('lista')""")
    pg.wait_for_timeout(2500)
    pg.evaluate(f"""S.expansao = [{{ id: 'x1', nome: 'Área de expansão teste', poligono: [[40.46,-10.73],[40.47,-10.73],[40.47,-10.74]], campos: [{{ id: '{ids[1]}', activa: true }}] }}]; desenharLista(); desenharMapa()""")
    pg.wait_for_timeout(600)
    bts = pg.evaluate("[...document.querySelectorAll('#ver-lista button')].map(b => b.dataset.v)")
    passo("1 quatro vistas no seletor da lista", bts == ["campos", "man", "morb", "exp"], str(bts))
    passo("2 seletor também no mapa", pg.evaluate("document.querySelectorAll('#ver-mapa button').length") == 4)
    passo("3 começa em «Campos»", pg.evaluate("verAct()") == "campos" and pg.evaluate("S.areas.some(a => situacao(a).cod === 'campo') && S.areas.some(a => situacao(a).cod === 'sem')"))
    pg.evaluate("setVerAct('man')"); pg.wait_for_timeout(400)
    passo("3b sem as áreas de expansão no mapa na vista Manutenção (v294: na vista Campos aparecem)", pg.evaluate("document.querySelectorAll('.ic-exp').length") == 0)
    passo("3c manutenção", pg.evaluate(f"situacao(S.areas.find(a=>a.id==='{ids[0]}')).cod").startswith("cr"))
    pg.evaluate("setVerAct('morb')"); pg.wait_for_timeout(700)
    s0 = pg.evaluate(f"situacao(S.areas.find(a=>a.id==='{ids[0]}'))"); s1 = pg.evaluate(f"situacao(S.areas.find(a=>a.id==='{ids[1]}')).cod")
    passo("4 mórbidas: com e sem inventário", s0["cod"] == "mbfeito" and "20" in s0["txt"] and s1 == "mbsem", f"{s0} {s1}")
    rap = pg.inner_text("#f-rap")
    passo("5 filtros rápidos das mórbidas", T[1] in rap and "Cava-roda" not in rap, rap.replace("\n", " "))
    pg.evaluate("filtroRapido('mbfeito')"); pg.wait_for_timeout(400)
    passo("6 filtro «Com inventário» só com esse campo", pg.evaluate("[...document.querySelectorAll('#lista .item')].map(e=>e.dataset.id).join()") == ids[0])
    pg.evaluate("filtroRapido(''); mudar('mapa'); verLegenda(true)"); pg.wait_for_timeout(800)
    passo("7 legenda das mórbidas no mapa", pg.evaluate("[...document.querySelectorAll('.leg-mb')].every(e=>e.style.display!=='none') && [...document.querySelectorAll('.leg-cr')].every(e=>e.style.display==='none')"))
    cores = pg.evaluate("(() => { const s = new Set(); camada.eachLayer(l => { if (l.options && l.options.fillColor) s.add(l.options.fillColor); }); return [...s]; })()")
    passo("8 mapa com as cores das mórbidas", '#1565c0' in cores and '#9e9e9e' in cores, str(cores))
    pg.screenshot(path=f"/home/claude/rega-test/v289_mapa_morb_{LG}.png")
    pg.evaluate(f"""verLegenda(false); S.expansao = [{{ id: 'x1', nome: 'Área de expansão teste', poligono: [[40.46,-10.73],[40.47,-10.73],[40.47,-10.74]], campos: [{{ id: '{ids[1]}', activa: true }}] }}]; setVerAct('exp'); mudar('lista')"""); pg.wait_for_timeout(700)
    passo("9 expansão: campo dentro", pg.evaluate(f"situacao(S.areas.find(a=>a.id==='{ids[1]}')).cod") == "exdentro" and pg.evaluate(f"situacao(S.areas.find(a=>a.id==='{ids[2]}')).cod") == "exfora")
    passo("10 lista só com o campo dentro (v295)", pg.evaluate("document.querySelectorAll('#lista .item').length") == 1)
    pg.evaluate("mudar('mapa'); desenharMapa()"); pg.wait_for_timeout(600)
    passo("10b áreas de expansão desenhadas na vista delas", pg.evaluate("document.querySelectorAll('.ic-exp').length") > 0)
    passo("10c na vista «Áreas de expansão» o mapa só mostra o campo dentro (v295)", pg.evaluate("(() => { let n = 0; camada.eachLayer(l => { if (l instanceof L.CircleMarker) n++; }); return n; })()") == 1)
    pg.screenshot(path=f"/home/claude/rega-test/v289_mapa_exp_{LG}.png")
    pg.evaluate("mudar('lista')"); pg.wait_for_timeout(300)
    pg.screenshot(path=f"/home/claude/rega-test/v289_lista_exp_{LG}.png")
    pg.evaluate("setVerAct('man')"); pg.wait_for_timeout(500)
    passo("11 volta à manutenção", pg.evaluate(f"situacao(S.areas.find(a=>a.id==='{ids[0]}')).cod").startswith("cr"))
    demo(pg, "activista"); pg.evaluate("fecharFolha(); mudar('lista')"); pg.wait_for_timeout(800)
    passo("12 activista sem seletor", pg.evaluate("getComputedStyle(document.querySelector('#ver-lista')).display") == "none")
    pg.evaluate("window.__REGA_ON = true; desenharMapa(); mudar('lista')"); pg.wait_for_timeout(600)
    passo("13 com a rega ligada não há seletor", pg.evaluate("getComputedStyle(document.querySelector('#ver-mapa')).display") == "none")
    pg.goto("http://localhost:8891/painel.html?embutido=1"); pg.wait_for_timeout(3500)
    pg.evaluate("""DAC = [{ id: 'a1', data: '2026-11-20', area_id: 'PR1-1', produtor: 'P1', comunidade: 'C', equipa: 'E', activista_id: 'x', motivo: 'tuk_tuk', pessoas: 3, cavaroda: 10, mulching: 5 },
      { id: 'a2', data: '2026-11-30', area_id: 'PR2-1', produtor: 'P2', comunidade: 'C', equipa: 'E', activista_id: 'x', motivo: 'rega_desligada', pessoas: 3, cavaroda: 7, mulching: 2 }]; desenharActividades()""")
    pg.wait_for_timeout(400)
    passo("13b painel: secção dos dias sem rega no histórico da rega", pg.evaluate("!!document.querySelector('#g-rega #s-act-rega') && !document.querySelector('#s-act-rega').hidden && document.querySelectorAll('#t-act-rega tbody tr').length === 1"))
    passo("13c painel: manutenção só com os registos desde 30/11, sem a coluna Motivo, numa lista que abre", pg.evaluate("!!document.querySelector('#g-agro #s-act #d-act') && document.querySelectorAll('#t-act tbody tr').length === 1 && document.querySelectorAll('#t-act th').length + 1 === document.querySelectorAll('#t-act-rega th').length"))
    passo("14 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("15 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
