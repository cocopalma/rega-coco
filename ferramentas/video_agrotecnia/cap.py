# Capturas para os vídeos «Como funciona a app Agrotecnia» (activista; técnico e supervisor). Simulação: nada sai para o servidor.
# python3 cap.py  → /home/claude/rega-test/video/agro/cap/*.png (precisa de /home/claude/rega-test e das fotografias de exemplo em video/agro/fotos)
import os, sys
sys.argv = ["teste_v178.py"]
SRC = open("/home/claude/rega-test/teste_v178.py").read()
SRC = SRC.replace('k = dict(viewport={"width": 390, "height": 844}, permissions', 'k = dict(device_scale_factor=2, viewport={"width": 390, "height": 844}, permissions')
exec(SRC.split("with sync_playwright() as p:")[0].replace('"8858"', '"8931"').replace("localhost:8858", "localhost:8931"))
FT = "/home/claude/rega-test/video/agro/fotos/"; MAN, ENT, SAI, ACO = FT + "09 Manutencao.jpg", FT + "01 Entrada no campo.jpg", FT + "03 Saida do campo.jpg", FT + "11 Acompanhamento.jpg"
OUT = "/home/claude/rega-test/video/agro/cap/"; os.makedirs(OUT, exist_ok=True)
SO = set(sys.argv[1:])
import json
CX = {}
def caixa(pg, m):
    r = pg.evaluate("""(m) => { let e = null; try { e = document.querySelector(m); } catch {}
      if (!e) { const t = m.replace(/^txt:/, ''); const raiz = document.querySelector('#folha.on') ? '#folha.on' : 'body';
        const vis = (x) => { const b = x.getBoundingClientRect(); return x.offsetParent && b.height > 0 && b.bottom > 0 && b.top < innerHeight; };
        const cand = (q) => [...document.querySelectorAll(q)].filter(x => vis(x) && x.textContent.includes(t)).sort((a, b) => a.textContent.length - b.textContent.length)[0];
        e = cand(`${raiz} button, ${raiz} .chip, ${raiz} label, ${raiz} h2, ${raiz} summary, ${raiz} a`) || cand(`${raiz} *`); }
      if (!e) return null; const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; }""", m)
    return r
def cap(pg, n, sel=None, bloco="center", m=None):
    pg.wait_for_timeout(600)
    if sel:
        try:
            if sel.startswith("txt:"): pg.evaluate("([t, b]) => { const e = [...document.querySelectorAll('#folha *, #app *')].filter(x => x.offsetParent && x.children.length === 0 && x.textContent.includes(t))[0]; if (e) e.scrollIntoView({block: b}); }", [sel[4:], bloco])
            else: pg.locator(sel).first.evaluate(f"e => e.scrollIntoView({{block:'{bloco}'}})")
            pg.wait_for_timeout(300)
        except Exception as e: print("sem", sel)
    pg.evaluate("""(() => { document.querySelectorAll('.toast, #toast').forEach(t => t.remove());
      const f = document.getElementById('demo-faixa'); if (f) f.style.display = 'none';
      document.querySelectorAll('button, .msg, p').forEach(e => { if (/simulação\\)|Só na simulação/.test(e.textContent) && e.textContent.length < 400) e.style.display = 'none'; }); })()""")
    pg.wait_for_timeout(200)
    pg.screenshot(path=OUT + n + ".png"); CX[n] = [caixa(pg, x) for x in (m or [])]
    json.dump(CX, open(OUT + "caixas.json", "w"), indent=0); print("cap", n, CX[n])
def tenta(nome, f):
    try: f()
    except Exception as e: print("FALHOU", nome, str(e)[:300])
def blob(pg, var, f=MAN):
    import base64
    b64 = base64.b64encode(open(f, "rb").read()).decode()
    pg.evaluate(f"(async () => {{ const r = await fetch('data:image/jpeg;base64,{b64}'); {var} = await r.blob(); }})()"); pg.wait_for_timeout(300)
