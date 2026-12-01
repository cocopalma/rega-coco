# v302 (01/12/2026, Valdo: «Trata disto»): passo C. Todas as filas guardam o que o servidor recusa (queimada recusada fica marcada),
# uma fotografia recusada (403) não pára o envio, um erro passageiro (500) pára; o telefone envia o estado ao servidor. LING=en / sw.
import json, subprocess, time, sys, os, datetime
from playwright.sync_api import sync_playwright
NM = os.environ.get("NM", "/home/claude/rega-test/node_modules")
APP = os.environ.get("APP", "/home/claude/rega-coco")
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8865", "--directory", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
ACT = "11111111-1111-1111-1111-111111111111"; HOJE = datetime.date.today().isoformat()
areas = [{"id": f"PR{i}-1", "pr": f"PR{i}", "area_n": 1, "comunidade": "Farol", "produtor": f"Produtor {i}", "instaladas": 70, "vivas": 70, "latitude": -10.6835, "longitude": 40.6340 + i / 1000, "activista_id": ACT, "activista_proposto": None} for i in (1, 2, 3)]

st = {"queim": 400, "foto_a1": 403, "estado": []}; erros = []
def mock(route):
    r = route.request; u = r.url
    ok = lambda b, s=200: route.fulfill(status=s, content_type="application/json", body=json.dumps(b))
    if "/auth/v1/token" in u: return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r", "user": {"id": "u-tec", "aud": "authenticated", "role": "authenticated", "email": "t@rega-coco.example.com"}})
    if "/rest/v1/perfis" in u: return ok({"id": "u-tec", "nome": "Tecnico Um", "papel": "tecnico", "activista_id": None})
    if "/rest/v1/activistas" in u: return ok([{"id": ACT, "nome": "Activista Um", "comunidade_principal": "Farol", "equipa_tamanho": 3, "activo": True, "tecnico": "Tecnico Um"}])
    if "/rest/v1/areas" in u: return ok(areas)
    if "/storage/v1/object/" in u and r.method in ("POST", "PUT"):
        if "acomp-a1" in u:
            s = st["foto_a1"]
            if s != 200: return ok({"statusCode": str(s), "error": "x", "message": "new row violates row-level security policy" if s == 403 else "Internal error"}, s)
        return ok({"Key": u.split("/object/")[1]})
    if "/rpc/gravar_queimada2" in u:
        if st["queim"] != 200: return ok({"code": "P0001", "details": None, "hint": None, "message": "Campo não encontrado"}, 400)
        return ok(None)
    if "/rpc/gravar_acompanhamento" in u: return ok({"id": "x"})
    if "/rpc/gravar_estado_telefone" in u: st["estado"].append(json.loads(r.post_data)["p"]); return ok(None)
    if "/rpc/meus_activistas" in u: return ok([ACT])
    if "/rpc/" in u: return ok([])
    if "/rest/v1/" in u: return ok([])
    return ok({})
