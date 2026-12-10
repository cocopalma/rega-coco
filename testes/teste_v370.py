# v370 (10/12/2026, Valdo: «Aprovo» A + B, sugestão do Gito): as validações preliminares do activista contam como actividade
# do dia (meu_dia.equipas[].validacao) e motivo novo «Validação de campos com o técnico/supervisor». Simulação; LING=en / sw.
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8876"').replace("localhost:8858", "localhost:8876"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch()
    PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-10T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "activista"); pg.evaluate("fecharFolha()")
    passo("1 validação conta como actividade", pg.evaluate("temAct({validacao: 4}) && !temAct({})"))
    passo("2 nome da actividade", "Valid" in pg.evaluate("nomeActEq({validacao: 4})") or "Uthibitishaji" in pg.evaluate("nomeActEq({validacao: 4})"), pg.evaluate("nomeActEq({validacao: 4})"))
    pg.evaluate("ecraDiaSemRega()"); pg.wait_for_timeout(800)
    ks = pg.evaluate("[...document.querySelectorAll('#dsr-mot input')].map(x => x.value)")
    passo("3 motivo «validacao» no Dia sem actividade", "validacao" in ks, ks)
    pg.check("#dsr-mot input[value=validacao]"); pg.wait_for_timeout(300)
    lbl = pg.inner_text("#folha-c")
    passo("4 observação obrigatória", any(w in lbl for w in ["Com que técnico", "With which technician", "Pamoja na fundi"]), "")
    passo("5 com a rega ligada não aparece", pg.evaluate("(() => { window.__REGA_ON = true; const r = motivosDsr().some(([k]) => k === 'validacao'); window.__REGA_ON = undefined; return !r; })()"))
    pg.screenshot(path=f"/home/claude/rega-coco/testes/v370_dsr_{LG}.png")
    passo("6 nenhum pedido ao servidor", PEDIDOS["n"] == 0, PEDIDOS["n"])
    b.close()
print("TUDO OK" if all(res.values()) else "FALHOU: " + ", ".join(k for k, v in res.items() if not v))
