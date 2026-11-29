# v279 (29/11/2026, Valdo: «Sim»): com a rega desligada, a lista e o mapa mostram a cava-roda e o mulching de cada campo; a ficha tem
# «Cava-roda e mulching» no lugar da última rega e «Retirar do projecto»; o Hoje do técnico tem «Actividades de hoje» e não tem a
# monitoria nem as sugestões de apoio da ronda. Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8889"').replace("localhost:8858", "localhost:8889"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
T = {"pt": ("Cava-roda e mulching por fazer", "Cava-roda e mulching concluídos", "Retirar do projecto", "Painel geral", "Cava-roda e mulching"),
     "en": ("Ring weeding and mulching to do", "Ring weeding and mulching completed", "Remove from the project", "General dashboard", "Ring weeding and mulching"),
     "sw": (None, None, None, None, None)}[LG]
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-11-30T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "activista")
    a1 = pg.evaluate("S.areas.find((a) => a.activista_id === S.perfil.activista_id).id")
    a2 = pg.evaluate(f"S.areas.find((a) => a.activista_id === S.perfil.activista_id && a.id !== '{a1}').id")
    pg.evaluate(f"LS.set('actTot', {{ '{a1}': {{ c: 30, m: 20 }} }}); LS.set('crConc', {{ '{a2}': 1 }}); fecharFolha(); mudar('lista')"); pg.wait_for_timeout(900)
    cods = pg.evaluate(f"[situacao(S.areas.find(a=>a.id==='{a1}')).cod, situacao(S.areas.find(a=>a.id==='{a2}')).cod]")
    passo("1 situação pela cava-roda: em curso e concluído", cods == ["crcurso", "crfeito"], str(cods))
    t = pg.inner_text("#lista")
    passo("2 lista sem «Por regar (ronda»", "ronda" not in t.lower() or LG != "pt", t[:160].replace("\n", " | "))
    passo("3 lista com «por fazer»", T[0] is None or T[0] in t)
    primeiro = pg.evaluate("document.querySelector('#lista .item')?.dataset.id")
    passo("4 primeiro o campo em curso", primeiro == a1, str(primeiro))
    rap = pg.evaluate("[...document.querySelectorAll('#f-rap button')].map(b=>b.getAttribute('onclick'))")
    passo("5 filtros rápidos da cava-roda", any("crcurso" in x for x in rap) and not any("'por'" in x for x in rap), str(rap))
    pg.evaluate("filtroRapido('crfeito')"); pg.wait_for_timeout(400)
    passo("6 filtro «Concluídos» só com o campo concluído", pg.evaluate("[...document.querySelectorAll('#lista .item')].map(e=>e.dataset.id).join()") == a2)
    passo("7 opções da rega escondidas no filtro", pg.evaluate("document.querySelector('#f-sit option[value=por]').hidden && !document.querySelector('#f-sit option[value=crpor]').hidden"))
    pg.evaluate("filtroRapido('')")
    ficha(pg, a1); tf = pg.inner_text("#folha-c")
    passo("8 ficha com a linha da cava-roda", T[4] is None or (T[4] in tf and "30" in tf), tf[:200].replace("\n", " | "))
    passo("9 «Última rega» só em «Ver todos os dados»", pg.evaluate("[...document.querySelectorAll('.fi-res > .lin span')].every(s => s.textContent !== 'Última rega')"))
    pg.screenshot(path=f"/home/claude/rega-test/v279_ficha_{LG}.png")
    pg.evaluate(f"LS.set('actTot', {{ '{a1}': {{ c: 30, m: 20 }} }}); LS.set('conclusoes', {{}}); fecharFolha(); mudar('mapa'); desenharMapa(); verLegenda(true)"); pg.wait_for_timeout(800)
    cores = pg.evaluate("(() => { const s = new Set(); camada.eachLayer(l => { if (l.options && l.options.fillColor) s.add(l.options.fillColor); }); return [...s]; })()")
    passo("10b mapa com as cores da cava-roda", '#f9a825' in cores and '#2e7d32' in cores and '#d84315' in cores, str(cores))
    passo("10 legenda da cava-roda", pg.evaluate("[...document.querySelectorAll('.leg-cr')].every(e=>e.style.display!=='none') && [...document.querySelectorAll('.leg-so-rega')].every(e=>e.style.display==='none')"))
    pg.screenshot(path=f"/home/claude/rega-test/v279_mapa_{LG}.png")
    # técnico
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_selector("#meu-dia", timeout=10000); pg.wait_for_timeout(1500)
    th = pg.inner_text("#hoje")
    passo("11 Hoje sem a tabela das regas e sem a monitoria", "Regas de hoje recebidas" not in th and "% meta" not in th and pg.locator("#hoje table").count() == 0 and "Monitoria" not in th and "fechou a ronda" not in th, th[:200].replace("\n", " | "))
    passo("12 «Painel geral» em Mais", T[3] is None or T[3] in th, th[-400:].replace("\n", " | "))
    passo("12c sem «Chuva (pluviómetro)» (a chuva vem do NAVUNA)", pg.locator("#hoje button[onclick='ecraChuva()']").count() == 0)
    act0 = pg.evaluate("equipasDsr()[0].id")
    h = pg.evaluate(f"(() => {{ LS.set('diasSemRega', [{{ id: 'x1', activista_id: '{act0}', data: '2026-11-29', motivo: 'tuk_tuk', meu: false }}, {{ id: 'x2', activista_id: '{act0}', data: '2026-11-30', motivo: 'chuva', meu: false }}]); return cartaoDiaSemRega(); }})()")
    passo("12b Dia sem actividade: sem os registos da rega e a lista fechada", h.count('<div class="lin"') == 1 and '<details class="fi-mais" id="dsr-lista">' in h and h.index('ecraDiaSemRega()') < h.index('dsr-lista'))
    at = pg.evaluate("(S.areas.find((a) => a.activista_id && meuCampo(a)) || {}).id")
    ficha(pg, at)
    passo("13 «Retirar do projecto»", T[2] is None or T[2] in pg.inner_text("#folha-c"))
    pg.evaluate("fecharFolha(); window.__REGA_ON = true; mudar('lista')"); pg.wait_for_timeout(800)
    passo("14 com a rega ligada volta «Por regar»", pg.evaluate("S.areas.some(a => situacao(a).cod === 'por')"))
    passo("15 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("16 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("TUDO OK" if all(res.values()) else "FALHAS: " + ", ".join(k for k, v in res.items() if not v))
