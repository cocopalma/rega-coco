# v314 (02/12/2026, Valdo; sugestão do Essumaila de 02/12: 71 campos de Maganja por atribuir, um a um):
# Campos › ⋯ › «👤 Atribuir vários campos a um activista»: escolher vários campos e passá-los ao mesmo activista.
# Supervisor: 2 campos sem activista → sem motivo; técnico: campo com activista → motivo obrigatório; activista não vê. LING=en / sw.
import json, subprocess, time, sys, os
LING = os.environ.get("LING", "pt")
from playwright.sync_api import sync_playwright
NM = "/home/claude/rega-test/node_modules"
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8899", "--directory", "/home/claude/rega-coco"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
ACT = "11111111-1111-1111-1111-111111111111"; ACT2 = "44444444-4444-4444-4444-444444444444"; UID = "22222222-2222-2222-2222-222222222222"
def A(i, lat, **k):
    b = {"id": f"PR{i}-1", "pr": f"PR{i}", "area_n": 1, "comunidade": "Maganja", "produtor": f"Produtor {i}", "instaladas": 50, "vivas": 40, "latitude": lat, "longitude": 40.6340, "activista_id": None, "activista_proposto": None}
    b.update(k); return b
areas = [A(1, -10.6835, activista_id=ACT), A(2, -10.6900), A(3, -10.6950), A(4, -10.6840, activista_id=ACT2)]
PAPEL = {"v": "supervisor"}; rec = []
def mock(route):
    r = route.request; u = r.url
    ok = lambda b, st=200: route.fulfill(status=st, content_type="application/json", body=json.dumps(b))
    if "/auth/v1/token" in u: return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r", "user": {"id": UID, "aud": "authenticated", "role": "authenticated", "email": "a@rega-coco.example.com"}})
    if "/rest/v1/perfis" in u: return ok({"id": UID, "nome": "Pessoa Teste", "papel": PAPEL["v"], "activista_id": ACT if PAPEL["v"] == "activista" else None})
    if "/rest/v1/activistas" in u: return ok([{"id": ACT, "nome": "Activista Um", "comunidade_principal": "Maganja", "tecnico": "Pessoa Teste", "supervisor": "Pessoa Teste", "activo": True},
                                              {"id": ACT2, "nome": "Activista Dois", "comunidade_principal": "Maganja", "tecnico": "Pessoa Teste", "supervisor": "Pessoa Teste", "activo": True}])
    if "/rest/v1/areas" in u: return ok(areas)
    if "/rpc/meus_activistas" in u: return ok([ACT, ACT2])
    if "/rpc/minhas_comunidades" in u: return ok(["Maganja"])
    if "/rpc/atribuir_area2" in u:
        d = json.loads(r.post_data); rec.append(d)
        for x in areas:
            if x["id"] == d["p_area"]: x["activista_id"] = d["p_activista"]
        return ok(None)
    return ok([])
erros = []; falhas = []
def chk(c, m):
    print(("OK   " if c else "FALHA ") + m)
    if not c: falhas.append(m)
def abrir(b, papel):
    PAPEL["v"] = papel
    ctx = b.new_context(viewport={"width": 390, "height": 844}, permissions=["geolocation"], geolocation={"latitude": -10.6836, "longitude": 40.6341, "accuracy": 5})
    ctx.add_init_script(f"try{{localStorage.setItem('rega.lingua', '{LING}')}}catch(e){{}}")
    ctx.route("**/unpkg.com/leaflet@1.9.4/dist/leaflet.js", lambda r: r.fulfill(path=f"{NM}/leaflet/dist/leaflet.js", content_type="application/javascript"))
    ctx.route("**/unpkg.com/leaflet@1.9.4/dist/leaflet.css", lambda r: r.fulfill(path=f"{NM}/leaflet/dist/leaflet.css", content_type="text/css"))
    ctx.route("**/unpkg.com/leaflet-rotate@0.2.8/**", lambda r: r.fulfill(path=f"{NM}/leaflet-rotate/dist/leaflet-rotate.js", content_type="application/javascript"))
    ctx.route("**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/*", lambda r: r.fulfill(path=f"{NM}/@supabase/supabase-js/dist/umd/" + r.request.url.split("/")[-1], content_type="application/javascript"))
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    ctx.route("**/*.tile.openstreetmap.org/**", lambda r: r.fulfill(status=204, body=""))
    ctx.route("**/fgzdqnvobgfzjetbbxcm.supabase.co/**", mock)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
    pg.on("dialog", lambda d: d.accept())
    pg.goto("http://localhost:8899/"); pg.wait_for_selector("#l-entrar", state="visible")
    if papel != "activista": pg.evaluate("modoEntrada('tecnico')"); pg.fill("#l-user", "sup"); pg.fill("#l-senha", "12345678")
    else: pg.fill("#l-user", "act"); pg.fill("#l-pin", "123456")
    pg.click("#l-entrar"); pg.wait_for_timeout(2500)
    if pg.is_visible("#j-pessoas"): pg.fill("#j-pessoas", "3"); pg.click("#folha.on .btn >> nth=0"); pg.wait_for_timeout(800)
    for _ in range(3):
        if pg.is_visible("#folha.on"): pg.evaluate("fecharFolha()"); pg.wait_for_timeout(200)
    return ctx, pg
