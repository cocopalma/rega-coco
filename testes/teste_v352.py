# v352 (07/12/2026, Dalmar e Valdo): regras das ligações. Simulação. LING=en / sw.
# 3 «não atendeu» → produtor vai para o activista visitar; número errado com número novo → fica por confirmar (azul);
# «Sim» com a água longe pede a área e se cuida da rega e entra como não prioritário; o activista vê as visitas e os números por confirmar;
# o técnico regista a visita e confirma o número no «O meu dia»; o produtor volta à lista da Janisse.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8917"').replace("localhost:8858", "localhost:8917"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
def lig_item(pg, alvo): pg.evaluate(f"ecraLigacao('interesse', '{alvo}')"); pg.wait_for_timeout(400)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-07T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "ligacoes"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}")
    pg.evaluate("carregarLig(true).then(() => { S.ligAba = 'interesse'; mudar('hoje'); })"); pg.wait_for_timeout(1500)
    # 1. três tentativas sem resposta
    for i in range(3):
        lig_item(pg, "PRX100001"); pg.click("#lg-cont .chip[data-v='nao_atendeu']"); pg.wait_for_timeout(200)
        if i == 2: aviso3 = pg.text_content("#lg-q")
        pg.click("#lg-ok"); pg.wait_for_timeout(400)
    passo("1 à 3.ª tentativa avisa que vai para o activista", "3" in aviso3 and ("activista" in aviso3 or LG != "pt"), aviso3[:160])
    st = pg.evaluate("ligEst('interesse', ligDados().interesse.find((x) => x.alvo === 'PRX100001')).sit")
    passo("2 no telefone já está «para visitar»", st == "visita", st)
    pg.evaluate("enviarLig()"); pg.wait_for_timeout(1200); pg.evaluate("mudar('hoje')"); pg.wait_for_timeout(800)
    passo("3 depois de enviar: grupo «com o activista»", pg.evaluate("ligEst('interesse', ligDados().interesse.find((x) => x.alvo === 'PRX100001')).sit") == "visita" and pg.locator("#lig-lista details").count() >= 1)
    # 2. número errado com número novo
    lig_item(pg, "PRX100002"); pg.click("#lg-cont .chip[data-v='numero_errado']"); pg.wait_for_timeout(200)
    passo("4 campo do número novo aparece", pg.is_visible("#lg-tel"))
    pg.fill("#lg-tel", "12"); pg.click("#lg-ok"); pg.wait_for_timeout(300)
    passo("5 número curto recusado", len(pg.evaluate("LS.get('filaLig', [])")) == 0 and pg.text_content("#lg-msg").strip() != "")
    pg.fill("#lg-tel", "84 123 4567"); pg.click("#lg-ok"); pg.wait_for_timeout(400)
    f = pg.evaluate("LS.get('filaLig', [])")
    passo("6 número novo gravado e liga-se no mesmo dia", len(f) == 1 and f[0].get("telefone_novo") == "841234567" and f[0].get("proxima") == "2026-12-07", str(f)[:200])
    pg.evaluate("enviarLig()"); pg.wait_for_timeout(1200); pg.evaluate("mudar('hoje')"); pg.wait_for_timeout(800)
    e2 = pg.evaluate("ligEst('interesse', ligDados().interesse.find((x) => x.alvo === 'PRX100002'))")
    passo("7 número novo por confirmar, para ligar hoje (não vai para visita)", e2["telNovo"] and e2["sit"] == "hoje", str(e2)[:200])
    # 3. «Sim» com a água longe
    lig_item(pg, "PRX100003"); pg.click("#lg-cont .chip[data-v='produtor']"); pg.click("#lg-quer .chip[data-v='sim']"); pg.wait_for_timeout(200)
    pg.click("#lg-ter .chip[data-v='limpo']"); pg.click("#lg-agua .chip[data-v='longe']"); pg.fill("#lg-vis", "2026-12-10"); pg.wait_for_timeout(200)
    pg.click("#lg-ok"); pg.wait_for_timeout(300)
    passo("8 sem área nem rega não grava", len(pg.evaluate("LS.get('filaLig', [])")) == 0)
    pg.fill("#lg-area", "1.5"); pg.click("#lg-cuida .chip[data-v='sim']"); pg.wait_for_timeout(200)
    passo("9 aviso de não prioritário", pg.locator("#lg-q .msg.info").count() >= 1)
    pg.screenshot(path=f"/home/claude/rega-test/v352_guiao_{LG}.png", full_page=True)
    pg.click("#lg-ok"); pg.wait_for_timeout(500)
    f = pg.evaluate("LS.get('filaLig', [])")
    passo("10 respostas com área, água e rega", len(f) == 1 and f[0]["respostas"].get("area_ha") == "1.5" and f[0]["respostas"].get("cuida") == "sim" and f[0]["respostas"].get("agua") == "longe", str(f)[:220])
    pg.evaluate("enviarLig()"); pg.wait_for_timeout(1000)
    pr = pg.evaluate("JSON.parse(sessionStorage.getItem('rega.demo.db')).cand.filter((c) => c.origem === 'ligacao').map((c) => [c.id, c.prioritario])")
    passo("11 candidato não prioritário", pr == [["PrX100003", False]], str(pr))
    pg.evaluate("mudar('hoje')"); pg.wait_for_timeout(700)
    pg.screenshot(path=f"/home/claude/rega-test/v352_lista_{LG}.png", full_page=True)
    # 4. activista vê as visitas e os números
    demo(pg, "activista"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}")
    pg.evaluate("carregarLigCampo(true).then(() => mudar('hoje'))"); pg.wait_for_timeout(1500)
    passo("12 activista: cartão com 1 visita e 1 número", pg.locator("#hoje-ligc").count() == 1 and pg.locator("#hoje-ligc .item").count() == 2)
    pg.screenshot(path=f"/home/claude/rega-test/v352_activista_{LG}.png", full_page=True)
    # 5. técnico regista a visita e confirma o número
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}")
    pg.evaluate("carregarLigCampo(true).then(() => mudar('hoje'))"); pg.wait_for_timeout(1500)
    passo("13 técnico: linhas no «O meu dia»", pg.locator("#meu-dia details[data-k=lv]").count() == 1 and pg.locator("#meu-dia details[data-k=lt]").count() == 1)
    pg.evaluate("ecraVisitaLig('interesse', 'PRX100001')"); pg.wait_for_timeout(300)
    pg.click("#lv-res .chip[data-v='telefone_novo']"); pg.fill("#lv-tel", "861112223"); pg.click("#lv-ok"); pg.wait_for_timeout(400)
    tid = pg.evaluate("LS.get('ligCampo').telefones[0].id")
    pg.evaluate(f"ecraConfTelLig('{tid}')"); pg.wait_for_timeout(300); pg.click("#ct-sim"); pg.wait_for_timeout(400)
    passo("14 visita e confirmação na fila", len(pg.evaluate("LS.get('filaLigC', [])")) == 2)
    pg.evaluate("enviarLigC()"); pg.wait_for_timeout(1500); pg.evaluate("mudar('hoje')"); pg.wait_for_timeout(800)
    passo("15 linhas saíram do «O meu dia»", pg.locator("#meu-dia details[data-k=lv]").count() == 0 and pg.locator("#meu-dia details[data-k=lt]").count() == 0)
    # 6. volta à lista da Janisse
    demo(pg, "ligacoes"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}")
    pg.evaluate("carregarLig(true)"); pg.wait_for_timeout(1000)
    s1 = pg.evaluate("ligEst('interesse', ligDados().interesse.find((x) => x.alvo === 'PRX100001'))")
    s2 = pg.evaluate("ligEst('interesse', ligDados().interesse.find((x) => x.alvo === 'PRX100002'))")
    passo("16 produtor volta à lista para ligar", s1["sit"] != "visita" and s1["nsr"] == 0, str(s1)[:160])
    passo("17 número confirmado deixa de estar por confirmar", not s2["telNovo"], str(s2)[:160])
    passo("18 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("19 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
srv.terminate()
print("RESULTADO", sum(res.values()), "/", len(res))