with sync_playwright() as p:
    b = p.chromium.launch(); PAPEL["v"] = "gestor"
    ctx, pg = contexto(b); pg.clock.install(time="2026-12-07T07:40:00+02:00"); pg.add_init_script("delete window.__HORA_TESTE;")
    # ecrãs de entrada
    pg.goto("http://localhost:8931/"); pg.wait_for_selector("#l-entrar", state="visible"); pg.wait_for_timeout(800)
    pg.evaluate("modoEntrada('activista')"); cap(pg, "a00_entrada", m=["txt:Activista", "#l-user", "#l-pin, .pin-caixas, input[inputmode=numeric]", "#l-entrar"])
    pg.evaluate("modoEntrada('tecnico')"); cap(pg, "t00_entrada", m=["txt:Supervisor", "#l-user", "#l-senha", "#l-entrar"])
    entrar(pg, "tecnico", "segredo12"); pg.wait_for_selector("#app", state="visible"); pg.wait_for_timeout(2500); pg.evaluate("fecharFolha(); escolherLingua('pt')"); pg.wait_for_timeout(800)
    # ---------- ACTIVISTA ----------
    demo(pg, "activista"); pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_timeout(2500)
    cap(pg, "a01_hoje", m=["txt:Registar"])
    def inicio():
        pg.locator("#hoje button", has_text="Registar").first.click(); pg.wait_for_timeout(800)
        pg.locator("#j-lista input").nth(0).check(); pg.locator("#j-lista input").nth(1).check(); cap(pg, "a02_quem_veio", m=["#j-lista label", "#folha-c button.btn"])
        pg.locator("#folha-c button.btn").first.click(); pg.wait_for_timeout(1500); pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_timeout(1500); cap(pg, "a03_hoje_depois", m=["txt:Pessoas hoje"])
    tenta("inicio", inicio)
    pg.evaluate("mudar('lista')"); pg.wait_for_timeout(1500); cap(pg, "a04_campos", m=["#f-rap", ".it, .item"])
    pg.evaluate("mudar('mapa')"); pg.wait_for_timeout(2500)
    tenta("mapa", lambda: (pg.evaluate("(() => { const a = S.areas.find(a => a.id === 'PR900101-1'); mapa.setView([a.latitude, a.longitude], 16); })()"), pg.wait_for_timeout(1500), cap(pg, "a05_mapa", m=["#ver-mapa", "txt:Eu", "txt:Legenda"])))
    id = "PR900102-1"
    pg.evaluate(f"DEMO.irPara('{id}')"); pg.wait_for_timeout(500); ficha(pg, id); cap(pg, "a06_ficha", "#b-act", m=["#b-act"])
    def cava():
        pg.click("#b-act"); pg.wait_for_selector("#fa-foto", state="attached", timeout=30000); cap(pg, "a07_foto_inicio", m=["txt:Início marcado", "txt:Tirar fotografia"])
        pg.set_input_files("#fa-foto", ENT); pg.wait_for_selector("#act-curso", timeout=15000); cap(pg, "a08_em_curso", "#act-curso")
        pg.locator("#act-curso + .cartao button.chip").nth(1).click(); pg.wait_for_timeout(300)
        pg.set_input_files("#fa-foto", MAN); pg.wait_for_selector("#act-curso", timeout=15000); cap(pg, "a09_durante", "#b-act-fim", m=["txt:Fotografia durante", "#b-act-fim"])
        pg.click("#b-act-fim"); pg.wait_for_selector("#af-ok")
        pg.fill("#af-cav", "110"); pg.fill("#af-mul", "90"); pg.dispatch_event("#af-mul", "input"); pg.wait_for_timeout(400)
        pg.locator("#af-dm .chip").first.click(); pg.set_input_files("#af-foto", SAI); pg.wait_for_timeout(1500)
        if not pg.input_value("#af-pess"): pg.fill("#af-pess", "3")
        cap(pg, "a10_fim", "#af-cav", "start", m=["#af-cav", "#af-mul"]); cap(pg, "a11_fim_motivo", "#af-dif", m=["#af-dif"]); cap(pg, "a11b_fim_gravar", "#af-ok", m=["#af-pess", "txt:Fotografia do fim", "#af-ok"])
        pg.click("#af-ok"); pg.wait_for_timeout(4000); cap(pg, "a12_ficha_depois", "#f-cav", m=["#f-cav"])
    tenta("cava", cava)
    tenta("dia sem actividade", lambda: (pg.evaluate("fecharFolha(); ecraDiaSemRega()"), pg.wait_for_timeout(800), cap(pg, "a13_dia_sem", "#folha h2", "start", m=["txt:Porque não houve"]), cap(pg, "a13b_dia_sem_fim", "#folha-c .btn", m=["txt:Fotografia (opcional)", "txt:Guardar"])))
    # hora limite
    def limite():
        pg.evaluate("sessionStorage.setItem('rega.demo.hora', '14:45')"); demo(pg, "activista"); pg.evaluate("fecharFolha()")
        pg.evaluate("DEMO.irPara('PR900103-1')"); ficha(pg, "PR900103-1"); cap(pg, "a14_depois_1430", m=["txt:depois das 14:30"])
        pg.evaluate("sessionStorage.removeItem('rega.demo.hora')"); demo(pg, "activista"); pg.evaluate("fecharFolha()")
    tenta("limite", limite)
    # validação 2027
    def cand():
        pg.evaluate("window.__sincOrig = window.__sincOrig || sincronizar; window.sincronizar = async () => {}; carregarCands(true).then(() => mudar('hoje'))"); pg.wait_for_timeout(2000)
        cap(pg, "a15_hoje_cand", "#hoje-cand", m=["#hoje-cand", "txt:Abrir a lista"])
        pg.evaluate("ecraCandidatos()"); pg.wait_for_timeout(800); cap(pg, "a16_lista_cand", m=[".cand-it"])
        pg.locator(".cand-it").first.click(); pg.wait_for_timeout(1200); cap(pg, "a17_ficha_cand", m=["txt:📝 Registo preliminar"])
        alvo = pg.evaluate("candsTodos().find((c) => document.querySelector('#folha h2').textContent.includes(c.nome)).id")
        POS = "(() => { const c = centroCampo(S.areas[0]); window.__POS = { lat: c[0], lon: c[1], prec: 4, t: Date.now() }; const d = 0.0004; window.__MED = { pts: [[c[1]-d, c[0]-d],[c[1]+d, c[0]-d],[c[1]+d, c[0]+d],[c[1]-d, c[0]+d]], m2: 7800, prec: 3 }; })()"
        pg.evaluate(POS)
        pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{alvo}', pos: window.__POS, med: window.__MED }}); ecraRegCand('{alvo}', '', rascLer('rascCand'))"); pg.wait_for_timeout(800)
        blob(pg, "window.__b", MAN); pg.evaluate("S.candFotos = [window.__b]; S.candMeta = [null]"); pg.evaluate(f"ecraRegCand('{alvo}', '', rascLer('rascCand'))"); pg.wait_for_timeout(800)
        pg.click("#rc-est .chip[data-v='condicional']"); pg.wait_for_timeout(300)
        if pg.locator("#rc-cnd").count(): pg.fill("#rc-cnd", "Limpar o campo até 31/01/2027")
        cap(pg, "a18_preliminar", m=["txt:Posição lida", "#rc-est", "#rc-cnd"]); cap(pg, "a18b_preliminar_fim", "#rc-ok", m=["txt:Polígono do campo", "txt:Fotografias (pelo menos", "#rc-ok"])
        pg.click("#rc-ok"); pg.wait_for_timeout(1000); pg.evaluate("enviarCand()"); pg.wait_for_timeout(1200)
        open(OUT + "alvo_cand.txt", "w").write(alvo)
    tenta("cand", cand)
    # medir a área (campo sem limite)
    def medir():
        pg.evaluate("fecharFolha(); DEMO.irPara('PR900105-1')"); ficha(pg, "PR900105-1"); cap(pg, "a19_ficha_sem_limite", m=["txt:Medir a área"])
        pg.evaluate("ecraMedir('PR900105-1')"); pg.wait_for_timeout(1500)
        pg.click("#md-ir"); pg.wait_for_timeout(18000); cap(pg, "a20_medir", m=["#md-area", "#md-ir", "#md-fim"])
        pg.click("#md-fim"); pg.wait_for_timeout(2500); cap(pg, "a20b_medir_fim")
        for bt in ["#md-gravar", "button:has-text('Gravar')", "button:has-text('Guardar')"]:
            if pg.locator(bt).count(): pg.locator(bt).first.click(); break
        pg.wait_for_timeout(2500); pg.evaluate("(window.__sincOrig || sincronizar)()"); pg.wait_for_timeout(2500); cap(pg, "a20c_medir_gravado")
    tenta("medir", medir)
    tenta("sugestao", lambda: (pg.evaluate("fecharFolha(); ecraSugestao()"), pg.wait_for_timeout(700), cap(pg, "a21_sugestao", m=["#h-sug, header button:nth-of-type(2)", "#folha textarea", "txt:Enviar a sugestão"])))
    # ---------- TÉCNICO ----------
    pg.clock.set_fixed_time("2026-12-07T09:20:00+02:00")
    demo(pg, "tecnico"); pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_timeout(4000)
    cap(pg, "t01_meudia", "#meu-dia", "start", m=["txt:Equipas sem actividade nem motivo", ".pm-nota", "txt:🔒 Fechar o dia"])
    def eqs():
        pg.evaluate("window.__TAR_ABERTAS = true; mudar('hoje')"); pg.wait_for_timeout(3000)
        cap(pg, "t02_equipas", "#meu-dia details[data-k=eq]", "start", m=["txt:Cava-roda 110", "txt:Registar o motivo"])
        cap(pg, "t03_fechar", "#md-fechar", m=["txt:🔒 Fechar o dia"])
        pg.evaluate("window.__TAR_ABERTAS = false; mudar('hoje')"); pg.wait_for_timeout(2000)
    tenta("equipas", eqs)
    tenta("motivo", lambda: (pg.evaluate("ecraDiaSemRega(S.visiveis ? [...S.visiveis][1] : undefined)"), pg.wait_for_timeout(1000), cap(pg, "t04_motivo", m=["txt:Porque não houve", "txt:Observação"])))
    tenta("periodo", lambda: (pg.evaluate("fecharFolha(); ecraPeriodoMD()"), pg.wait_for_timeout(2000), cap(pg, "t05_periodo", m=["txt:Esta semana", "txt:Plano de melhoria"])))
    tenta("anterior", lambda: (pg.evaluate("fecharFolha(); mudarDiaMD(-1)"), pg.wait_for_timeout(2500), cap(pg, "t06_dia_anterior", "#meu-dia", "start", m=["#meu-dia button", "txt:Voltar a hoje"]), pg.evaluate("verDiaMD(null)"), pg.wait_for_timeout(1500)))
    def candt():
        pg.evaluate("window.sincronizar = async () => {}; carregarCands(true).then(() => mudar('hoje'))"); pg.wait_for_timeout(2500)
        cap(pg, "t07_hoje_cand", "#hoje-cand", m=["txt:Visitados hoje", "txt:Abrir a lista"])
        alvo = open(OUT + "alvo_cand.txt").read().strip() if os.path.exists(OUT + "alvo_cand.txt") else pg.evaluate("candsTodos()[0].id")
        pg.evaluate("ecraCandidatos()"); pg.wait_for_timeout(800); cap(pg, "t08_lista_cand", m=["txt:Por visitar", "txt:Por aprovar", ".cand-it"])
        outro = pg.evaluate(f"candsTodos().find((c) => c.id !== '{alvo}').id")
        pg.evaluate(f"fichaCandidato('{outro}')"); pg.wait_for_timeout(1200); cap(pg, "t09_ficha_cand", m=["txt:Validado (medido", "txt:Condicional", "txt:Não validado"])
        POS = "(() => { const c = centroCampo(S.areas[0]); window.__POS = { lat: c[0], lon: c[1], prec: 4, t: Date.now() }; const d = 0.0004; window.__MED = { pts: [[c[1]-d, c[0]-d],[c[1]+d, c[0]-d],[c[1]+d, c[0]+d],[c[1]-d, c[0]+d]], m2: 7800, prec: 3 }; })()"
        pg.evaluate(POS); blob(pg, "window.__b", MAN); pg.evaluate("S.candFotos = [window.__b]; S.candMeta = [null]")
        pg.evaluate(f"rascGuardar('rascCand', {{ perfil: S.perfil.id, cid: '{outro}', estado: 'nao_validado', pos: window.__POS, med: window.__MED }}); ecraRegCand('{outro}', 'nao_validado', rascLer('rascCand'))"); pg.wait_for_timeout(800)
        pg.click("#rc-mot .chip[data-v='sem_agua']") if pg.locator("#rc-mot .chip[data-v='sem_agua']").count() else pg.locator("#rc-mot .chip").first.click()
        pg.wait_for_timeout(300); cap(pg, "t10_nao_validado", m=["txt:Posição lida", "#rc-mot"]); cap(pg, "t10b_nao_validado_fim", "#rc-ok", m=["txt:Polígono do campo", "txt:Fotografias (pelo menos", "#rc-ok"])
        pg.evaluate("fecharFolha()")
        pg.evaluate(f"fichaCandidato('{alvo}')"); pg.wait_for_timeout(1500); cap(pg, "t11_preliminar_por_aprovar", "#cd-hist", m=["txt:Registo preliminar do activista", "#cd-hist .btn"])
        if pg.locator("#cd-hist .btn", has_text="✓").count():
            pg.locator("#cd-hist .btn", has_text="✓").first.click(); pg.wait_for_timeout(500); pg.fill("#ac-mot", "Confirmei no campo com o produtor"); cap(pg, "t12_aprovar", m=["#ac-mot", "#ac-ok"])
        pg.evaluate("fecharFolha()")
    tenta("cand tec", candt)
    idt = "PR900102-1"
    tenta("ficha tec", lambda: (pg.evaluate(f"DEMO.irPara('{idt}')"), ficha(pg, idt), cap(pg, "t13_ficha"), cap(pg, "t13b_ficha_registar", ".fi-reg", m=["txt:Acompanhei a", "txt:Inventário de plantas", "txt:Fazer uma pergunta"])))
    def morb():
        pg.evaluate(f"ecraMorbidas('{idt}')"); pg.wait_for_timeout(1000)
        if pg.locator("#mb-metodo .chip").count(): pg.locator("#mb-metodo .chip").nth(1).click(); pg.wait_for_timeout(500)
        cap(pg, "t14_morbidas", "#mb-alvo", "start", m=["#mb-alvo", "#mb-metodo"]); cap(pg, "t14b_morbidas_fim", "#mb-ok" if pg.locator("#mb-ok").count() else "#folha-c button.btn")
    tenta("morbidas", morb)
    tenta("acomp", lambda: (pg.evaluate(f"fecharFolha(); ecraAcompanhar('{idt}')"), pg.wait_for_timeout(1000), cap(pg, "t15_acompanhar", m=["txt:Que actividade acompanhou", "txt:Fotografia da equipa"])))
    tenta("medicao por aprovar", lambda: (pg.evaluate("fecharFolha(); DEMO.irPara('PR900105-1')"), ficha(pg, "PR900105-1"), cap(pg, "t16_medicao_aprovar", "txt:por aprovar", m=["txt:Área medida pelo activista", "txt:Aprovar"])))
    tenta("concluir", lambda: (pg.evaluate(f"ecraConcluir('{idt}', 110, 120, 110, 90)"), pg.wait_for_timeout(800), cap(pg, "t17_concluir", m=["txt:Sobrevivência indicativa", "txt:Há 20 plantas", "txt:Concluir"])))
    def duv():
        pg.evaluate("fecharFolha(); mudar('hoje')"); pg.wait_for_timeout(2500)
        cap(pg, "t18_duvidas_cartao", "#hoje-duv", m=["#duv-nova"])
        pg.evaluate("ecraNovaDuvida()"); pg.wait_for_timeout(800)
        tx = pg.locator("#folha textarea:visible")
        if tx.count(): tx.first.fill("O produtor diz que vai limpar o campo em Janeiro. Fica condicional ou não validado?")
        if pg.locator("#folha .chip").count(): pg.locator("#folha .chip").first.click()
        cap(pg, "t19_duvida", m=["#folha .chip", "#folha textarea:not([style*=none])"])
    tenta("duvidas", duv)
    def he():
        pg.evaluate("sessionStorage.setItem('rega.demo.hora', '14:40')"); demo(pg, "tecnico"); pg.evaluate("fecharFolha(); window.__TAR_ABERTAS = true; mudar('hoje')"); pg.wait_for_timeout(3500)
        cap(pg, "t20_horas_extras", "#meu-dia .he-btn", m=["#meu-dia .he-btn"])
        pg.evaluate("sessionStorage.removeItem('rega.demo.hora'); window.__TAR_ABERTAS = false")
    tenta("horas extras", he)
    # área de expansão de exemplo (só no telefone desta captura)
    def exp():
        demo(pg, "tecnico"); pg.evaluate("fecharFolha()")
        pg.evaluate("""(() => { const c = centroCampo(S.areas.find(a => a.id === 'PR900101-1')); const P = [[c[1]-0.003, c[0]-0.003],[c[1]+0.004, c[0]-0.003],[c[1]+0.004, c[0]+0.004],[c[1]-0.003, c[0]+0.004],[c[1]-0.003, c[0]-0.003]];
          const A = { id: 'exp-exemplo', nome: 'Área de expansão · Exemplo Norte', ano: 2027, comunidade: 'Exemplo Norte', poligono: P, area_m2: 520000, nota: 'Área de exemplo para o vídeo.', estado: 'avaliacao', campos: [] };
          LS.set('expansao', [A]); S.expansao = [A]; })()""")
        pg.evaluate("mudar('mapa')"); pg.wait_for_timeout(1500)
        pg.evaluate("fichaExpansao('exp-exemplo')"); pg.wait_for_timeout(1200); cap(pg, "t21_expansao_ficha", m=["txt:Registar a avaliação", "txt:Registar trabalho na área"])
        pg.evaluate("ecraRegExp('exp-exemplo')"); pg.wait_for_timeout(2500); cap(pg, "t22_expansao_avaliacao", m=["txt:Está dentro", "txt:Limpeza da área"])
        pg.evaluate("fecharFolha(); ecraEvidExp('exp-exemplo')"); pg.wait_for_timeout(2500); cap(pg, "t23_expansao_trabalho", m=["txt:Trabalho feito", "txt:Fotografias (pelo menos"])
    tenta("expansao", exp)
    tenta("plano melhoria", lambda: (pg.evaluate("fecharFolha(); mudar('hoje')"), pg.wait_for_timeout(2500), cap(pg, "t24_nota", ".pm-nota")))
    print("ERROS JS:", erros or "nenhum"); b.close()
srv.terminate()
