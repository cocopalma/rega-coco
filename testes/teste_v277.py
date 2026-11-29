# v277 (29/11/2026, Valdo: «Sim» à fase 1 da Agrotecnia): rega desligada desde 30/11 (interruptor em Gestão › Configurações, só o
# gestor principal), cava-roda e mulching sem «porque não há rega», «O meu dia» com «actividade», limite das 15:00, «Acompanhei a
# actividade» com a actividade escolhida, nome Agrotecnia. Simulação. LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8887"').replace("localhost:8858", "localhost:8887"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
T = {"pt": ("Equipas sem actividade nem motivo", "Desligada", "Ligada", "Cava-roda e mulching hoje"),
     "en": ("Teams with no activity or reason", "Off", "On", "Ring weeding and mulching today"),
     "sw": ("Timu zisizo na shughuli wala sababu", "Imezimwa", "Imewashwa", "Kupalilia duara na matandazo leo")}[LG]
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-11-30T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    passo("0 nome Agrotecnia no separador e limites 15:00 / 06:00", pg.title() == "Agrotecnia" and pg.evaluate("HORA_LIMITE_INICIO === '15:00' && CFG.horaChegada === '06:00'"))
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    # activista
    demo(pg, "activista")
    passo("1 rega desligada na simulação a 30/11", pg.evaluate("regaOn() === false"))
    a1 = pg.evaluate("S.areas.find((a) => a.activista_id === S.perfil.activista_id).id")
    ficha(pg, a1); t = pg.inner_text("#folha-c")
    passo("2 ficha sem «Cheguei — marcar entrada»", pg.locator("button[onclick^=marcarEntrada]").count() == 0, t[:120].replace("\n", " | "))
    bt = pg.locator("#b-act")
    passo("3 botão da manutenção sem «(sem rega)» (v288: «Manutenção (cava-roda e mulching)»)", bt.count() == 1 and "sem rega" not in bt.inner_text() and "no watering" not in bt.inner_text(), bt.inner_text() if bt.count() else "")
    pg.screenshot(path=f"/home/claude/rega-test/v277_a_{LG}.png")
    bt.click(); pg.wait_for_timeout(800)
    passo("4 o activista não escolhe «porque não há rega»", pg.locator("#ac-mot").count() == 0, pg.inner_text("#folha-c")[:120].replace("\n", " | "))
    pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_timeout(1500); t = pg.inner_text("#hoje")
    passo("5 Hoje do activista com a cava-roda e sem ronda nem meta", T[3] in t and pg.locator("#hoje .meta-dia, #meta-dia").count() == 0, t[:200].replace("\n", " | "))
    pg.evaluate("mudar('campos')"); pg.wait_for_timeout(800)
    passo("6 sem os filtros rápidos da rega", pg.locator("#f-rap button[onclick*=\"'por'\"]").count() == 0 and pg.locator("#f-rap button[onclick*=\"'terminar'\"]").count() == 0)
    # técnico
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_selector("#meu-dia", timeout=10000); pg.wait_for_timeout(1500)
    passo("7 «O meu dia» fala de actividade", T[0] in pg.inner_text("#meu-dia"), pg.inner_text("#meu-dia")[:160].replace("\n", " | "))
    passo("8 sem «Campos por terminar» nem regas ⚠️ de hoje vazias", pg.locator("#meu-dia details[data-k=pt]").count() == 0 and pg.locator("#meu-dia details[data-k=al]").count() == 0)
    at = pg.evaluate("(S.areas.find((a) => a.activista_id && meuCampo(a)) || {}).id")
    ficha(pg, at)
    q = pg.locator(".fi-reg button[onclick^=ecraAcompanhar]")
    passo("9 quadro «Acompanhei a actividade»", q.count() == 1)
    q.click(); pg.wait_for_timeout(500)
    ch = pg.locator("#ac-act .chip")
    passo("10 escolher a actividade: 3 opções, sem «Rega»", ch.count() == 3 and pg.evaluate("[...document.querySelectorAll('#ac-act .chip')].map((b) => b.dataset.k).join()") == "cavaroda,medicao,outra")
    pg.click("#ac-act .chip[data-k=outra]"); pg.wait_for_timeout(200)
    passo("11 «Outra actividade» pede o texto", pg.locator("#ac-act-o").is_visible())
    n0 = len(dial); pg.click("#ac-gravar"); pg.wait_for_timeout(500)
    passo("12 sem o texto não grava", len(dial) > n0 and pg.locator("#ac-gravar").count() == 1, dial[-1] if dial else "")
    pg.screenshot(path=f"/home/claude/rega-test/v277_b_{LG}.png")
    ficha(pg, at); pg.click("#b-act"); pg.wait_for_timeout(500)
    passo("13 técnico: só «porque regista pela equipa», sem «porque não há rega»", pg.locator("#ac-tec").count() == 1 and pg.locator("#ac-mot").count() == 0)
    # gestor: interruptor
    demo(pg, "gestor"); pg.evaluate("fecharFolha(); mudar('gestao')"); pg.wait_for_timeout(1500)
    pg.evaluate("const d = document.getElementById('gac-conf'); if (d) d.open = true"); pg.wait_for_timeout(1500)
    passo("14 Configurações › Rega desligada", pg.locator("#rega-onoff").count() == 1 and T[1] in pg.inner_text("#rega-onoff"))
    pg.screenshot(path=f"/home/claude/rega-test/v277_c_{LG}.png")
    pg.click("#rg-btn"); pg.wait_for_timeout(1200)
    passo("15 voltar a ligar a rega", pg.evaluate("regaOn() === true") and T[2] in pg.inner_text("#rega-onoff"))
    demo(pg, "activista"); ficha(pg, a1)
    passo("16 com a rega ligada volta «Cheguei — marcar entrada»", pg.locator("button[onclick^=marcarEntrada]").count() == 1 and "(" in pg.inner_text("#b-act"))
    passo("17 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("18 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("TUDO OK" if all(res.values()) else "FALHAS: " + ", ".join(k for k, v in res.items() if not v))
