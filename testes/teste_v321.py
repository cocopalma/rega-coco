# v321 (03/12/2026, Valdo): concluir o campo com menos plantas com mulching do que com cava-roda pede o motivo. Simulação. LING=en / sw.
import os, sys, json
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8897"').replace("localhost:8858", "localhost:8897"))
LG = os.environ.get("LING", "pt"); res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-03T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate(f"fecharFolha(); escolherLingua('{LG}')"); pg.wait_for_timeout(800)
    PEDIDOS["contar"] = True; PEDIDOS["n"] = 0
    demo(pg, "tecnico"); pg.evaluate("fecharFolha()")
    a = pg.evaluate("(() => { const a = S.areas.filter((x) => meuCampo(x) && x.activista_id && x.instaladas > 0 && x.vivas > 10).sort((x, y) => y.vivas - x.vivas)[0]; return a && { id: a.id, act: a.activista_id, inst: a.instaladas, viv: a.vivas } })()")
    cav = min(a["viv"], a["inst"]); mul = cav - 7
    pg.evaluate(f"sb.rpc('gravar_actividade', {{ p: {{ id: crypto.randomUUID(), area_id: '{a['id']}', activista_id: '{a['act']}', motivo: 'tuk_tuk', entrada_em: new Date().toISOString(), saida_em: new Date().toISOString(), cavaroda: {cav}, mulching: {mul}, pessoas: 3 }} }})"); pg.wait_for_timeout(500)
    ficha(pg, a["id"]); pg.wait_for_timeout(2500)
    pg.click("#b-concluir"); pg.wait_for_selector("#cc-ok"); pg.wait_for_timeout(500)
    passo("1 concluir: aviso das 7 plantas sem mulching e motivos", pg.is_visible("#cc-mul") and "7" in pg.inner_text("#cc-mul") and pg.locator("#cc-mm .chip").count() == 2, pg.inner_text("#folha")[:200].replace("\n", " | "))
    pg.click("#cc-ok"); pg.wait_for_timeout(300)
    passo("2 sem motivo não conclui", pg.inner_text("#cc-msg").strip() != "" and not pg.evaluate("(LS.get('filaAlt',[])||[]).some(x=>x.tipo==='concluir')"), pg.inner_text("#cc-msg"))
    pg.click("#cc-mm .chip[data-k=outro]"); pg.click("#cc-ok"); pg.wait_for_timeout(300)
    passo("3 «Outro motivo» pede o texto", pg.inner_text("#cc-msg").strip() != "")
    pg.fill("#cc-mt", "Tempo de chuva, palha molhada"); pg.click("#cc-ok"); pg.wait_for_timeout(500); pg.evaluate("sincronizar(true)"); pg.wait_for_timeout(3000)
    k = DB(pg, f"JSON.stringify((D.conc||[]).find(k=>k.area_id==='{a['id']}' && !k.removido)||null)")
    k = json.loads(k) if k else None
    passo("4 concluído com o motivo", k and k.get("motivo_mulching") == "outro" and k.get("motivo_mulching_texto"), str(k)[:160])
    ficha(pg, a["id"]); pg.wait_for_timeout(2500)
    t = pg.inner_text("#folha")
    passo("5 ficha mostra mulching em menos plantas e o motivo", "Tempo de chuva" in t, t[:300].replace("\n", " | "))
    pg.screenshot(path=f"/home/claude/rega-test/v321_{LG}.png")
    passo("6 nada saiu para o servidor", PEDIDOS["n"] == 0, f"pedidos={PEDIDOS['n']}")
    passo("7 sem erros na página", not erros, "; ".join(erros[:3]))
    b.close()
print("RESULTADO", "OK" if all(res.values()) else "FALHOU", sum(res.values()), "/", len(res))
