# v288 (29/11/2026, Valdo: «uma única manutenção… a diferença é o que vai se registar de manutenção nesses campos»; «Sim»):
# sem rega, o interruptor «Campos / Manutenção Quiwia e Farol» sai; num campo sem activista o técnico regista a cava-roda e o
# mulching sem equipa (sem «porque regista pela equipa»); o painel tem uma só secção «Manutenção». Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8890"').replace("localhost:8858", "localhost:8890"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
T = {"pt": ("Manutenção (cava-roda e mulching)", "fica registado sem equipa", "sem activista"),
     "en": ("Maintenance (ring weeding and mulching)", "recorded without a team", "no activist"),
     "sw": ("Matunzo", "bila timu", "bila mwanaharakati")}[LG]
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-11-30T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); mudar('lista')"); pg.wait_for_timeout(900)
    passo("1 sem o interruptor Campos/Manutenção", pg.evaluate("['#modo-mapa', '#modo-lista'].every(i => document.querySelector(i).style.display === 'none')"))
    pg.evaluate("setVerAct('man')")   # v289: a vista de partida é «Campos»
    sem = pg.evaluate("(S.areas.find((a) => !a.activista_id && podeSemEquipa(a)) || {}).id")
    passo("2 há um campo sem activista onde o técnico pode registar", bool(sem), str(sem))
    cod = pg.evaluate(f"situacao(S.areas.find(a=>a.id==='{sem}'))")
    passo("3 situação pela manutenção (não «Sem activista»)", cod["cod"] == "crpor", str(cod))
    passo("3b filtro «sem» continua a dar os campos sem activista", pg.evaluate(f"(() => {{ $('#f-sit').value='sem'; desenharLista(); const r = [...document.querySelectorAll('#lista .item')].some(e=>e.dataset.id==='{sem}'); $('#f-sit').value=''; desenharLista(); return r; }})()"))
    ficha(pg, sem); tf = pg.inner_text("#folha-c")
    passo("4 botão «Manutenção (cava-roda e mulching)»", T[0] in tf, tf[:600].replace("\n", " | "))
    passo("5 aviso: fica registado sem equipa", T[1] in tf)
    pg.screenshot(path=f"/home/claude/rega-test/v288_ficha_{LG}.png")
    pg.evaluate(f"DEMO.irPara('{sem}')"); pg.wait_for_timeout(3500)
    pg.evaluate(f"ecraActMotivo('{sem}')"); pg.wait_for_timeout(6000)
    passo("6 não pergunta «porque regista pela equipa» (vai para a fotografia do início)", pg.locator("#ac-tec").count() == 0 and pg.evaluate("!!actCurso() && actCurso().activista_id == null"), str(pg.evaluate("actCurso()")))
    pg.evaluate("anularAct = anularAct; LS.del('actCurso'); fecharFolha()")
    com = pg.evaluate("(S.areas.find((a) => a.activista_id && meuCampo(a)) || {}).id")
    pg.evaluate(f"ecraActMotivo('{com}')"); pg.wait_for_timeout(800)
    passo("7 campo com activista: continua a perguntar pela equipa", pg.locator("#ac-tec").count() == 1)
    pg.evaluate("fecharFolha()")
    passo("8 Hoje sem o cartão da manutenção de Quiwia e Farol", pg.evaluate("cartaoManutHoje() === ''"))
    demo(pg, "gestor"); pg.evaluate("fecharFolha(); mudar('mapa')"); pg.wait_for_timeout(1200)
    passo("8b gestor sem o botão dos coqueiros", pg.evaluate("getComputedStyle(document.querySelector('#b-coq')).display === 'none' && !temCoq()"))
    # painel
    pg.goto("http://localhost:8890/painel.html?embutido=1"); pg.wait_for_timeout(3500)
    passo("9 painel sem a secção separada da manutenção", pg.locator("#s-man").count() == 0 and pg.locator("#s-act #act-man").count() == 1)
    h2 = pg.evaluate("document.querySelector('#s-act h2')?.textContent || ''")
    passo("10 secção «Manutenção (cava-roda e mulching)»", T[0] in h2, h2)
    passo("11 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("12 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
