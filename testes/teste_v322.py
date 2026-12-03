# v322/v323 (03/12/2026, Valdo): números da cava-roda e mulching iguais no topo e na secção; «quanto se fez no período» com Totais /
# Por comunidade / Por equipa (painel_manutencao_dia, desde 30/11); valor em todas as colunas dos gráficos. LING=en / sw.
# LING=en / sw.
import json, subprocess, time, sys, os
from playwright.sync_api import sync_playwright
NM = "/home/claude/rega-test/node_modules"; LING = os.environ.get("LING", "pt")
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8898", "--directory", "/home/claude/rega-coco"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
D = {"gerado_em": "2026-11-29T12:00:00Z", "periodo": {"de": None, "ate": None}, "inicio": "2026-10-24", "fim": "2026-11-29", "universo": {"areas": 690, "vivas": 88000},
     "areas_regadas": 600, "vivas_regadas": 70000, "plantas_regadas_total": 90000, "pessoas_dia_total": 900, "registos": 1500, "por_dia": [{"data": "2026-10-%02d" % (d) if d < 32 else "", "plantas": 4000 + d * 37} for d in range(1, 31)], "por_comunidade": [], "por_equipa": [], "constrangimentos": {}, "chegadas_agua": []}
MA = {"eventos": [
  {"em": "2026-11-28T08:00:00Z", "data": "2026-11-28", "area_id": "PR1-1", "pr": "PR1", "area_n": 1, "produtor": "Produtor Um", "comunidade": "Senga", "equipa": "Activista A", "tipo": "aprovada", "m2": 8264, "quem": "Tecnico Exemplo", "papel": "tecnico"},
  {"em": "2026-11-28T07:00:00Z", "data": "2026-11-28", "area_id": "PR1-1", "pr": "PR1", "area_n": 1, "produtor": "Produtor Um", "comunidade": "Senga", "equipa": "Activista A", "tipo": "proposta", "m2": 8264, "quem": "Activista A", "papel": "activista"},
  {"em": "2026-11-27T07:00:00Z", "data": "2026-11-27", "area_id": "PR2-1", "pr": "PR2", "area_n": 1, "produtor": "Produtor Dois", "comunidade": "Senga", "equipa": "Activista A", "tipo": "recusada", "m2": 500, "motivo": "Mediu outro campo", "quem": "Supervisor Exemplo", "papel": "supervisor"},
  {"em": "2026-11-26T07:00:00Z", "data": "2026-11-26", "area_id": "PR3-1", "pr": "PR3", "area_n": 1, "produtor": "Produtor Tres", "comunidade": "Quiwia", "equipa": "Activista B", "tipo": "medida", "m2": 12000, "quem": "Tecnico Exemplo", "papel": "tecnico"}],
  "por_aprovar": [{"area_id": "PR4-1", "pr": "PR4", "area_n": 1, "produtor": "Produtor Quatro", "comunidade": "Quiwia", "equipa": "Activista B", "m2": 4000, "em": "2026-11-29T07:00:00Z", "quem": "Activista B"}]}
MB = [{"id": "m1", "data": "2026-11-27", "area_id": "PR1-1", "pr": "PR1", "area_n": 1, "produtor": "Produtor Um", "comunidade": "Senga", "equipa": "Activista A", "quem": "Tecnico Exemplo", "papel": "tecnico", "amostra": 30, "morbidas": 6, "vivas": 100, "instaladas": 120, "metodo": "W", "plantas_alvo": 30},
      {"id": "m2", "data": "2026-11-28", "area_id": "PR2-1", "pr": "PR2", "area_n": 1, "produtor": "Produtor Dois", "comunidade": "Senga", "equipa": "Activista A", "quem": "Tecnico Exemplo", "papel": "tecnico", "amostra": 20, "morbidas": 4, "vivas": 80, "instaladas": 90, "metodo": "X", "plantas_alvo": 20},
      {"id": "m3", "data": "2026-11-28", "area_id": "PR3-1", "pr": "PR3", "area_n": 1, "produtor": "Produtor Tres", "comunidade": "Quiwia", "equipa": "Activista B", "quem": "Supervisor Exemplo", "papel": "supervisor", "amostra": 25, "morbidas": 0, "vivas": 60, "instaladas": 60, "metodo": "Z", "plantas_alvo": 25}]
