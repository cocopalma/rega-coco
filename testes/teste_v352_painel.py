# v352 (07/12/2026): painel — mudas confirmadas na validação dos campos 2027 e ligações por comunidade. LING=en / sw.
import json, subprocess, time, sys, os
from playwright.sync_api import sync_playwright
NM = "/home/claude/rega-test/node_modules"; LING = os.environ.get("LING", "pt")
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8871", "--directory", "/home/claude/rega-coco"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
D = {"gerado_em": "2026-12-07T19:00:00Z", "periodo": {"de": None, "ate": None}, "inicio": "2026-10-24", "fim": "2026-12-07", "universo": {"areas": 1900, "vivas": 186000},
     "areas_regadas": 0, "vivas_regadas": 0, "plantas_regadas_total": 0, "pessoas_dia_total": 0, "registos": 0, "por_dia": [], "por_comunidade": [], "por_equipa": [], "constrangimentos": {}, "chegadas_agua": []}
VC = {"de": "2026-12-06", "ate": "2026-12-07", "meta_dia": 5, "dias": 2, "prazo_condicional": "2027-01-15", "lista": {"total": 180, "fase1": 176, "decididos": 5, "validado": 3, "condicional": 2, "nao_validado": 0, "condicional_vencido": 0, "por_visitar_7d": 0},
      "por_comunidade": [], "pessoas": [], "aprovadores": [], "por_aprovar": [], "semanas": []}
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
    pg.goto("http://localhost:8871/painel.html?embutido=1"); pg.wait_for_selector("#l-entrar", state="visible")
    pg.fill("#l-user", "g"); pg.fill("#l-pin", "x"); pg.click("#l-entrar"); pg.wait_for_timeout(4000)
    verif(pg.is_visible("#b-val-m"), "1 bloco das mudas confirmadas visível")
    k = pg.inner_text("#k-val-m").replace("\n", " ")
    verif("700" in k and "150" in k and ("0 %" in k or "0%" in k), "2 mudas 700 de 150 000: " + k[:120])
    verif(pg.locator("#t-val-mc tbody tr").count() == 1 and pg.locator("#t-val-mp tbody tr").count() == 1, "3 tabelas por comunidade e por pessoa")
    kl = pg.inner_text("#k-lig").replace("\n", " ")
    verif("4" in kl and "2" in kl, "4 cartões das visitas e números por confirmar")
    verif(pg.locator("#t-lig-c tbody tr").count() == 3, "5 tabela por comunidade com total")
    if LING == "pt":
        verif("Mudas confirmadas" in k and "à espera da área do NAVUNA" in k, "6 textos")
    else:
        for x in ["Mudas confirmadas", "à espera da área do NAVUNA", "Com o activista para visitar"]:
            verif(x not in pg.inner_text("#g-agro"), f"traduzido: «{x}»")
    pg.locator("#s-val").screenshot(path=f"/home/claude/rega-test/v352_painel_val_{LING}.png")
    pg.locator("#s-lig").screenshot(path=f"/home/claude/rega-test/v352_painel_lig_{LING}.png")
    print("erros JS:", erros)
    if erros: falhas.append("erros JS")
    b.close()
srv.terminate()
print("RESULTADO:", "PASSOU" if not falhas else f"FALHOU ({len(falhas)})")
