# v316 (02/12/2026): o estado do telefone leva a hora da sincronização que acabou de terminar (antes levava a anterior)
import json, subprocess, time, sys, os
from playwright.sync_api import sync_playwright
APP = "http://localhost:8916/"; NM = "/home/claude/rega-test/node_modules"
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8916", "--directory", "/home/claude/rega-coco"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
UID = "22222222-2222-2222-2222-222222222222"; enviados = []; falhas = []
def chk(c, m):
    print(("OK   " if c else "FALHA ") + m)
    if not c: falhas.append(m)
def mock(route):
    r = route.request; u = r.url
    ok = lambda b: route.fulfill(status=200, content_type="application/json", body=json.dumps(b))
    if "/auth/v1/token" in u: return ok({"access_token": "x.y.z", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "refresh_token": "r", "user": {"id": UID, "aud": "authenticated", "role": "authenticated", "email": "t@rega-coco.example.com"}})
    if "/rest/v1/perfis" in u: return ok({"id": UID, "nome": "Tec Teste", "papel": "tecnico", "activista_id": None})
    if "/rest/v1/areas" in u: return ok([{"id": "PR1-1", "pr": "PR1", "area_n": 1, "comunidade": "Farol", "produtor": "P", "instaladas": 50, "vivas": 50, "latitude": -10.7, "longitude": 40.5}])
    if "/rpc/gravar_estado_telefone" in u: enviados.append(json.loads(r.post_data)["p"]); return ok(None)
    return ok([]) if r.method == "GET" or "/rpc/" in u else ok({})
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 390, "height": 800})
    ctx.route("**/unpkg.com/leaflet@1.9.4/dist/leaflet.js", lambda r: r.fulfill(path=f"{NM}/leaflet/dist/leaflet.js", content_type="application/javascript"))
    ctx.route("**/unpkg.com/leaflet@1.9.4/dist/leaflet.css", lambda r: r.fulfill(path=f"{NM}/leaflet/dist/leaflet.css", content_type="text/css"))
    ctx.route("**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/*", lambda r: r.fulfill(path=f"{NM}/@supabase/supabase-js/dist/umd/" + r.request.url.split("/")[-1], content_type="application/javascript"))
    ctx.route("**/*.tile.openstreetmap.org/**", lambda r: r.fulfill(status=204, body=""))
    ctx.route("**/unpkg.com/leaflet-rotate**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=""))
    ctx.route("**/fgzdqnvobgfzjetbbxcm.supabase.co/**", mock)
    pg = ctx.new_page(); pg.add_init_script("window.__REGA_ON = false")
    pg.goto(APP); pg.wait_for_selector("#l-entrar", state="visible")
    pg.evaluate("modoEntrada('tecnico')"); pg.fill("#l-user", "t"); pg.fill("#l-senha", "abcdef1"); pg.click("#l-entrar")
    pg.wait_for_function("S.areas && S.areas.length", timeout=15000); pg.wait_for_timeout(2000)
    pg.evaluate("LS.set('ultimaSync', '2026-12-01T14:33:36.000Z'); LS.del('estadoTelEnv')"); enviados.clear()
    pg.evaluate("sincronizar(true)"); pg.wait_for_timeout(3000)
    u = pg.evaluate("LS.get('ultimaSync')")
    chk(bool(enviados), "1 o estado do telefone foi enviado")
    chk(enviados and enviados[-1].get("ultima_sync") == u and not u.startswith("2026-12-01"), f"2 leva a hora desta sincronização ({enviados[-1].get('ultima_sync') if enviados else None} = {u})")
    b.close()
srv.terminate(); print("FALHAS:", falhas if falhas else "nenhuma"); sys.exit(1 if falhas else 0)