AC = [{"activista_id": "c", "data": "2026-11-30", "area_id": "PR2-1", "cavaroda": 0, "mulching": 0, "equipa": "Activista C"}, {"activista_id": "a", "data": "2026-11-28", "area_id": "PR1-1", "cavaroda": 50, "mulching": 40, "equipa": "Activista A"}, {"activista_id": "b", "data": "2026-11-28", "area_id": "PR3-1", "cavaroda": 30, "mulching": 30, "equipa": "Activista B"}]
REC = [{"area_id": "PR1-1", "estado": "validada", "pedido_em": "2026-11-20T08:00:00Z", "validada_em": "2026-11-27T08:00:00Z", "vivas": 90, "vivas_antes": 100, "mortas": 10}, {"area_id": "PR2-1", "estado": "por_encaminhar", "pedido_em": "2026-11-28T08:00:00Z"}]
Q = {"campos": 724, "vivas": 56078, "cavaroda": 14622, "mulching": 14467, "campos_cavaroda": 149, "concluidos": 15, "com_inventario": 1, "com_limite": 581, "por_aprovar": 0}
DSR = [{"id": "d1", "activista_id": "a", "data": "2026-11-30", "motivo": "material", "todo_dia": True}, {"id": "d2", "activista_id": "b", "data": "2026-11-20", "motivo": "tuk_tuk", "todo_dia": True}]
MN = {"por_comunidade": [{"comunidade": "Farol", "qf": True, "campos": 72, "plantas": 6213, "cavaroda": 1536, "mulching": 1536, "feitos": 16, "completos": 0, "em_curso": 6, "por_fazer": 50, "sem_plantas": 0},
  {"comunidade": "Olumbe", "qf": False, "campos": 393, "plantas": 29025, "cavaroda": 8365, "mulching": 8255, "feitos": 0, "completos": 32, "em_curso": 61, "por_fazer": 297, "sem_plantas": 3},
  {"comunidade": "Senga", "qf": False, "campos": 259, "plantas": 20840, "cavaroda": 4721, "mulching": 4676, "feitos": 0, "completos": 41, "em_curso": 6, "por_fazer": 207, "sem_plantas": 5}],
  "por_dia": [{"data": "2026-12-01", "campos": 90, "cavaroda": 8391, "mulching": 8249, "pessoas": 673}, {"data": "2026-12-02", "campos": 76, "cavaroda": 7297, "mulching": 7190, "pessoas": 428}]}

CM = [{"data": "2026-11-30", "comunidade": "Olumbe", "equipa": "Activista A", "campos": 30, "cavaroda": 3000, "mulching": 2900},
      {"data": "2026-11-30", "comunidade": "Senga", "equipa": "Activista B", "campos": 20, "cavaroda": 2000, "mulching": 2000},
      {"data": "2026-12-01", "comunidade": "Olumbe", "equipa": "Activista A", "campos": 40, "cavaroda": 4100, "mulching": 4000},
      {"data": "2026-12-01", "comunidade": "Senga", "equipa": "Activista C", "campos": 10, "cavaroda": 900, "mulching": 950},
      {"data": "2026-12-02", "comunidade": "Farol", "equipa": "Sem equipa", "campos": 5, "cavaroda": 300, "mulching": 300}]
