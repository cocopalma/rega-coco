# v369 (10/12/2026, Valdo): «Invalid Date» na coluna «Registado» das validações preliminares por aprovar e na tabela das ligações.
# v368 (10/12/2026, Valdo): os 4 critérios no cartão «Validados sem os 4 critérios».
# v361 (09/12/2026, Valdo): resumo por comunidade das validações 2027 (validados NAVUNA, condicionais e não validados na app, total, % da lista). LING=en / sw.
import json, subprocess, time, sys, os
from playwright.sync_api import sync_playwright
NM = "/home/claude/rega-test/node_modules"; LING = os.environ.get("LING", "pt")
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8873", "--directory", "/home/claude/rega-coco"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
D = {"gerado_em": "2026-12-07T19:00:00Z", "periodo": {"de": None, "ate": None}, "inicio": "2026-10-24", "fim": "2026-12-07", "universo": {"areas": 1900, "vivas": 186000},
     "areas_regadas": 0, "vivas_regadas": 0, "plantas_regadas_total": 0, "pessoas_dia_total": 0, "registos": 0, "por_dia": [], "por_comunidade": [], "por_equipa": [], "constrangimentos": {}, "chegadas_agua": []}
VC = {"de": "2026-12-06", "ate": "2026-12-07", "meta_dia": 5, "dias": 2, "prazo_condicional": "2027-01-15", "lista": {"total": 180, "fase1": 176, "decididos": 5, "validado": 3, "validado_sem_criterios": 1, "condicional": 2, "nao_validado": 0, "condicional_vencido": 0, "por_visitar_7d": 0},
      "por_comunidade": [{"comunidade": "Namanengo", "prioritaria": True, "total": 29, "fase1": 29, "validado": 6, "validado_sem_criterios": 4, "condicional": 3, "nao_validado": 1}, {"comunidade": "Farol", "prioritaria": True, "total": 9, "fase1": 9, "validado": 2, "validado_sem_criterios": 0, "condicional": 0, "nao_validado": 0}], "pessoas": [], "aprovadores": [], "por_aprovar": [{"id": "a", "nome": "Produtor A", "quem": "Activista A", "horas": 1.3, "feito_em": "2026-12-10T10:30:34.978+00:00", "comunidade": "Mondlane", "candidato_id": "Pr1"}], "semanas": []}
MU = {"meta": 150000, "plantas_ha": 140, "validados": 3, "com_area": 2, "area_m2": 50000, "mudas": 700,
      "por_comunidade": [{"comunidade": "Namanengo", "validados": 3, "com_area": 2, "area_m2": 50000, "mudas": 700}], "por_pessoa": [{"nome": "Manuel Exemplo", "validados": 3, "com_area": 2, "area_m2": 50000, "mudas": 700}]}
LG = {"total_a": 2, "total_b": 462, "tentativas": 3, "visitas": 4, "sem_telefone": 1, "tel_por_confirmar": 2,
      "por_comunidade": [{"comunidade": "Olumbe", "lista": 119, "ligados": 10, "atendidos": 6, "querem": 4, "prioritarios": 3, "visitas": 2}, {"comunidade": "Mondlane", "lista": 14, "ligados": 2, "atendidos": 1, "querem": 1, "prioritarios": 0, "visitas": 0}],
      "por_dia": [{"dia": "2026-12-07", "lista": "interesse", "ligacoes": 12, "produtores": 12, "atendidas": 7, "sem_resposta": 4, "numero_errado": 1, "limpos": 0, "interessados": 5, "prioritarios": 3}],
      "registos": [{"feita_em": "2026-12-07T08:00:00Z", "lista": "interesse", "alvo": "Pr1", "nome": "Produtor Exemplo", "comunidade": "Olumbe", "contacto": "produtor", "respostas": {"quer": "sim", "agua": "perto", "area_ha": "2", "cuida": "sim"}, "proxima": None, "candidato": "Pr1", "quem": "Janisse Exemplo"}]}