txt = lambda pg, s="#folha-c": pg.inner_text(s).replace("\n", " | ")
T = {"pt": ("Atribuir vários campos a um activista", "Escolha o activista.", "Escreva o motivo.", "campos atribuídos a Activista Dois"),
     "en": ("Assign several fields to one activist", "Choose the activist.", "Write the reason.", "fields assigned to Activista Dois"),
     "sw": ("Mpangie mwanaharakati mmoja mashamba kadhaa", "Chagua mwanaharakati.", None, "yamepangiwa Activista Dois")}[LING]
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx, pg = abrir(b, "supervisor")
    pg.evaluate("mudar('lista')"); pg.wait_for_timeout(500)
    pg.click("#f-acc"); pg.wait_for_timeout(200)
    chk(pg.is_visible("#b-atr-varios") and T[0] in txt(pg, "#b-atr-varios"), "1 botão no menu ⋯: " + txt(pg, "#b-atr-varios"))
    pg.click("#b-atr-varios"); pg.wait_for_timeout(300)
    chk(pg.is_visible("#sel-atr") and not pg.is_visible("#sel-ret"), "2 barra de atribuir: " + txt(pg, "#sel-atr")[:120])
    pg.click("#lista .item[data-id='PR2-1']"); pg.click("#lista .item[data-id='PR3-1']"); pg.wait_for_timeout(300)
    chk(sorted(pg.evaluate("[...S.selRet]")) == ["PR2-1", "PR3-1"] and not pg.is_visible("#folha.on"), "3 dois campos escolhidos, a ficha não abre")
    pg.screenshot(path=f"/home/claude/rega-test/v314_lista{LING}.png", full_page=True)
    pg.click("#sel-atr-ok"); pg.wait_for_timeout(300)
    print("   ecrã:", txt(pg)[:300])
    pg.screenshot(path=f"/home/claude/rega-test/v314_ecra{LING}.png", full_page=True)
    pg.click("#ta-ok"); pg.wait_for_timeout(200)
    chk(T[1] in txt(pg, "#ta-msg"), "4 sem activista recusa: " + txt(pg, "#ta-msg"))
    pg.select_option("#ta-act", ACT2); pg.click("#ta-ok"); pg.wait_for_timeout(2500)
    chk(pg.evaluate("S.areas.filter(a=>a.activista_id==='%s').map(a=>a.id).sort()" % ACT2) == ["PR2-1", "PR3-1", "PR4-1"], "5 campos no telefone com o Activista Dois")
    chk(pg.evaluate("S.selRet") is None, "6 sai do modo de escolha")
    chk(sorted((x["p_area"], x["p_activista"], x["p_motivo"]) for x in rec) == [("PR2-1", ACT2, None), ("PR3-1", ACT2, None)], "7 servidor recebeu: " + str([(x["p_area"], x["p_motivo"]) for x in rec]))
    av = pg.evaluate("document.querySelector('.av-linha') ? 1 : 0")
    ctx.close(); rec.clear()
    # técnico: campo com activista → motivo obrigatório
    ctx, pg = abrir(b, "tecnico"); pg.evaluate("mudar('lista')"); pg.wait_for_timeout(500)
    pg.evaluate("atribuirVarios(true)"); pg.wait_for_timeout(200)
    pg.click("#lista .item[data-id='PR1-1']"); pg.click("#sel-atr-ok"); pg.wait_for_timeout(300)
    pg.select_option("#ta-act", ACT2); pg.click("#ta-ok"); pg.wait_for_timeout(200)
    chk("#ta-msg" and (T[2] is None or T[2] in txt(pg, "#ta-msg")) and not rec, "8 técnico sem motivo recusa: " + txt(pg, "#ta-msg"))
    pg.fill("#ta-motivo", "Activista Um sem bicicleta"); pg.click("#ta-ok"); pg.wait_for_timeout(2500)
    chk([(x["p_area"], x["p_motivo"]) for x in rec] == [("PR1-1", "Activista Um sem bicicleta")], "9 técnico com motivo enviado")
    # atalho nos avisos «por atribuir»
    pg.evaluate("S.areas.find(a=>a.id==='PR2-1').activista_id=null; desenharLista()"); pg.wait_for_timeout(200)
    pg.evaluate("ecraAvisosLista()"); pg.wait_for_timeout(200)
    chk(pg.is_visible("#av-atr-varios"), "10 atalho «Atribuir vários de uma vez» nos avisos")
    pg.click("#av-atr-varios"); pg.wait_for_timeout(300)
    chk(pg.is_visible("#sel-atr") and pg.evaluate("$('#f-sit').value") == "sem", "11 atalho abre a escolha com o filtro «sem activista»")
    pg.evaluate("$('#f-sit').value='';retirarVarios(true)"); pg.wait_for_timeout(200); pg.click("#lista .item[data-id='PR1-1']"); pg.wait_for_timeout(200)
    chk(pg.is_visible("#sel-ret") and not pg.is_visible("#sel-atr") and pg.evaluate("[...S.selRet]") == ["PR1-1"] and not pg.evaluate("S.selAtr"), "11b «Retirar vários» continua a funcionar")
    ctx.close()
    ctx, pg = abrir(b, "activista"); pg.evaluate("mudar('lista')"); pg.wait_for_timeout(400)
    chk(not pg.evaluate("podeAtribuirVarios()"), "12 activista não pode")
    ctx.close()
    chk(not erros, "ERROS JS: " + (str(erros) if erros else "nenhum")); b.close()
srv.terminate()
print("TUDO OK" if not falhas else f"{len(falhas)} FALHAS")
