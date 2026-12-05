# v335 (05/12/2026, Valdo: «Preparação e plantio» juntos; «Dia (todas as etapas)» = soma das partes do dia) a partir do teste v334.
# v334 (05/12/2026, Valdo: metas por equipa por dia, 140 covas por campo; demarcação e abertura 3 campos, preparação e plantio 5) a partir do teste v333.
# v333 (04/12/2026, Valdo: «O relatório deve permitir visualizar os dados por comunidade e por equipa, também»): painel do plantio
# com Totais / Por comunidade / Por equipa, etapa a etapa, sequência das etapas por comunidade e % da meta (config plantio_metas). LING=en / sw.
import json, subprocess, time, sys, os
from playwright.sync_api import sync_playwright
NM = "/home/claude/rega-test/node_modules"; LING = os.environ.get("LING", "pt")
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8886", "--directory", "/home/claude/rega-coco"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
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
PT = {"campanha": 2027, "teste": False, "teste_ligado": True, "n_teste": 2, "campos": 3,
      "etapas": [{"etapa": "demarcacao", "quantidade": 150, "registos": 1, "pessoas_dia": 5, "campos": 1, "equipas": 1}, {"etapa": "preparacao", "quantidade": 100, "registos": 1, "pessoas_dia": 4, "campos": 1, "equipas": 1}],
      "insumos": {"covas": 100, "calcario_kg": 20, "superfosfato_kg": 30, "hidrogel_kg": 2}, "mudas": {"mudas": 160, "chegadas": 2, "tuktuk": 60, "camiao": 100, "tractor": 0, "viagens_tuktuk": 1, "viagens_camiao": 1, "viagens_tractor": 0},
      "por_dia": [{"data": "2026-12-01", "demarcacao": 150, "abertura": 0, "preparacao": 100, "plantio": 0, "mudas": 160, "pessoas_dia": 9}],
      "por_equipa": [{"equipa": "Activista A", "etapa": "demarcacao", "quantidade": 150, "pessoas_dia": 5, "registos": 1, "dias": 1}, {"equipa": "Activista A", "etapa": "preparacao", "quantidade": 100, "pessoas_dia": 4, "registos": 1, "dias": 1}],
      "por_campo": [{"area_id": "PR1-1", "produtor": "Produtor Um", "pr": "PR1", "area_n": 1, "comunidade": "Senga", "equipa": "Activista A", "demarcacao": 150, "abertura": 0, "preparacao": 100, "plantio": 0, "mudas": 160, "ultima": "2026-12-01"}],
      "registos": [{"data": "2026-12-01", "etapa": "demarcacao", "area_id": "PR1-1", "produtor": "Produtor Um", "pr": "PR1", "area_n": 1, "comunidade": "Senga", "equipa": "Activista A", "quem": "Activista A", "pessoas": 3, "quantidade": 90},
                   {"data": "2026-11-30", "etapa": "demarcacao", "area_id": "PR9-1", "produtor": "Produtor Nove", "pr": "PR9", "area_n": 1, "comunidade": "Quiwia", "equipa": "Activista B", "quem": "Activista B", "pessoas": 2, "quantidade": 60},
                   {"data": "2026-12-01", "etapa": "preparacao", "area_id": "PR1-1", "produtor": "Produtor Um", "pr": "PR1", "area_n": 1, "comunidade": "Senga", "equipa": "Activista A", "quem": "Activista A", "pessoas": 4, "quantidade": 100, "insumos": {"calcario_kg": 20, "superfosfato_kg": 30, "hidrogel_kg": 2}}]}
PTT = {**PT, "teste": True, "campos": 1, "etapas": [{"etapa": "demarcacao", "quantidade": 40, "registos": 1, "pessoas_dia": 3, "campos": 1, "equipas": 0}], "insumos": {"covas": 0}, "mudas": {"mudas": 30, "chegadas": 1, "camiao": 30, "viagens_camiao": 1},
       "por_dia": [], "por_equipa": [{"equipa": "", "etapa": "demarcacao", "quantidade": 40, "pessoas_dia": 3, "registos": 1, "dias": 1}], "por_campo": [], "registos": []}
VAZIO = os.environ.get("VAZIO")
def mock(route):
    u = route.request.url; ok = lambda b: route.fulfill(status=200, content_type="application/json", body=json.dumps(b))
    if "/rpc/painel_plantio" in u:
        t = json.loads(route.request.post_data or "{}").get("p_teste")
        if VAZIO: return ok({**PT, "campos": 0, "etapas": [], "por_dia": [], "por_equipa": [], "por_campo": [], "n_teste": 0})
        return ok(PTT if t else PT)
    if "/rpc/painel_resumo_periodo" in u: return ok(D)
    if "/rest/v1/config" in u and "plantio_metas" in u: return ok({"valor": {"demarcacao": 420, "abertura": 420, "preparacao": 700, "plantio": 700, "por": "equipa", "covas_campo": 140}})
    if "/auth/v1/token" in u: return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r", "user": {"id": "u", "aud": "authenticated", "role": "authenticated", "email": "g@rega-coco.example.com"}})
    if any(k in u for k in ["/rpc/painel_monitoria", "/rpc/painel_plantas_marcadas", "/rpc/painel_cumprimento", "/rpc/painel_manutencao", "/rpc/painel_medicoes", "/rpc/painel_sobrevivencia", "/rpc/painel_meta_causas", "/rpc/painel_agro_progresso"]): return ok(None)
    if "/rpc/" in u: return ok([])
    return ok({})