def mock(route):
    u = route.request.url; ok = lambda b: route.fulfill(status=200, content_type="application/json", body=json.dumps(b))
    if "/rpc/painel_resumo_periodo" in u: return ok(D)
    if "/rpc/painel_candidatos_mudas" in u: return ok(MU)
    if "/rpc/painel_candidatos" in u: return ok(VC)
    if "/rpc/painel_ligacoes" in u: return ok(LG)
    if "/auth/v1/token" in u: return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r", "user": {"id": "u", "aud": "authenticated", "role": "authenticated", "email": "g@rega-coco.example.com"}})
    if "/rpc/" in u and ("painel_" in u): return ok(None)
    if "/rpc/" in u: return ok([])
    return ok({})
erros = []; falhas = []
def verif(c, t):
    print(("OK  " if c else "FALHA ") + t)
    if not c: falhas.append(t)
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 390, "height": 844})
    ctx.add_init_script(f"try{{localStorage.setItem('rega.lingua', '{LING}')}}catch(e){{}}")
    ctx.route("**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/*", lambda r: r.fulfill(path=f"{NM}/@supabase/supabase-js/dist/umd/" + r.request.url.split("/")[-1], content_type="application/javascript"))
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    ctx.route("**/fgzdqnvobgfzjetbbxcm.supabase.co/**", mock)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
    pg.goto("http://localhost:8873/painel.html?embutido=1"); pg.wait_for_selector("#l-entrar", state="visible")
    pg.fill("#l-user", "g"); pg.fill("#l-pin", "x"); pg.click("#l-entrar"); pg.wait_for_timeout(4000)
    t = pg.inner_text("#t-val-c")
    linhas = pg.locator("#t-val-c tbody tr")
    verif(linhas.count() == 3, "1 duas comunidades + total")
    l1 = linhas.nth(0).inner_text(); tot = linhas.nth(2).inner_text()
    verif("10" in l1 and ("34 %" in l1 or "34%" in l1), "2 Namanengo 10 com decisão, 34 % de 29: " + l1.replace("\t", " | "))
    verif("38" in tot and "12" in tot and ("32 %" in tot or "32%" in tot), "3 total 12 de 38 = 32 %: " + tot.replace("\t", " | "))
    ordem = pg.evaluate("(()=>{const s=document.querySelector('#s-val');const a=[...s.querySelectorAll('[id]')].map(e=>e.id);return a.indexOf('t-val-c')<a.indexOf('b-val-m')})()")
    verif(ordem, "4 resumo por comunidade logo a seguir aos cartões")
    if LING == "pt":
        verif("Validados (NAVUNA)" in t and "Condicionais (app)" in t and "% da lista" in t, "5 cabeçalhos")
    else:
        for x in ["Validados (NAVUNA)", "Condicionais (app)", "% da lista", "Resumo por comunidade"]:
            verif(x not in pg.inner_text("#s-val"), f"traduzido: «{x}»")
    cr = pg.locator("#s-val .crit4")
    verif(cr.count() == 1, "6 os 4 critérios no cartão")
    if cr.count():
        ct = cr.inner_text(); print("   ", ct.replace("\n", " | "))
        if LING == "pt": verif(all(x in ct for x in ["água", "limpo", "queimada", "DAP"]), "7 nomes dos critérios")
        else: verif("Campo limpo" not in ct and "Os 4 critérios" not in ct, "7 critérios traduzidos")
    ta = pg.inner_text("#t-val-a"); print("   ", ta.replace("\n", " | "))
    verif("Invalid" not in ta and "10/12/2026" in ta and "12:30" in ta, "8 data e hora de Maputo na validação preliminar")
    tl = pg.evaluate("(document.querySelector('#t-lig-r')||{}).textContent||''")
    verif("Invalid" not in tl and "07/12/2026" in tl, "9 data na tabela das ligações: " + tl[:80].replace("\n", " | "))
    pg.locator("#s-val").screenshot(path=f"/home/claude/rega-test/v369_painel_val_{LING}.png")
    print("erros JS:", erros)
    if erros: falhas.append("erros JS")
    b.close()
srv.terminate()
print("RESULTADO:", "PASSOU" if not falhas else f"FALHOU ({len(falhas)})")