falhas = []
def verif(c, txt):
    print(("OK  " if c else "FALHA ") + txt)
    if not c: falhas.append(txt)
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 390, "height": 844}, permissions=["geolocation"], geolocation={"latitude": -10.6836, "longitude": 40.6341, "accuracy": 5})
    LING = os.environ.get("LING", "pt")
    if LING != "pt": ctx.add_init_script(f"try{{localStorage.setItem('rega.lingua', '{LING}')}}catch(e){{}}")
    ctx.route("**/unpkg.com/leaflet@1.9.4/dist/leaflet.js", lambda r: r.fulfill(path=f"{NM}/leaflet/dist/leaflet.js", content_type="application/javascript"))
    ctx.route("**/unpkg.com/leaflet@1.9.4/dist/leaflet.css", lambda r: r.fulfill(path=f"{NM}/leaflet/dist/leaflet.css", content_type="text/css"))
    ctx.route("**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/*", lambda r: r.fulfill(path=f"{NM}/@supabase/supabase-js/dist/umd/" + r.request.url.split("/")[-1], content_type="application/javascript"))
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    ctx.route("**/*.tile.openstreetmap.org/**", lambda r: r.fulfill(status=204, body=""))
    ctx.route("**/fgzdqnvobgfzjetbbxcm.supabase.co/**", mock)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: erros.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.goto("http://localhost:8865/"); pg.wait_for_selector("#l-entrar", state="visible")
    pg.fill("#l-user", "tec"); pg.fill("#l-pin", "segredo12"); pg.click("#l-entrar"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(1500)
    BLOB = "(() => new Promise((r) => { const c = document.createElement('canvas'); c.width = 8; c.height = 8; c.toBlob(r, 'image/jpeg', .8); }))()"
    pg.evaluate("""async () => { const b = await %s, h = hojeISO(), em = new Date().toISOString();
      await FOTOS.guardar('acomp-a1', b); await FOTOS.guardar('acomp-a2', b);
      LS.set('filaQueim', [{ id: 'q1', area_id: 'PR1-1', data: h, observacao: 'x', plantas_afectadas: 0 }]);
      LS.set('filaAcomp', [{ id: 'a1', area_id: 'PR1-1', feito_em: em, actividade: 'cavaroda' }, { id: 'a2', area_id: 'PR2-1', feito_em: em, actividade: 'cavaroda' }]);
      LS.del('estadoTelEnv'); actSync(); }""" % BLOB)
    pg.evaluate("sincronizar(true)"); pg.wait_for_timeout(3000)
    q = pg.evaluate("LS.get('filaQueim', []).map(x => [x.id, x._recusa && x._recusa.codigo])")
    a = pg.evaluate("LS.get('filaAcomp', []).map(x => [x.id, x._recusa && x._recusa.codigo])")
    verif(q == [["q1", "P0001"]], "1 queimada recusada fica no telefone, marcada " + str(q))
    verif(a == [["a1", "FOTO403"]], "2 fotografia recusada (403) marcada; o acompanhamento seguinte foi enviado " + str(a))
    verif(len(st["estado"]) >= 1 and st["estado"][-1]["recusados"] == 2 and len(st["estado"][-1]["recusas"]) == 2, "3 estado do telefone enviado (2 recusados) " + str(st["estado"][-1:])[:300])
    verif("recusa" in pg.get_attribute("#h-sync", "class"), "4 botão do topo vermelho")
    pg.evaluate("ecraPorEnviar()"); pg.wait_for_timeout(400); t = pg.inner_text("#pe-lista")
    nomes = {"pt": ("Queimada", "Acompanhamento"), "en": ("Burnt", "Follow-up visit"), "sw": ("Limeungua", "Ufuatiliaji")}[LING]
    verif(nomes[0] in t and nomes[1] in t, "5 «Registos por enviar» mostra a queimada e o acompanhamento " + t[:200].replace("\n", " | "))
    pg.evaluate("fecharFolha()")
    # erro passageiro (500) na fotografia pára o envio; a queimada já é aceite
    st["queim"] = 200; st["foto_a1"] = 500
    pg.evaluate("sincronizar(true)"); pg.wait_for_timeout(3000)
    q = pg.evaluate("LS.get('filaQueim', []).length"); a = pg.evaluate("LS.get('filaAcomp', []).map(x => x.id)")
    verif(q == 0 and a == ["a1"], "6 queimada aceite sai; fotografia com erro 500 fica (pára, sem a dar como recusa nova) " + str(a))
    st["foto_a1"] = 200; pg.evaluate("sincronizar(true)"); pg.wait_for_timeout(3000)
    verif(pg.evaluate("LS.get('filaAcomp', []).length") == 0 and st["estado"][-1]["recusados"] == 0, "7 tudo enviado; estado com 0 recusados")
    h = pg.evaluate("""linhasTelefones([{ nome: 'Activista Um', equipa: 'Activista Um', recusados: 2, desde: new Date().toISOString(), versao: '301', recusas: [{ fila: 'Plantio', msg: 'Campo não encontrado' }] }])""")
    verif("Activista Um" in h and "Campo não encontrado" in h, "8 linhas dos telefones (O meu dia / Equipa de campo)")
    g = pg.evaluate("""htmlEquipaCampo({ dia: hojeISO(), agora: hojeISO() + 'T10:00', pessoas: [], telefones: [{ nome: 'Activista Um', recusados: 2, desde: new Date().toISOString(), recusas: [] }] })""")
    verif('id="eq-tel"' in g, "9 Gestão › Equipa de campo: bloco dos telefones")
    verif(not erros, "sem erros JS " + str(erros[:2]))
    b.close()
srv.kill()
print("FALHAS:", falhas if falhas else "nenhuma"); sys.exit(1 if falhas else 0)
