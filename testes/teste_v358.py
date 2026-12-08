# v358 (08/12/2026, Valdo, opção B; sugestão do Shella): campo validado no NAVUNA que ainda não foi importado:
# «📋 Já validei este campo no NAVUNA: registar os 4 critérios» sem medir; fica «À espera da importação do NAVUNA». LING=en / sw.
import os, sys, json
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8921"').replace("localhost:8858", "localhost:8921"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
POS = "(() => { const c = centroCampo(S.areas[0]); window.__POS = { lat: c[0], lon: c[1], prec: 4, t: Date.now() }; })()"
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-08T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()"); pg.wait_for_timeout(1500); pg.evaluate("window.sincronizar = async () => {}"); pg.evaluate(POS)
    pg.evaluate("carregarCands(true).then(() => fichaCandidato('PrX000001'))"); pg.wait_for_timeout(1500)
    passo("1 sem NAVUNA: botão «Já validei… no NAVUNA» e nota", pg.locator("#cd-crit-antes").count() == 1 and pg.locator("#cd-sem-val").count() == 1 and pg.locator("#cd-crit").count() == 0)
    pg.click("#cd-crit-antes"); pg.wait_for_timeout(1500)
    passo("2 ecrã dos critérios sem pedir medição", pg.locator("#rc-crit").is_visible() and not pg.locator("#rc-val").is_hidden())
    for k, v in (("agua", "sim"), ("limpo", "sim"), ("queimada", "nao"), ("corte", "nao")):
        pg.locator(f"#rc-k-{k} .chip[data-v='{v}']").click()
    pg.set_input_files("#rc-f", "/home/claude/rega-test/foto_teste.jpg"); pg.wait_for_timeout(2500)
    pg.click("#rc-ok"); pg.wait_for_timeout(3000)
    f = pg.evaluate("LS.get('filaCand', [])")
    passo("3 gravado como validado sem polígono", len(f) == 1 and f[0]["estado"] == "validado" and not f[0].get("poligono") and f[0]["criterios"]["agua"] == "sim", str(f)[:200])
    passo("4 ficha diz «À espera da importação do NAVUNA»", pg.locator("#cd-espera").count() == 1)
    pg.screenshot(path=f"/home/claude/rega-test/v358_{LG}.png", full_page=True)
    pg.evaluate("ecraCandidatos('')"); pg.wait_for_timeout(800)
    passo("5 etiqueta na lista", "NAVUNA" in (pg.text_content(".cand-it[data-id='PrX000001']") or ""))
    b.close()
print(json.dumps(res)); print("TUDO OK" if all(res.values()) else "HÁ FALHAS")
