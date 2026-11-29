# v285 (29/11/2026): revisão da app sem rega na simulação, todas as funções; grava em OUT/res2.json as linhas com rega, ronda, água, tuk-tuk, itinerário, meta, chuva ou poço.
import os, sys, re, json
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8893"').replace("localhost:8858", "localhost:8893"))
OUT = "/tmp/claude-0/-home-claude/2a67f740-10a3-5b35-b093-4e5b7aa6e992/scratchpad/rev/"
RX = re.compile(r"[^\n]*\b(reg[aoa]\w*|regad\w*|regar\w*|ronda\w*|água|tuk[- ]tuk\w*|itinerári\w*|chuva|pluvi\w*|poço\w*|meta)\b[^\n]*", re.I)
ABRE = "document.querySelectorAll('details').forEach(d=>d.open=true)"
def txt(pg, sel):
    try: return pg.inner_text(sel)
    except Exception: return ""
res = {}
def grava(papel, onde, t):
    hits = sorted(set(m.group(0).strip()[:220] for m in RX.finditer(t)))
    res.setdefault(papel, {})[onde] = hits
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-11-30T09:00:00+02:00")
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate("fecharFolha()")
    for papel in ["activista", "tecnico", "supervisor", "gestor", "director", "me", "oficial_me", "cliente"]:
        try: demo(pg, papel)
        except Exception as e: print(papel, "demo falhou", e); continue
        pg.evaluate("window.__TAR_ABERTAS = true; fecharFolha(); mudar('hoje')"); pg.wait_for_timeout(2500); pg.evaluate(ABRE)
        grava(papel, "hoje", txt(pg, "#hoje")); pg.screenshot(path=OUT+f"{papel}_hoje.png", full_page=True)
        pg.evaluate("fecharFolha(); mudar('lista')"); pg.wait_for_timeout(1200); grava(papel, "lista", pg.evaluate("document.body.innerText"))
        try:
            pg.evaluate("ecraFiltros()"); pg.wait_for_timeout(500)
            grava(papel, "filtros", pg.evaluate("[...document.querySelectorAll('#folha-c select option')].filter(o=>!o.hidden).map(o=>o.textContent).join('\\n')") ); pg.evaluate("fecharFolha()")
        except Exception as e: pass
        try: pg.evaluate("ecraAccoesLista()"); pg.wait_for_timeout(400); grava(papel, "accoes", txt(pg, "#folha-c")); pg.evaluate("fecharFolha()")
        except Exception: pass
        ids = pg.evaluate("S.areas.slice(0,40).map(a=>a.id)")
        fich = ""
        for i in ids[:3]:
            try: ficha(pg, i); pg.evaluate(ABRE); fich += txt(pg, "#folha-c") + "\n"; pg.evaluate("fecharFolha()")
            except Exception as e: pass
        grava(papel, "ficha", fich)
        pg.evaluate("fecharFolha(); mudar('mapa'); verLegenda(true)"); pg.wait_for_timeout(1200)
        grava(papel, "mapa", pg.evaluate("document.body.innerText"))
        try: pg.evaluate("document.querySelector('#b-ferr')?.click()"); pg.wait_for_timeout(300); grava(papel, "ferramentas", txt(pg, "#ferr-menu"))
        except Exception: pass
        pg.evaluate("verLegenda(false); fecharFolha()")
        if papel == "gestor":
            pg.evaluate("mudar('gestao')"); pg.wait_for_timeout(2000); pg.evaluate(ABRE); grava(papel, "gestao", pg.evaluate("document.body.innerText"))
        pg.evaluate("ecraDefinicoes()"); pg.wait_for_timeout(400); grava(papel, "definicoes", txt(pg, "#folha-c")); pg.evaluate("fecharFolha()")
        print(papel, "ok")
    json.dump(res, open(OUT+"res2.json", "w"), ensure_ascii=False, indent=1)
    print("erros:", erros[:5])
    b.close()
