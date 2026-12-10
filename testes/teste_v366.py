# v366 (10/12/2026, sugestão da Janisse pelo 💡: «não está a gravar as informações que inseri»). Simulação. LING=en / sw.
# A ligação por gravar fica no telefone e volta depois de a app recarregar; o aviso do que falta diz que ainda não gravou;
# a área aceita vírgula (1,5).
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8919"').replace("localhost:8858", "localhost:8919"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-10T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "ligacoes"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}")
    pg.evaluate("carregarLig(true).then(() => { S.ligAba = 'interesse'; mudar('hoje'); })"); pg.wait_for_timeout(1500)
    pg.evaluate("ecraLigacao('interesse', 'PRX100003')"); pg.wait_for_timeout(400)
    pg.click("#lg-cont .chip[data-v='produtor']"); pg.click("#lg-quer .chip[data-v='sim']"); pg.wait_for_timeout(200)
    pg.click("#lg-ter .chip[data-v='limpo']"); pg.click("#lg-agua .chip[data-v='no_campo']") if pg.locator("#lg-agua .chip[data-v='no_campo']").count() else pg.click("#lg-agua .chip >> nth=0")
    pg.fill("#lg-area", "1,5"); pg.fill("#lg-obs", "nota de teste"); pg.wait_for_timeout(300)
    r = pg.evaluate("LS.get('rascLig')")
    passo("1 rascunho guardado", r and r.get("cont") == "produtor" and r.get("r", {}).get("quer") == "sim" and r.get("obs") == "nota de teste", str(r)[:200])
    pg.click("#lg-ok"); pg.wait_for_timeout(400)
    msg = pg.text_content("#lg-msg") or ""
    passo("2 aviso diz que ainda não gravou", len(pg.evaluate("LS.get('filaLig', [])")) == 0 and ("gravada" in msg or "saved" in msg or "haijahifadhiwa" in msg), msg)
    # recarregar a página (como quando o Android fecha o Chrome ao voltar da chamada)
    pg.reload(); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(3000); pg.evaluate("window.sincronizar = async () => {}")
    vis = pg.is_visible("#lg-rasc")
    passo("3 a ligação voltou depois de recarregar", vis and pg.input_value("#lg-obs") == "nota de teste" and pg.input_value("#lg-area") == "1,5")
    pg.click("#lg-cuida .chip[data-v='sim']"); pg.fill("#lg-vis", "2026-12-11"); pg.wait_for_timeout(200)
    pg.click("#lg-ok"); pg.wait_for_timeout(500)
    f = pg.evaluate("LS.get('filaLig', [])")
    passo("4 gravada com a área 1.5 e rascunho apagado", len(f) == 1 and f[0]["respostas"].get("area_ha") == "1.5" and pg.evaluate("LS.get('rascLig')") is None, str(f)[:200])
    pg.reload(); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500)
    passo("5 depois de gravar não volta a abrir", not pg.is_visible("#lg-rasc"))
    passo("6 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("7 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", sum(res.values()), "/", len(res))
