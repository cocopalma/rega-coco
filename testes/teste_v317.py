# v317 (03/12/2026, Valdo): sai o cartão «Campos concluídos» do topo; «Total da manutenção por comunidade» com todas as comunidades (painel_manutencao2).
# LING=en / sw.
import json, subprocess, time, sys, os
from playwright.sync_api import sync_playwright
NM = "/home/claude/rega-test/node_modules"; LING = os.environ.get("LING", "pt")
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8882", "--directory", "/home/claude/rega-coco"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
D = {"gerado_em": "2026-11-29T12:00:00Z", "periodo": {"de": None, "ate": None}, "inicio": "2026-10-24", "fim": "2026-11-29", "universo": {"areas": 690, "vivas": 88000},
     "areas_regadas": 600, "vivas_regadas": 70000, "plantas_regadas_total": 90000, "pessoas_dia_total": 900, "registos": 1500, "por_dia": [], "por_comunidade": [], "por_equipa": [], "constrangimentos": {}, "chegadas_agua": []}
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
Q = {"campos": 691, "vivas": 88598, "cavaroda": 14230, "mulching": 13674, "campos_cavaroda": 149, "concluidos": 15, "com_inventario": 1, "com_limite": 581, "por_aprovar": 0}
DSR = [{"id": "d1", "activista_id": "a", "data": "2026-11-30", "motivo": "material", "todo_dia": True}, {"id": "d2", "activista_id": "b", "data": "2026-11-20", "motivo": "tuk_tuk", "todo_dia": True}]
MN = {"por_comunidade": [{"comunidade": "Farol", "qf": True, "campos": 72, "plantas": 6213, "cavaroda": 1536, "mulching": 1536, "feitos": 16, "completos": 0, "em_curso": 6, "por_fazer": 50, "sem_plantas": 0},
  {"comunidade": "Olumbe", "qf": False, "campos": 393, "plantas": 29025, "cavaroda": 8365, "mulching": 8255, "feitos": 0, "completos": 32, "em_curso": 61, "por_fazer": 297, "sem_plantas": 3},
  {"comunidade": "Senga", "qf": False, "campos": 259, "plantas": 20840, "cavaroda": 4721, "mulching": 4676, "feitos": 0, "completos": 41, "em_curso": 6, "por_fazer": 207, "sem_plantas": 5}],
  "por_dia": [{"data": "2026-12-01", "campos": 90, "cavaroda": 8391, "mulching": 8249, "pessoas": 673}, {"data": "2026-12-02", "campos": 76, "cavaroda": 7297, "mulching": 7190, "pessoas": 428}]}
def mock(route):
    u = route.request.url; ok = lambda b: route.fulfill(status=200, content_type="application/json", body=json.dumps(b))
    if "/rpc/painel_manutencao2" in u: return ok(MN)
    if "/rpc/painel_agro_progresso" in u: return ok(None if os.environ.get("NULO") else Q)
    if "/rpc/dias_sem_rega_lista" in u: return ok(DSR)
    if "/rpc/painel_resumo_periodo" in u: return ok(D)
    if "/rpc/painel_medicoes_area" in u: return ok(MA)
    if "/rpc/painel_morbidas" in u: return ok(MB)
    if "/rpc/painel_actividades" in u: return ok(AC)
    if "/rpc/recontagens_lista" in u: return ok(REC)
    if "/auth/v1/token" in u: return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r", "user": {"id": "u", "aud": "authenticated", "role": "authenticated", "email": "g@rega-coco.example.com"}})
    if any(k in u for k in ["/rpc/painel_monitoria", "/rpc/painel_plantas_marcadas", "/rpc/painel_cumprimento", "/rpc/painel_manutencao", "/rpc/painel_medicoes?", "/rpc/painel_medicoes\"", "/rpc/painel_sobrevivencia", "/rpc/painel_meta_causas"]): return ok(None)
    if "/rpc/" in u: return ok([])
    return ok({})
erros = []; falhas = []
def verif(c, t):
    print(("OK  " if c else "FALHA ") + t)
    if not c: falhas.append(t)
NULO = bool(os.environ.get("NULO"))
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 390, "height": 844})
    ctx.add_init_script(f"try{{localStorage.setItem('rega.lingua', '{LING}')}}catch(e){{}}")
    ctx.route("**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/*", lambda r: r.fulfill(path=f"{NM}/@supabase/supabase-js/dist/umd/" + r.request.url.split("/")[-1], content_type="application/javascript"))
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    ctx.route("**/fgzdqnvobgfzjetbbxcm.supabase.co/**", mock)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
    pg.goto("http://localhost:8882/painel.html?embutido=1"); pg.wait_for_selector("#l-entrar", state="visible")
    pg.fill("#l-user", "g"); pg.fill("#l-pin", "x"); pg.click("#l-entrar"); pg.wait_for_selector("#kpis-agro .kpi", state="visible"); pg.wait_for_timeout(2500)
    cards = pg.evaluate("[...document.querySelectorAll('#kpis-agro .kpi .rot')].map(k=>k.innerText)")
    print(cards)
    verif(not any(("concluídos" in c) or ("completed" in c.lower()) for c in cards), "1 topo: 6 cartões, sem «Campos concluídos»")
    pg.evaluate("window.__TODAS_SEC = true"); pg.evaluate("document.querySelector('#act-man').scrollIntoView()")
    verif(pg.is_visible("#act-man"), "2 secção do total por comunidade à vista")
    linhas = pg.evaluate("[...document.querySelectorAll('#t-man-com tbody tr')].map(r=>r.innerText.replace(/\\s+/g,' '))")
    print(linhas)
    verif(len(linhas) == 4 and "Olumbe" in linhas[1] and (("Total" in linhas[3]) or ("Jumla" in linhas[3])) and "724" in linhas[3], "3 tabela: 3 comunidades e a linha Total (724 campos)")
    k = pg.evaluate("[...document.querySelectorAll('#k-man .kpi')].map(k=>k.innerText.replace(/\\s+/g,' '))")
    print(k)
    verif(len(k) == 3 and "26 %" in k[0] and "26 %" in k[1] and "89" in k[2], "4 cartões: cava-roda 26%, mulching 26%, 89 campos com tudo feito")
    d = pg.evaluate("[...document.querySelectorAll('#t-man-dia tbody tr')].length")
    verif(True, "5 trabalho por dia: passou para «Quanto se fez no período» (teste_v322)")
    if LING == "pt": verif("Quanto está feito até ao fim do período" in pg.inner_text("#act-man"), "6 título (v323)")
    if LING == "en": verif("How much is done by the end of the period" in pg.inner_text("#act-man"), "6 inglês")
    if LING == "sw": verif("Kiasi kilichofanyika hadi mwisho wa kipindi" in pg.inner_text("#act-man"), "6 suaíli")
    pg.screenshot(path=os.environ.get("SHOT", "/tmp/claude-0/-home-claude/2a67f740-10a3-5b35-b093-4e5b7aa6e992/scratchpad/v317.png"), full_page=False)
    verif(not erros, "sem erros JS " + str(erros[:2]))
    b.close()
srv.kill()
print("FALHAS:", falhas if falhas else "nenhuma"); sys.exit(1 if falhas else 0)