ARGS = []
def mock(route):
    u = route.request.url; ok = lambda b: route.fulfill(status=200, content_type="application/json", body=json.dumps(b))
    if "/rpc/painel_manutencao_dia" in u: ARGS.append(json.loads(route.request.post_data or "{}")); return ok(CM)
    if "/rpc/painel_manutencao2" in u:
        a = json.loads(route.request.post_data or "{}")
        if a.get("p_de"):
            return ok({"de": a["p_de"], "ate": a["p_ate"], "por_dia": [], "por_comunidade": [{**c, "cavaroda": c["cavaroda"] // 2, "mulching": c["mulching"] // 2, "cav_per": 100, "mul_per": 90, "feitos_per": 1} for c in MN["por_comunidade"]]})
        return ok({**MN, "de": None, "ate": "2026-12-03", "por_comunidade": [{**c, "cav_per": 1000, "mul_per": 900, "feitos_per": 2} for c in MN["por_comunidade"]]})
    if "/rpc/painel_agro_progresso" in u: return ok(Q)
    if "/rpc/painel_resumo_periodo" in u:
        a = json.loads(route.request.post_data or "{}"); return ok({**D, "periodo": {"de": a.get("p_de"), "ate": a.get("p_ate")}})
    if "/rpc/painel_actividades" in u: return ok(AC)
    if "/auth/v1/token" in u: return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r", "user": {"id": "u", "aud": "authenticated", "role": "authenticated", "email": "g@rega-coco.example.com"}})
    if any(k in u for k in ["/rpc/painel_monitoria", "/rpc/painel_plantas_marcadas", "/rpc/painel_cumprimento", "/rpc/painel_manutencao", "/rpc/painel_medicoes", "/rpc/painel_sobrevivencia", "/rpc/painel_meta_causas", "/rpc/painel_dias_trabalho", "/rpc/painel_plantas_vivas"]): return ok(None)
    if "/rpc/" in u: return ok([])
    return ok({})
erros = []; falhas = []
def verif(c, t):
    print(("OK  " if c else "FALHA ") + t)
    if not c: falhas.append(t)
SHOT = os.environ.get("SHOT")
LARG = int(os.environ.get("LARG", "390"))
TOP = "[...document.querySelectorAll('#kpis-agro .kpi')].slice(0,2).map(k=>k.innerText.replace(/\\s+/g,' '))"
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": LARG, "height": 900}, device_scale_factor=2 if SHOT else 1)
    ctx.add_init_script(f"try{{localStorage.setItem('rega.lingua', '{LING}')}}catch(e){{}}")
    ctx.route("**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/*", lambda r: r.fulfill(path=f"{NM}/@supabase/supabase-js/dist/umd/" + r.request.url.split("/")[-1], content_type="application/javascript"))
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    ctx.route("**/fgzdqnvobgfzjetbbxcm.supabase.co/**", mock)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
    pg.goto("http://localhost:8898/painel.html?embutido=1"); pg.wait_for_selector("#l-entrar", state="visible")
    pg.fill("#l-user", "g"); pg.fill("#l-pin", "x"); pg.click("#l-entrar"); pg.wait_for_selector("#kpis-agro .kpi", state="visible"); pg.wait_for_timeout(2500)
    top = pg.evaluate(TOP); sec = pg.evaluate("[...document.querySelectorAll('#k-man .kpi')].slice(0,2).map(k=>k.innerText.replace(/\\s+/g,' '))")
    print(top, sec)
    n = lambda t: __import__('re').sub(r'\D', '', t.split(' ')[0] if False else t)
    verif(top[0].split()[-0] and ("26 %" in top[0] or "26%" in top[0]) and "14 622" in top[0].replace(" ", " ").replace(",", " ") , "1 topo cava-roda = 26 % · 14 622 de 56 078 (hoje)")
    verif(("26 %" in sec[0]) and ("14 622" in sec[0].replace(" ", " ").replace(",", " ")), "2 secção mostra o mesmo número")
    verif(all("+" not in t for t in top), "3 Tudo: sem «feitas no período» no topo")
    verif(ARGS and ARGS[0].get("p_de") is None, "4 Tudo: pede sem período (v323) " + str(ARGS[:1]))
    tag = pg.evaluate("document.querySelector('#s-act > .per-tag span')?.innerText")
    verif(tag and "30/11/2026" not in tag, "5 etiqueta da secção = a do painel (v323): " + str(tag))
    kact = pg.evaluate("[...document.querySelectorAll('#k-act .kpi')].map(k=>k.innerText.replace(/\\s+/g,' '))"); print(kact)
    verif(len(kact) == 3 and "10 300" in kact[0].replace(" ", " ").replace(",", " ") and "10 150" in kact[1].replace(" ", " ").replace(",", " "), "6 cartões do período = soma (10 300 / 10 150)")
    # Totais
    pg.evaluate("document.querySelector('#cm-modo [data-m=tot]').click()"); pg.wait_for_timeout(300)
    nb = pg.evaluate("document.querySelectorAll('#g-man-dia .marca-dados').length"); nl = pg.evaluate("document.querySelectorAll('#g-man-dia text.valor').length")
    verif(nb == 3 and nl == 3, f"7 Totais: 3 dias, 3 valores ({nb}/{nl})")
    lbl = pg.evaluate("[...document.querySelectorAll('#g-man-dia text.valor')].map(t=>t.textContent)"); print(lbl)
    verif(any(x.replace("\u202f", "").replace(",", "").replace(".", "").replace(" ", "").startswith("5000·4900") for x in lbl), "8 30/11: «5 000 · 4 900»")
    if SHOT: pg.locator("#s-act").screenshot(path=f"{SHOT}/v322_tot_{LING}.png")
    # Por comunidade
    pg.evaluate("document.querySelector('#cm-modo [data-m=com]').click()"); pg.wait_for_timeout(300)
    g = pg.evaluate("[...document.querySelectorAll('#g-man-dia .marca-dados')].map(x=>x.textContent)"); print(g)
    verif(len(g) == 3 and "Olumbe" in g[0], "9 Por comunidade: 3 barras, Olumbe primeiro")
    verif(pg.evaluate("document.querySelectorAll('#g-man-dia text.valor').length") == 3, "10 valor em cada barra")
    verif(not pg.evaluate("document.querySelector('#cm-escolha').hidden") and pg.evaluate("document.querySelectorAll('#cm-sel option').length") == 4, "11 lista para ver uma comunidade por dia")
    if SHOT: pg.locator("#s-act").screenshot(path=f"{SHOT}/v322_com_{LING}.png")
    pg.select_option("#cm-sel", "Senga"); pg.wait_for_timeout(300)
    nb = pg.evaluate("document.querySelectorAll('#g-man-dia .marca-dados').length")
    verif(nb == 2, f"12 Senga por dia: 2 dias ({nb})")
    # Por equipa
    pg.evaluate("document.querySelector('#cm-modo [data-m=eq]').click()"); pg.wait_for_timeout(300)
    g = pg.evaluate("[...document.querySelectorAll('#g-man-dia .marca-dados')].map(x=>x.textContent)"); print(g)
    verif(len(g) == 4 and "Activista A" in g[0], "13 Por equipa: 4 barras, Activista A primeiro")
    tab = pg.evaluate("document.querySelector('#t-man-dia').textContent"); verif("Activista A" in tab, "14 tabela por equipa")
    if SHOT: pg.locator("#s-act").screenshot(path=f"{SHOT}/v322_eq_{LING}.png")
    # Hoje: o topo mostra o que se fez no período
    pg.evaluate("document.querySelector('[data-p=hoje]')?.click()"); pg.wait_for_timeout(2500)
    top = pg.evaluate(TOP); print(top)
    verif(all("+300" in t.replace("\u202f","").replace(" ", "") or "+270" in t.replace("\u202f","").replace(" ", "") for t in top), "15 com período: «+N feitas no período» no topo (300 / 270)")
    verif(("13 %" in top[0]), "16 v323: o número muda com o período (13 %)")
    sec = pg.evaluate("[...document.querySelectorAll('#k-man .kpi')].slice(0,2).map(k=>k.innerText.replace(/\\s+/g,' '))"); print(sec)
    verif("13 %" in sec[0] and "+300" in sec[0].replace("\u202f","").replace(" ", ""), "16b a secção mostra os mesmos números do topo")
    verif(ARGS and ARGS[-1].get("p_de") and ARGS[-1]["p_de"] == ARGS[-1]["p_ate"], "16c o gráfico pede o período escolhido " + str(ARGS[-1:]))
    # rega (histórico): valor em todas as colunas
    pg.evaluate("document.querySelector('#abas-p [data-a=rega]').click()"); pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('[data-p=tudo]')?.click()"); pg.wait_for_timeout(2500)
    pg.evaluate("document.querySelector('#abas-p [data-a=rega]').click()"); pg.wait_for_timeout(500)
    nb = pg.evaluate("document.querySelectorAll('#g-dia .marca-dados').length"); nl = pg.evaluate("document.querySelectorAll('#g-dia text.valor').length")
    rot = pg.evaluate("[...document.querySelectorAll('#g-dia text.valor')].some(t=>(t.getAttribute('transform')||'').includes('rotate'))")
    verif(nb == 30 and nl == 30, f"17 gráfico da rega: valor nas 30 colunas ({nb}/{nl}); deitado={rot}")
    if SHOT: pg.locator("#g-dia").screenshot(path=f"{SHOT}/v322_rega_{LING}.png")
    verif(not erros, "sem erros JS " + str(erros[:2]))
    b.close()
srv.kill()
print("FALHAS:", falhas if falhas else "nenhuma"); sys.exit(1 if falhas else 0)
