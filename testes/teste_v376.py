# v376 (17/12/2026, sugestão da Janisse pelo 💡: «Quero ver as chamadas efectuadas»). Simulação. LING=en / sw.
# Separador «Ligações feitas»: todas as ligações (também 2 ao mesmo produtor e as por enviar), por dia, com procura.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8976"').replace("localhost:8858", "localhost:8976"))
LG = os.environ.get("LING", "pt"); res = {}
TX = {"pt": ["Ligações feitas", "Ainda não há ligações", "Não atendeu", "Nenhuma ligação"], "en": ["Calls made", "No calls recorded", "", "No call matches"], "sw": ["Simu zilizopigwa", "Bado hakuna simu", "", "Hakuna simu inayolingana"]}[LG]
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-16T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "ligacoes"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500)
    pg.click("#lig-aba .chip[data-v='feitas']"); pg.wait_for_timeout(900)
    passo("1 separador vazio", TX[0] in pg.text_content("#lig-aba") and TX[1] in pg.text_content("#lig-lista"), pg.text_content("#lig-lista"))
    def lig(alvo, cont, resp, em, obs=None): pg.evaluate("([a,c,r,e,o]) => sb.rpc('gravar_ligacao', { p: { id: crypto.randomUUID(), lista: 'interesse', alvo: a, contacto: c, respostas: r, feita_em: e, proxima: null, observacao: o } })", [alvo, cont, resp, em, obs])
    lig("PRX100001", "nao_atendeu", {}, "2026-12-15T07:00:00.000Z")
    lig("PRX100002", "produtor", {"quer": "nao", "porque": "outro", "porque_texto": "Vai viajar"}, "2026-12-16T05:00:00.000Z", "nota <b>x</b>")
    lig("PRX100001", "produtor", {"quer": "pensar", "voltar": "2026-12-24"}, "2026-12-16T06:00:00.000Z")
    pg.evaluate("carregarLig(true).then(() => actHoje())"); pg.wait_for_timeout(1500)
    t = pg.text_content("#lig-lista")
    passo("2 três ligações em dois dias", pg.locator("#lig-lista .item").count() == 3 and pg.locator("#lig-lista .lf-dia").count() == 2 and "16/12/2026 (2)" in t and "15/12/2026 (1)" in t)
    passo("3 respostas e nota", "Vai viajar" in t and "24/12/2026" in t and "nota <b>x</b>" in t and TX[2] in t, t[:400])
    passo("4 hora de Maputo", "08:00" in pg.inner_text("#lig-lista") and "07:00" in pg.inner_text("#lig-lista"))
    pg.screenshot(path=f"/home/claude/rega-test/v376_{LG}.png")
    pg.evaluate("window.sincronizar = async () => {}; LS.set('filaLig', [{ id: 'loc1', lista: 'interesse', alvo: 'PRX100003', contacto: 'sem_rede', respostas: {}, feita_em: '2026-12-16T06:30:00.000Z', proxima: '2026-12-17' }]); actHoje()"); pg.wait_for_timeout(1200)
    passo("5 a que está por enviar aparece", pg.locator("#lig-lista .item").count() == 4 and "📱" in pg.locator("#lig-lista .item").first.text_content())
    pg.fill("#lig-txt", "PRX100001"); pg.wait_for_timeout(200)
    n = pg.locator("#lig-lista .item").count(); pg.fill("#lig-txt", "zzzz"); pg.wait_for_timeout(300)
    passo("6 procura", n == 2 and TX[3] in pg.text_content("#lig-lista"), str(n))
    pg.fill("#lig-txt", ""); pg.wait_for_timeout(200); pg.locator("#lig-lista .item").nth(1).click(); pg.wait_for_timeout(400)
    passo("7 tocar abre o produtor", pg.is_visible("#lg-cont"))
    pg.evaluate("fecharFolha()"); pg.click("#lig-aba .chip[data-v='interesse']"); pg.wait_for_timeout(900)
    passo("8 a lista de antes continua", pg.locator("#lig-lista .item").count() == 4 and pg.locator("#lig-lista .lf-dia").count() == 0)
    passo("9 nada saiu para o servidor", PEDIDOS["n"] == 0); passo("10 sem erros", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", sum(res.values()), "/", len(res))
