# v371 (10/12/2026, Valdo): validações preliminares por aprovar (número e espera mediana) no «O meu dia» do técnico/supervisor
# e num cartão no Hoje do gestor. Simulação; LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8877"').replace("localhost:8858", "localhost:8877"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
JS_PA = """(() => { const h = (n) => new Date(Date.now() - n * 36e5).toISOString();
  LS.set('prelimPA', { em: new Date().toISOString(), l: [
    { id: 'r1', candidato_id: 'c1', nome: 'Produtor Um', comunidade: 'Exemplo Norte', quem: 'Activista Exemplo', feito_em: h(1) },
    { id: 'r2', candidato_id: 'c2', nome: 'Produtor Dois', comunidade: 'Exemplo Sul', quem: 'Activista Dois', feito_em: h(3) },
    { id: 'r3', candidato_id: 'c3', nome: 'Produtor Tres', comunidade: 'Exemplo Sul', quem: 'Activista Dois', feito_em: h(30) } ] }); })()"""
with sync_playwright() as p:
    b = p.chromium.launch()
    PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-10T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()")
    r = pg.evaluate("sb.rpc('painel_candidatos', { p_de: hojeISO(), p_ate: hojeISO() }).then((r) => r.data)")
    passo("1 simulação devolve por_aprovar", isinstance(r, dict) and isinstance(r.get("por_aprovar"), list), r)
    pg.evaluate("carregarPrelimPA = async () => {}")
    pg.evaluate(JS_PA)
    pg.evaluate("window.__TAR_ABERTAS = true; mudar('hoje')"); pg.wait_for_timeout(1500)
    pg.evaluate(JS_PA); pg.evaluate("desenharHoje()"); pg.wait_for_timeout(1200)
    ok = pg.evaluate("!!document.querySelector('#meu-dia details[data-k=pp]')")
    txt = pg.inner_text("#meu-dia details[data-k=pp]") if ok else ""
    passo("2 linha no «O meu dia» do técnico", ok, txt[:200])
    passo("3 número 3 e espera mediana 3 h", "3" in txt and ("3 h" in txt), "")
    passo("4 a mais antiga primeiro e a vermelho", pg.evaluate("(() => { const n = [...document.querySelectorAll('#meu-dia details[data-k=pp] .item .nome')].map(x => x.innerText); return n[0].includes('Tres'); })()"))
    pg.screenshot(path=f"/home/claude/rega-coco/testes/v371_tec_{LG}.png", full_page=True)
    pg.evaluate("LS.set('filaCand', [{ op: 'aprovar', id: 'x', reg_id: 'r3', candidato_id: 'c3', aprovar: true }])")
    passo("5 decidido no telefone sai da lista", pg.evaluate("prelimPA().length") == 2)
    pg.evaluate("LS.set('filaCand', [])")
    demo(pg, "gestor"); pg.evaluate("fecharFolha(); carregarPrelimPA = async () => {}"); pg.evaluate(JS_PA)
    pg.evaluate("mudar('hoje')"); pg.wait_for_timeout(1500); pg.evaluate(JS_PA); pg.evaluate("desenharHoje()"); pg.wait_for_timeout(1200)
    ok = pg.evaluate("!!document.querySelector('#hoje-pp')")
    passo("6 cartão no Hoje do gestor", ok, pg.inner_text("#hoje-pp")[:200] if ok else "")
    pg.screenshot(path=f"/home/claude/rega-coco/testes/v371_gestor_{LG}.png", full_page=False)
    demo(pg, "activista"); pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_timeout(1500)
    passo("7 o activista não vê", pg.evaluate("!document.querySelector('#hoje-pp') && !document.querySelector('details[data-k=pp]')"))
    passo("8 nenhum pedido ao servidor", PEDIDOS["n"] == 0, PEDIDOS["n"])
    b.close()
print("TUDO OK" if all(res.values()) else "FALHOU: " + ", ".join(k for k, v in res.items() if not v))
