# v351 (07/12/2026, Valdo viu «O espaço da app neste aparelho está cheio» no Safari do Mac): as listas grandes passam do
# localStorage para a base de dados do navegador (IndexedDB). O que já estava no localStorage muda de sítio ao abrir.
import os, sys, json
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8917"').replace("localhost:8858", "localhost:8917"))
res = {}
def passo(k, v, extra=""): res[k] = bool(v); print(k, "OK" if v else "FALHOU", extra)
VELHO = json.dumps([{"id": "x%d" % i, "nome": "Recontagem antiga %d" % i, "obs": "y" * 400} for i in range(300)])
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-07T09:00:00+02:00")
    pg.add_init_script("try { if (!sessionStorage.getItem('v351')) { localStorage.setItem('rega.recont', " + json.dumps(VELHO) + "); sessionStorage.setItem('v351', '1'); } } catch {}")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500)
    r = pg.evaluate("""() => ({ mem: !!LS.mem, areasLS: localStorage.getItem('rega.areas'), recontLS: localStorage.getItem('rega.recont'),
        nAreas: (LS.get('areas', []) || []).length, total: (() => { let t = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); t += k.length + (localStorage.getItem(k) || '').length; } return t; })() })""")
    passo("1 base de dados do navegador em uso", r["mem"])
    passo("2 campos fora do localStorage e lidos pela app", r["areasLS"] is None and r["nAreas"] > 0, str(r["nAreas"]))
    passo("3 recontagens antigas saíram do localStorage", r["recontLS"] is None)
    idb = pg.evaluate("""() => new Promise((ok) => { const q = indexedDB.open('rega-coco-dados'); q.onsuccess = () => { const t = q.result.transaction('kv').objectStore('kv').getAllKeys(); t.onsuccess = () => ok(t.result); }; })""")
    passo("4 guardados na base de dados", "areas" in idb and "recont" in idb, ",".join(sorted(idb)))
    pg.evaluate("LS.set('meuDiaHist', { '2026-12-01': { d: 1 } }); LS.del('expPontos')"); pg.wait_for_timeout(300)
    pg.reload(); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500)
    r2 = pg.evaluate("() => ({ n: (S.areas || []).length, pl: Object.keys(LS.get('meuDiaHist', {}) || {}).length, plLS: localStorage.getItem('rega.meuDiaHist') })")
    passo("5 depois de recarregar a app tem os campos", r2["n"] > 0, str(r2["n"]))
    passo("6 o que se grava fica na base de dados, não no localStorage", r2["pl"] >= 1 and r2["plLS"] is None)
    passo("7 localStorage pequeno", r["total"] < 300000, str(r["total"]))
    b.close()
print("RESULTADO", sum(res.values()), "/", len(res))