erros = []; falhas = []
def verif(c, t):
    print(("OK  " if c else "FALHA ") + t)
    if not c: falhas.append(t)
TXT = {"pt": ("Plantio", "Ver os registos de teste", "Registos de teste", "Ainda não há campos"), "en": ("Planting", "See the test records", "Test records", "There are no fields"), "sw": ("Upandaji", "Ona rekodi za majaribio", "Rekodi za majaribio", "Bado hakuna mashamba")}[LING]
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 390, "height": 844})
    ctx.add_init_script(f"try{{localStorage.setItem('rega.lingua', '{LING}')}}catch(e){{}}")
    ctx.route("**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/*", lambda r: r.fulfill(path=f"{NM}/@supabase/supabase-js/dist/umd/" + r.request.url.split("/")[-1], content_type="application/javascript"))
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    ctx.route("**/fgzdqnvobgfzjetbbxcm.supabase.co/**", mock)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
    pg.goto("http://localhost:8886/painel.html?embutido=1"); pg.wait_for_selector("#l-entrar", state="visible")
    pg.fill("#l-user", "g"); pg.fill("#l-pin", "x"); pg.click("#l-entrar"); pg.wait_for_selector("#kpis-agro", state="attached"); pg.wait_for_timeout(3500)
    verif(pg.is_visible("#plt-modo") and pg.locator("#plt-modo button").count() == 3 and pg.evaluate("[...document.querySelectorAll('#plt-et button')].map(b=>b.dataset.e)") == ["demarcacao", "abertura", "pp", "dia"], "1 botões Totais / Por comunidade / Por equipa e Demarcação, Abertura, Preparação e plantio, Dia")
    verif(pg.evaluate("PLT_ET") == "demarcacao" and pg.locator("#g-plt svg").count() == 1, "2 Totais: gráfico por dia da demarcação")
    verif("150" in pg.text_content("#t-plt-grp"), "3 tabela por dia: 150 covas marcadas a 01/12")
    pg.click("#plt-modo button[data-m=com]"); pg.wait_for_timeout(500)
    tg = pg.text_content("#t-plt-grp"); print(tg[:300])
    verif("Senga" in tg and "Quiwia" in tg and "90" in tg and "60" in tg, "4 por comunidade: Senga 90 e Quiwia 60")
    verif("21 %" in tg and "14 %" in tg, "5 % da meta por equipa: Senga 90 ÷ 420 = 21 %, Quiwia 60 ÷ 420 = 14 %")
    verif("18 %" in tg, "5b total: 150 ÷ (420 × 2 dias de equipa) = 18 %")
    opts = pg.evaluate("[...document.querySelectorAll('#plt-sel option')].map(o=>o.value)")
    verif("Quiwia" in opts, "6 «Ver por dia» com as comunidades")
    pg.select_option("#plt-sel", "Quiwia"); pg.wait_for_timeout(400)
    verif("60" in pg.text_content("#t-plt-grp") and "90" not in pg.text_content("#t-plt-grp"), "7 uma comunidade dia a dia: só Quiwia")
    pg.click("#plt-modo button[data-m=eq]"); pg.wait_for_timeout(400)
    te = pg.text_content("#t-plt-grp")
    verif("Activista A" in te and "Activista B" in te, "8 por equipa: as duas equipas")
    pg.click("#plt-et button[data-e=pp]"); pg.wait_for_timeout(400)
    te = pg.text_content("#t-plt-grp")
    verif("Activista A" in te and "Activista B" not in te and "100" in te and "14 %" in te, "9 preparação e plantio: só a equipa A com 100 (100 ÷ 700 = 14 %)")
    pg.click("#plt-et button[data-e=dia]"); pg.wait_for_timeout(400)
    te = pg.text_content("#t-plt-grp"); print(te[:300])
    verif("36 %" in te and "14 %" in te and "25 %" in te, "9b Dia: A = 90/420 + 100/700 = 36 %, B = 60/420 = 14 %, média 25 %")
    pg.click("#plt-modo button[data-m=tot]"); pg.wait_for_timeout(400)
    te = pg.text_content("#t-plt-grp"); print(te[:200])
    verif("36 %" in te and "14 %" in te, "9c Dia nos Totais: 01/12 36 % e 30/11 14 %")
    pg.click("#plt-et button[data-e=demarcacao]"); pg.wait_for_timeout(300); pg.click("#plt-modo button[data-m=eq]"); pg.wait_for_timeout(300)
    ts = pg.text_content("#t-plt-seq"); print(ts[:300])
    verif("Senga" in ts and "150" in ts and "100" in ts, "10 sequência das etapas por comunidade (Senga 150 → 100)")
    tq = pg.text_content("#t-plt-eq"); print(tq[:300])
    verif(("% da meta" in tq or LING != "pt") and "36 %" in tq, "11 tabela por equipa: demarcação 150 ÷ (420 × 1 dia) = 36 %")
    verif(LING != "pt" or "meta por equipa por dia" in pg.text_content("#d-plt-eq"), "11b nota «meta por equipa por dia»")
    pg.screenshot(path=f"/home/claude/rega-test/v335_painel_{LING}.png", full_page=True)
    pg.click("#b-plt-teste"); pg.wait_for_timeout(1500)
    verif(not pg.locator("#plt-per").evaluate("e=>e.hidden"), "12 registos de teste: o bloco do período aparece")
    verif(not erros, "sem erros JS " + str(erros[:2]))
    b.close()
srv.terminate()
print("FALHAS:", falhas) if falhas else print("TUDO OK")
