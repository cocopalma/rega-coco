# v279 (29/11/2026, Valdo: «Sim»): painel com os separadores «🌱 Agrotecnia» (por defeito) e «💧 Rega (histórico)»;
# medições da área dos campos, inventário de plantas mórbidas por técnico e recontagens na Agrotecnia. LING=en / sw.
import json, subprocess, time, sys, os
from playwright.sync_api import sync_playwright
NM = "/home/claude/rega-test/node_modules"; LING = os.environ.get("LING", "pt")
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8879", "--directory", "/home/claude/rega-coco"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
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
AC = [{"activista_id": "a", "data": "2026-11-28", "area_id": "PR1-1", "cavaroda": 50, "mulching": 40, "equipa": "Activista A"}, {"activista_id": "b", "data": "2026-11-28", "area_id": "PR3-1", "cavaroda": 30, "mulching": 30, "equipa": "Activista B"}]
REC = [{"area_id": "PR1-1", "estado": "validada", "pedido_em": "2026-11-20T08:00:00Z", "validada_em": "2026-11-27T08:00:00Z", "vivas": 90, "vivas_antes": 100, "mortas": 10}, {"area_id": "PR2-1", "estado": "por_encaminhar", "pedido_em": "2026-11-28T08:00:00Z"}]
def mock(route):
    u = route.request.url; ok = lambda b: route.fulfill(status=200, content_type="application/json", body=json.dumps(b))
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
T = {"pt": ("Medidas pelos activistas", "Por aprovar", "Tecnico Exemplo", "Inventários de plantas mórbidas"),
     "en": ("Measured by the activists", "Awaiting approval", "Tecnico Exemplo", "Weak plant inventories"),
     "sw": (None, None, "Tecnico Exemplo", None)}[LING]
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 390, "height": 844})
    ctx.add_init_script(f"try{{localStorage.setItem('rega.lingua', '{LING}')}}catch(e){{}}")
    ctx.route("**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/*", lambda r: r.fulfill(path=f"{NM}/@supabase/supabase-js/dist/umd/" + r.request.url.split("/")[-1], content_type="application/javascript"))
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    ctx.route("**/fgzdqnvobgfzjetbbxcm.supabase.co/**", mock)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
    pg.goto("http://localhost:8879/painel.html?embutido=1"); pg.wait_for_selector("#l-entrar", state="visible")
    pg.fill("#l-user", "g"); pg.fill("#l-pin", "x"); pg.click("#l-entrar"); pg.wait_for_selector("#kpis-agro .kpi", state="visible"); pg.wait_for_timeout(2500)
    verif(pg.is_visible("#g-agro") and not pg.is_visible("#g-rega") and not pg.is_visible("#kpis"), "1 abre no separador Agrotecnia")
    ka = pg.inner_text("#kpis-agro"); print(ka.replace("\n", " | ")[:400])
    verif("80" in ka and "70" in ka, "2 resumo: cava-roda 80 e mulching 70")
    verif(T[3] is None or T[3] in ka, "3 resumo com os inventários de mórbidas")
    ordem = pg.evaluate("[...document.querySelectorAll('#g-agro > section')].map(e=>e.id).join()"); print(ordem)
    verif(ordem.startswith("kpis-agro,s-plt,s-act") and "s-mar" in ordem and "s-rec" in ordem and "s-mrb" in ordem, "4 secções da Agrotecnia no separador")
    verif(pg.evaluate("!document.getElementById('s-pl') && !document.getElementById('s-med') && !document.getElementById('ocultas').innerText.trim()"), "4b sem o mapa das plantas nem as medições com a vara")
    verif(pg.evaluate("['s-meta','s-tuk','s-agu','s-mon','s-nunca','kpis'].every(id => document.getElementById(id) && document.getElementById('g-rega').contains(document.getElementById(id)))"), "5 secções da rega no histórico")
    verif(pg.is_visible("#s-mar"), "6 secção das medições da área visível")
    km = pg.inner_text("#k-mar"); print(km.replace("\n", " | "))
    verif(T[0] is None or T[0] in km, "7 cartão «medidas pelos activistas»")
    pes = pg.evaluate("[...document.querySelectorAll('#t-mar-pes tbody tr')].map(r=>[...r.cells].map(c=>c.innerText).join('|'))"); print(pes)
    verif(len(pes) == 2 and any(x.startswith("Tecnico Exemplo|") and "|1|0|1|" in x for x in pes), "8 por técnico: aprovadas 1, recusadas 0, medidas 1")
    verif(pg.locator("#t-mar-apr tbody tr").count() == 1, "9 uma medição por aprovar")
    tec = pg.evaluate("[...document.querySelectorAll('#t-mrb-tec tbody tr')].map(r=>[...r.cells].map(c=>c.innerText).join('|'))"); print(tec)
    verif(len(tec) == 2 and tec[0].startswith("Tecnico Exemplo|") and "|2|2|50|10|20 %" in tec[0], "10 mórbidas por técnico: 2 inventários, 50 observadas, 10 mórbidas, 20 %")
    verif(pg.is_visible("#s-rec"), "11 recontagens na Agrotecnia")
    pg.screenshot(path=f"/home/claude/rega-test/v279_painel_agro_{LING}.png", full_page=True)
    pg.click("#abas-p [data-a=rega]"); pg.wait_for_timeout(600)
    verif(pg.is_visible("#kpis") and not pg.is_visible("#g-agro"), "12 separador Rega (histórico) com os cartões da rega")
    pg.reload(); pg.wait_for_selector("#kpis .kpi", state="visible", timeout=15000); pg.wait_for_timeout(800)
    verif(pg.is_visible("#g-rega") and not pg.is_visible("#g-agro"), "13 o telefone lembra o separador")
    pg.screenshot(path=f"/home/claude/rega-test/v279_painel_rega_{LING}.png")
    if LING != "pt":
        t = pg.inner_text("#abas-p") + pg.evaluate("document.getElementById('g-agro').innerText")
        for x in ["Agrotecnia (histórico)", "Rega (histórico)", "Medições da área dos campos", "Por técnico e supervisor", "Medidas pelos activistas", "Por aprovar (hoje)", "Inventários de plantas mórbidas", "Dias de equipa sem actividade", "Campos concluídos"]:
            verif(x not in t, f"traduzido: «{x}»")
    print("erros JS:", erros)
    if erros: falhas.append("erros JS")
    b.close()
srv.terminate()
print("RESULTADO:", "PASSOU" if not falhas else f"FALHOU ({len(falhas)})")
