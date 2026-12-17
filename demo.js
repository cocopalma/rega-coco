/* Rega Coco — modo apresentação (v124, 28/10/2026, Valdo: "posso ter de apresentar o aplicativo a diferentes pessoas…
   seria importante que eu conseguisse mostrar [o que cada utilizador vê]").
   O gestor escolhe em Gestão uma função (activista, técnico, supervisor, oficial de M&E, M&E, director, cliente) e a app passa a
   mostrar os ecrãs dessa função com dados de exemplo. Nada chega ao servidor:
   - todos os pedidos ao Supabase são respondidos aqui, a partir de uma base de exemplo guardada no separador (sessionStorage);
   - o que a app guarda no telefone fica separado (localStorage com o prefixo "demo:", IndexedDB "rega-coco-demo");
   - a sessão verdadeira do gestor não é tocada: ao terminar, a app volta ao gestor.
   Os campos de exemplo ficam à volta do sítio onde o gestor estava ao começar, para a rega poder ser feita ao vivo. */
// Espaço cheio no aparelho (v168, 01/11/2026, Valdo viu «The quota has been exceeded»): o navegador dá ~5 MB a cada site,
// partilhados pela app e pelo painel. regaLibertar() apaga o que se pode voltar a descarregar: as cópias do painel guardadas
// para ver sem rede (todas, também as da apresentação) e, fora da apresentação, o que sobrou de uma apresentação que não foi
// terminada (prefixo "demo:"). Fica antes do modo apresentação, com as funções verdadeiras do navegador.
(function () {
  const SP = Storage.prototype, del = SP.removeItem, key = SP.key;
  window.regaLibertar = function () {
    let n = 0;
    try {
      const ls = window.localStorage, emDemo = (() => { try { return !!sessionStorage.getItem('rega.demo'); } catch { return false; } })(), ks = [];
      for (let i = 0; i < ls.length; i++) { const x = key.call(ls, i); if (!x) continue;
        if (x.startsWith('rega.painel.cache.') || x.startsWith('demo:rega.painel.cache.') || (!emDemo && x.startsWith('demo:'))) ks.push(x); }
      ks.forEach((x) => { try { del.call(ls, x); n++; } catch {} });
    } catch {}
    return n;
  };
})();
(function () {
  'use strict';
  let cfg = null;
  try { cfg = JSON.parse(sessionStorage.getItem('rega.demo') || 'null'); } catch {}
  if (!cfg || !cfg.papel) { window.DEMO = null; return; }

  // ---------- 1. o que a app guarda no telefone fica à parte ----------
  const PREF = 'demo:', MANTER = new Set(['rega.lingua']);
  const SP = Storage.prototype, real = { get: SP.getItem, set: SP.setItem, del: SP.removeItem, key: SP.key };
  const ehLocal = (st) => { try { return st === window.localStorage; } catch { return false; } };
  const k = (st, x) => (ehLocal(st) && !MANTER.has(String(x)) ? PREF + x : x);
  SP.getItem = function (x) { return real.get.call(this, k(this, x)); };
  SP.setItem = function (x, v) { return real.set.call(this, k(this, x), v); };
  SP.removeItem = function (x) { return real.del.call(this, k(this, x)); };
  const IDB = 'rega-coco-demo', op = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (n, v) { return op.call(this, n === 'rega-coco' ? IDB : n, v); };
  try { Object.defineProperty(Navigator.prototype, 'onLine', { get: () => true, configurable: true }); } catch {}
  // GPS simulado (v150, 30/10/2026, Valdo: "no modo de apresentação não importa onde eu vou estar"): a app recebe sempre a
  // posição do centro da base de exemplo (±4 m), venha ou não o GPS do telefone. A entrada no 1.º campo funciona em qualquer sala.
  // v156 (30/10/2026, Valdo, guião da apresentação de 02/11): a posição pode mudar para outro campo («🎬 Pôr-me neste campo») e,
  // ao medir a área, «anda» à volta do campo. Fica no separador (sessionStorage rega.demo.pos).
  let POS = null; try { POS = JSON.parse(sessionStorage.getItem('rega.demo.pos') || 'null'); } catch {}
  const posAct = () => POS || { lat: cfg.lat, lon: cfg.lon };
  const vigCb = new Map(); let nv = 0, andar = null;
  const fixo = () => ({ coords: { latitude: posAct().lat, longitude: posAct().lon, accuracy: 4, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() });
  const emitir = () => { const f = fixo(); vigCb.forEach((ok) => { try { ok(f); } catch {} }); };
  const porPos = (lat, lon) => { POS = { lat, lon }; try { sessionStorage.setItem('rega.demo.pos', JSON.stringify(POS)); } catch {} emitir(); };
  try {
    const vig = new Map();
    const geo = {
      getCurrentPosition(ok) { setTimeout(() => ok(fixo()), 200); },
      watchPosition(ok) { const id = ++nv; vigCb.set(id, ok); setTimeout(() => ok(fixo()), 200); vig.set(id, setInterval(() => ok(fixo()), 3000)); return id; },
      clearWatch(id) { clearInterval(vig.get(id)); vig.delete(id); vigCb.delete(id); },
    };
    Object.defineProperty(Navigator.prototype, 'geolocation', { get: () => geo, configurable: true });
  } catch {}

  function limparTelefone() {
    try { const ks = []; for (let i = 0; i < localStorage.length; i++) { const x = real.key.call(localStorage, i); if (x && x.startsWith(PREF)) ks.push(x); } ks.forEach((x) => real.del.call(localStorage, x)); } catch {}
    try { indexedDB.deleteDatabase(IDB); } catch {}
  }

  // ---------- 2. base de exemplo ----------
  const ID = (n) => 'd0000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const A1 = ID('a1'.charCodeAt(0) * 100 + 1), A2 = ID(9702), A3 = ID(9703);
  const U = { activista: ID(1), tecnico: ID(2), supervisor: ID(3), me: ID(4), oficial_me: ID(5), director: ID(6), cliente: ID(7), gestor: ID(8), ligacoes: ID(9) };
  const NOMES = { activista: 'Activista Exemplo', tecnico: 'Técnico Exemplo', supervisor: 'Supervisor Exemplo', me: 'M&E Exemplo', oficial_me: 'Oficial de M&E Exemplo', director: 'Director Exemplo', cliente: 'Cliente Exemplo', gestor: 'Gestor Exemplo', ligacoes: 'Ligações Exemplo' };
  const papel = cfg.papel, EU = U[papel] || U.director;
  // v170 (01/11/2026, Valdo: "não pode ter exemplo… tudo o que eu fizer na simulação afete a jusante"): por defeito a apresentação
  // começa do zero — só os campos, as equipas e as pessoas de exemplo, sem regas, queimadas, recontagens, monitorias, chuva,
  // dias sem rega, sugestões nem manutenção. «Recomeçar com exemplos» repõe a base com histórico (sessionStorage rega.demo.modo).
  let MODO = 'zero'; try { MODO = sessionStorage.getItem('rega.demo.modo') || 'zero'; } catch {}
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv-SE'); };
  const hora = (data, h, m) => { const [y, mo, d] = data.split('-').map(Number); return new Date(y, mo - 1, d, h, m).toISOString(); };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Math.random().toString(16).slice(2));

  function construir() {
    const lat0 = cfg.lat, lon0 = cfg.lon, ky = 110540, kx = 111320 * Math.cos(lat0 * Math.PI / 180);
    const p = (dx, dy) => [+(lat0 + dy / ky).toFixed(6), +(lon0 + dx / kx).toFixed(6)];
    // limite do campo: rectângulo de x0..x1, y0..y1 metros a partir do sítio do gestor
    const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => { const [la, lo] = p(x, y); return [lo, la]; });
    const C = (id, prod, com, act, x0, y0, x1, y1, inst, vivas, poli = true, extra = {}) => {
      const [la, lo] = p((x0 + x1) / 2, (y0 + y1) / 2);
      return { id, pr: id.split('-')[0], area_n: +id.split('-')[1], comunidade: com, zona: null, produtor: prod, instaladas: inst, vivas, latitude: la, longitude: lo,
        activista_id: act, activista_proposto: null, data_plantio: '2026-05-12', poligono: poli ? rect(x0, y0, x1, y1) : null, reactivada_em: null,
        area_m2: Math.round((x1 - x0) * (y1 - y0)), limites_abertos: false, poligono_proposto: null, area_m2_proposta: null, proposta_em: null,
        n_regas_origem: null, ultima_rega_origem: null, datas_rega_origem: null, plantas_regadas_origem: null, regas_origem_por_pr: false, activa: true, ...extra };
    };
    const N = 'Exemplo Norte', S = 'Exemplo Sul';
    const areas = [
      C('PR900101-1', 'Ana Exemplo', N, A1, -40, -40, 40, 40, 180, 165),          // o gestor está dentro deste campo
      C('PR900102-1', 'Bento Exemplo', N, A1, -30, 45, 40, 105, 120, 110),       // ao lado: dá para fazer a monitoria ao vivo
      C('PR900103-1', 'Carla Exemplo', N, A1, -280, 60, -200, 130, 150, 140),
      C('PR900104-1', 'Daniel Exemplo', N, A1, 60, -300, 120, -240, 90, 85),
      C('PR900104-2', 'Daniel Exemplo', N, A1, 140, -340, 185, -295, 70, 60),
      C('PR900105-1', 'Olga Exemplo', N, A1, 230, 80, 290, 140, 100, 95, false),   // v156: sem limite, a ~280 m: recusa pela distância e medir a área ao vivo
      C('PR900201-1', 'Elisa Exemplo', N, A2, 620, 490, 690, 560, 200, 180),
      C('PR900202-1', 'Fernando Exemplo', N, A2, 790, 400, 850, 460, 130, 125),
      C('PR900203-1', 'Graça Exemplo', N, A2, 680, 740, 735, 795, 110, 90, false,     // sem limite; v151: área medida pelo activista, por aprovar
        { poligono_proposto: rect(676, 736, 739, 801), area_m2_proposta: 63 * 65, proposta_em: hora(dia(1), 11, 20) }),
      C('PR900204-1', 'Hélio Exemplo', N, A2, 950, 620, 1015, 685, 160, 150),
      C('PR900301-1', 'Inês Exemplo', S, A3, -340, -1140, -265, -1065, 220, 200),
      C('PR900302-1', 'João Exemplo', S, A3, -550, -1280, -490, -1220, 140, 120),
      C('PR900303-1', 'Laura Exemplo', S, A3, -175, -1425, -125, -1375, 100, 95),
      C('PR900304-1', 'Manuel Exemplo', S, A3, -730, -1030, -675, -975, 120, 80),
      C('PR900401-1', 'Nádia Exemplo', N, null, 350, 250, 400, 300, 80, 80, true, { activista_proposto: 'Activista Exemplo' }),
      // v300: campos da campanha 2027 (plantio), ainda sem plantas
      C('PR900501-1', 'Paulo Exemplo', N, A1, -190, -150, -110, -70, null, null, true, { data_plantio: null, campanha: 2027 }),
      C('PR900502-1', 'Rosa Exemplo', N, A2, 560, 280, 640, 350, null, null, true, { data_plantio: null, campanha: 2027 }),
    ];
    const activistas = [
      { id: A1, nome: 'Activista Exemplo', comunidade_principal: N, tecnico: 'Técnico Exemplo', supervisor: 'Supervisor Exemplo', activo: true, equipa_tamanho: 6, sem_telefone: false },
      { id: A2, nome: 'Activista Dois', comunidade_principal: N, tecnico: 'Técnico Exemplo', supervisor: 'Supervisor Exemplo', activo: true, equipa_tamanho: 5, sem_telefone: false },
      { id: A3, nome: 'Activista Três', comunidade_principal: S, tecnico: 'Técnica Sul', supervisor: 'Supervisor Exemplo', activo: true, equipa_tamanho: 7, sem_telefone: false },
    ];
    const userAct = { [A1]: U.activista, [A2]: ID(9802), [A3]: ID(9803) };
    const registos = [], constr = [], jornadas = [];
    // regas de exemplo: [dias atrás, activista, campo, hora de entrada, minutos à espera da água, minutos a regar, plantas, pessoas, ronda, constrangimento]
    const R = [
      [3, A1, 'PR900103-1', 7, 25, 55, 140, 6, 1], [3, A1, 'PR900104-1', 9, 5, 40, 80, 6, 1],
      [1, A1, 'PR900102-1', 7, 15, 45, 110, 5, 1], [1, A1, 'PR900104-2', 8, 10, 30, 60, 5, 1],
      [2, A2, 'PR900201-1', 7, 40, 60, 180, 5, 1], [2, A2, 'PR900202-1', 9, 10, 50, 110, 5, 1, ['agua_acabou', 'A água do tuk-tuk acabou antes das últimas plantas.']],
      [1, A2, 'PR900203-1', 7, 20, 45, 90, 4, 1], [1, A2, 'PR900204-1', 9, 5, 12, 300, 4, 1],   // v156: 300 plantas num campo de 150: rega com ⚠️ para o técnico
      [3, A3, 'PR900301-1', 6, 10, 60, 200, 7, 1], [3, A3, 'PR900302-1', 8, 5, 45, 120, 7, 1],
      [1, A3, 'PR900303-1', 6, 15, 35, 95, 6, 1], [1, A3, 'PR900304-1', 7, 10, 30, 60, 6, 1, ['mudas_secas', 'Parte das plantas morreu na queimada.']],
    ];
    const cont = {};
    for (const [d, act, area, h0, esp, rega, plantas, pessoas, ronda, c] of R) {
      const data = dia(d), k2 = act + data; cont[k2] = (cont[k2] || 0); const m0 = cont[k2]; cont[k2] += 1;
      const e = new Date(hora(data, h0, 15 + m0 * 7)), ag = new Date(+e + esp * 6e4), s = new Date(+ag + rega * 6e4), id = uid(), a = areas.find((x) => x.id === area);
      registos.push({ id, area_id: area, activista_id: act, user_id: userAct[act], data, ronda, entrada_em: e.toISOString(), agua_em: ag.toISOString(), saida_em: s.toISOString(),
        plantas_regadas: plantas, pessoas, teste: false, gps_valido: true, alerta: null, motivo_alerta: null, entrada_lat: a.latitude, entrada_lon: a.longitude, saida_lat: a.latitude, saida_lon: a.longitude,
        foto_entrada: `demo/${id}-entrada.jpg`, foto_rega: `demo/${id}-rega.jpg`, foto_saida: `demo/${id}-saida.jpg`, foto_entrada_em: e.toISOString(), foto_rega_em: new Date(+ag + 6e5).toISOString(), foto_saida_em: s.toISOString(),
        observacao: null, plantas_originais: null, plantas_corrigidas_em: null });
      if (c) constr.push({ id: uid(), registo_id: id, tipo: c[0], descricao: c[1] });
      if (!jornadas.some((j) => j.activista_id === act && j.data === data)) jornadas.push({ id: uid(), activista_id: act, data, pessoas, inicio_em: e.toISOString() });
    }
    // uma rega de teste antiga do técnico e do supervisor (o Hoje deles não mostra o aviso "ainda não fez nenhuma rega de teste")
    for (const [quem, area] of [[U.tecnico, 'PR900102-1'], [U.supervisor, 'PR900301-1']]) { const data = dia(20), e = hora(data, 9, 0);
      registos.push({ id: uid(), area_id: area, activista_id: null, user_id: quem, data, ronda: null, entrada_em: e, agua_em: e, saida_em: hora(data, 9, 30), plantas_regadas: 20, pessoas: 1, teste: true, gps_valido: true }); }
    const OF = U.oficial_me;
    const queimadas = [{ id: uid(), area_id: 'PR900304-1', data: dia(2), observacao: 'Fogo vindo da machamba ao lado.', foto_path: 'demo/queimada.jpg', registada_por: U.tecnico, registada_em: hora(dia(2), 15, 0),
      plantas_afectadas: 40, plantas_mortas: 20, recontagem_em: null, vivas_recontadas: null, recontagem_obs: null }];
    const recontagens = [
      { id: uid(), area_id: 'PR900304-1', queimada_id: queimadas[0].id, motivo: `Queimada de ${dia(2).split('-').reverse().join('/')}`, estado: 'encaminhada', pedido_em: hora(dia(2), 15, 5), pedido_por: U.tecnico,
        oficial_id: OF, encaminhada_em: hora(dia(1), 9, 0), vivas: null, mortas: null },
      { id: uid(), area_id: 'PR900103-1', motivo: 'Muitas plantas secas na monitoria', estado: 'enviada', pedido_em: hora(dia(4), 10, 0), pedido_por: U.me, oficial_id: OF, encaminhada_em: hora(dia(3), 8, 0),
        vivas: 132, mortas: 8, navuna: true, contada_em: hora(dia(1), 10, 30), enviada_em: hora(dia(1), 12, 0), foto_path: 'demo/declaracao.jpg', foto_campo_path: 'demo/campo.jpg',
        lat: areas.find((x) => x.id === 'PR900103-1').latitude, lon: areas.find((x) => x.id === 'PR900103-1').longitude, precisao_m: 6 },
      { id: uid(), area_id: 'PR900201-1', motivo: 'O produtor diz que há mais plantas mortas', estado: 'por_encaminhar', pedido_em: hora(dia(1), 16, 0), pedido_por: U.tecnico, oficial_id: null },
      { id: uid(), area_id: 'PR900301-1', motivo: 'Confirmar as plantas vivas', estado: 'validada', pedido_em: hora(dia(8), 9, 0), pedido_por: U.me, oficial_id: OF, encaminhada_em: hora(dia(8), 10, 0),
        vivas: 200, mortas: 10, vivas_antes: 210, navuna: true, contada_em: hora(dia(7), 9, 0), enviada_em: hora(dia(7), 11, 0), validada_em: hora(dia(6), 8, 0),
        foto_path: 'demo/declaracao2.jpg', foto_campo_path: 'demo/campo2.jpg', lat: areas.find((x) => x.id === 'PR900301-1').latitude, lon: areas.find((x) => x.id === 'PR900301-1').longitude, precisao_m: 4 },
    ];
    const amostras = [
      { id: uid(), data_rega: dia(1), verificador_id: U.tecnico, papel: 'tecnico', area_id: 'PR900102-1', activista_id: A1, criado_em: hora(dia(1), 18, 0) },
      { id: uid(), data_rega: dia(1), verificador_id: U.supervisor, papel: 'supervisor', area_id: 'PR900203-1', activista_id: A2, criado_em: hora(dia(1), 18, 0) },
      { id: uid(), data_rega: dia(2), verificador_id: U.tecnico, papel: 'tecnico', area_id: 'PR900202-1', activista_id: A2, criado_em: hora(dia(2), 18, 0) },
      { id: uid(), data_rega: dia(3), verificador_id: U.supervisor, papel: 'supervisor', area_id: 'PR900302-1', activista_id: A3, criado_em: hora(dia(3), 18, 0) },
    ];
    const monitorias = [
      { amostra_id: amostras[2].id, area_id: 'PR900202-1', verificador_id: U.tecnico, feito_em: hora(dia(1), 9, 30), nota: 9, solo_regado: true, pct_humido: 90, plantas_obs: 20, humidas: 18, n_vivas: 19, n_secas: 1, n_mortas: 0 },
      { amostra_id: amostras[3].id, area_id: 'PR900302-1', verificador_id: U.supervisor, feito_em: hora(dia(2), 10, 0), nota: 6, solo_regado: false, pct_humido: 60, plantas_obs: 20, humidas: 12, n_vivas: 17, n_secas: 2, n_mortas: 1 },
    ];
    const chuva = [
      { data: dia(3), comunidade: N, zona: null, mm: 12.5, activista: 'Activista Exemplo', lida_em: hora(dia(3), 7, 0), foto: 'demo/chuva1.jpg' },
      { data: dia(1), comunidade: S, zona: null, mm: 4, activista: 'Activista Três', lida_em: hora(dia(1), 6, 50), foto: 'demo/chuva2.jpg' },
    ];
    const dsr = [{ id: uid(), activista_id: A2, data: dia(4), motivo: 'avaria_tuk_tuk', todo_dia: true, descricao: 'O tuk-tuk avariou de manhã.', quem: 'Técnico Exemplo', user_id: U.tecnico, criado_em: hora(dia(4), 9, 0), foto_path: null, area_id: null, entrada_em: null }];
    // v156: sugestões de exemplo (a Gestão do gestor aprova ou recusa; quem enviou vê a resposta no Hoje)
    const sugestoes = [
      { id: uid(), texto: 'No mapa, mostrar com outra cor os campos onde houve queimada.', criada_em: hora(dia(2), 16, 40), estado: 'nova', papel: 'activista', quem: NOMES.activista, perfil_id: U.activista, ecra: 'mapa', versao: '155', area_id: null, foto_path: null, fotos_extra: [], nota: null },
      { id: uid(), texto: 'Poder registar a chuva do dia anterior quando não houve rede.', criada_em: hora(dia(1), 18, 5), estado: 'nova', papel: 'tecnico', quem: NOMES.tecnico, perfil_id: U.tecnico, ecra: 'hoje', versao: '155', area_id: null, foto_path: null, fotos_extra: [], nota: null },
    ];
    // v156: manutenção (cava-roda e mulching) nos campos de Exemplo Sul
    const manut = [
      { id: uid(), area_id: 'PR900301-1', data: dia(3), cavaroda: 120, mulching: 80, pessoas: 6, obs: null, foto_path: 'demo/manut1.jpg', feito_por: U.supervisor, feito_em: hora(dia(3), 15, 0) },
      { id: uid(), area_id: 'PR900301-1', data: dia(1), cavaroda: 200, mulching: 200, pessoas: 6, obs: 'Campo terminado.', foto_path: 'demo/manut2.jpg', feito_por: U.supervisor, feito_em: hora(dia(1), 14, 30) },
      { id: uid(), area_id: 'PR900302-1', data: dia(1), cavaroda: 90, mulching: 40, pessoas: 5, obs: null, foto_path: 'demo/manut3.jpg', feito_por: U.tecnico, feito_em: hora(dia(1), 16, 0) },
      { id: uid(), area_id: 'PR900304-1', data: dia(2), cavaroda: 80, mulching: 80, pessoas: 4, obs: null, foto_path: 'demo/manut4.jpg', feito_por: U.supervisor, feito_em: hora(dia(2), 13, 0) },
    ];
    const manutFeitos = [{ area_id: 'PR900301-1', feito: true, marcado_em: hora(dia(1), 15, 0), marcado_por: U.supervisor }];
    if (MODO === 'zero') {                  // v170: sem exemplos — fica só a estrutura (as regas de teste antigas do técnico e do supervisor, com 20 dias, só escondem o aviso «ainda não fez nenhuma rega de teste»)
      const t = registos.filter((r) => r.teste); registos.length = 0; registos.push(...t);
      for (const l of [constr, jornadas, queimadas, recontagens, amostras, monitorias, chuva, dsr, sugestoes, manut, manutFeitos]) l.length = 0;
      for (const a of areas) Object.assign(a, { poligono_proposto: null, area_m2_proposta: null, proposta_em: null });
    }
    return { v: 4, modo: MODO, areas, activistas, registos, constr, jornadas, queimadas, recontagens, amostras, monitorias, chuva, dsr, userAct, sugestoes, manut, manutFeitos, fechos: {}, escala: [1] };   // v156: o técnico e o supervisor já escolheram a segunda para a monitoria (sem o ecrã obrigatório)
  }
  let DB = null;
  try { DB = JSON.parse(sessionStorage.getItem('rega.demo.db') || 'null'); } catch {}
  if (!DB || DB.v !== 4 || DB.modo !== MODO) { DB = construir(); guardarDB(); try { sessionStorage.removeItem('rega.demo.pos'); } catch {} POS = null; }
  function guardarDB() { try { sessionStorage.setItem('rega.demo.db', JSON.stringify(DB)); } catch {} }

  // ---------- 3. sessão de exemplo (não mexe na sessão verdadeira) ----------
  const REF = 'fgzdqnvobgfzjetbbxcm', EMAIL = `exemplo.${papel}@rega-coco.example.com`;
  const b64u = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const exp = Math.floor(Date.now() / 1000) + 10 * 365 * 864e2;
  const USER = { id: EU, aud: 'authenticated', role: 'authenticated', email: EMAIL, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const SESSAO = { access_token: b64u({ alg: 'HS256', typ: 'JWT' }) + '.' + b64u({ sub: EU, role: 'authenticated', exp, email: EMAIL }) + '.demo', token_type: 'bearer', expires_in: exp - Math.floor(Date.now() / 1000), expires_at: exp, refresh_token: 'demo', user: USER };
  try { localStorage.setItem(`sb-${REF}-auth-token`, JSON.stringify(SESSAO)); } catch {}

  // ---------- 4. o que cada função vê ----------
  // pessoas de cada equipa de exemplo (v135): tamanho − 1 nomes inventados, criados na primeira vez
  function membros() {
    if (!DB.membros) { DB.membros = []; DB.activistas.forEach((t, k) => { for (let i = 1; i < (t.equipa_tamanho || 1); i++) DB.membros.push({ id: ID(9900 + k * 20 + i), activista_id: t.id, equipa_rh: t.id, nome: `Sazonal ${['A', 'B', 'C'][k] || k}${i} Exemplo`, contrato: 'Certo', inicio: dia(30), fim: null, activo: true }); }); guardarDB(); }
    return DB.membros;
  }
  const act = () => (papel === 'activista' ? A1 : null);
  const vis = () => (papel === 'tecnico' ? [A1, A2] : papel === 'supervisor' ? [A1, A2, A3] : null);
  const areasDoOficial = () => new Set(DB.recontagens.filter((r) => r.oficial_id === U.oficial_me && ['encaminhada', 'recusada', 'enviada', 'validada'].includes(r.estado)).map((r) => r.area_id));
  function areasVisiveis() {
    if (papel === 'activista') return DB.areas.filter((a) => a.activista_id === A1);
    if (papel === 'oficial_me') { const s = areasDoOficial(); return DB.areas.filter((a) => s.has(a.id)); }
    if (papel === 'ligacoes') return [];   // v350
    return DB.areas;
  }
  // v341: o plano individual de exemplo e os seus dias (1.º e último registo com GPS e validações preliminares do Activista Exemplo)
  const piPlano = () => { if (!['tecnico', 'supervisor', 'gestor', 'director', 'me', 'activista'].includes(papel)) return null;
    if (!DB.pi) { DB.pi = { id: uid(), activista_id: A1, de: dia(9), ate: dia(-12), prazo_metas: dia(-2), motivo: 'Plano de melhoria (exemplo): metas definidas pelo supervisor, ponto de situação às sextas.', metas: null, pontos: [] }; guardarDB(); }
    return DB.pi; };
  const piJson = (P) => { const t = DB.activistas.find((x) => x.id === P.activista_id) || {};
    return { id: P.id, activista_id: P.activista_id, nome: t.nome, comunidade: t.comunidade_principal, tecnico: t.tecnico, supervisor: t.supervisor, de: P.de, ate: P.ate, prazo_metas: P.prazo_metas, motivo: P.motivo, metas: P.metas, metas_em: P.metas_em || null, metas_por_nome: P.metas_por_nome || null, foto_assinada: P.foto_assinada || null, assinada_em: P.assinada_em || null, pode: ['supervisor', 'gestor'].includes(papel) }; };
  const piDias = (P) => { const out = [], hoje = new Date().toLocaleDateString('sv-SE'), fim = P.ate < hoje ? P.ate : hoje;
    const T = [...DB.registos.filter((r) => r.activista_id === P.activista_id && !r.teste).flatMap((r) => [r.entrada_em, r.saida_em]), ...(DB.act || []).filter((x) => x.activista_id === P.activista_id && !x.removido).flatMap((x) => [x.entrada_em, x.saida_em]), ...(DB.candReg || []).filter((r) => r.papel === 'activista').map((r) => r.feito_em)].filter(Boolean);
    const loc = (t) => new Date(t).toLocaleDateString('sv-SE');
    for (let d = new Date(P.de + 'T12:00:00'); d.toLocaleDateString('sv-SE') <= fim; d.setDate(d.getDate() + 1)) {
      if (d.getDay() === 0) continue; const k = d.toLocaleDateString('sv-SE'), t = T.filter((x) => loc(x) === k).sort(), pr = (DB.candReg || []).filter((r) => r.tipo === 'preliminar' && loc(r.feito_em) === k);
      const mot = DB.dsr.filter((x) => x.activista_id === P.activista_id && x.data === k && !x.removido).map((x) => x.motivo).join(', ') || null;
      out.push({ data: k, primeiro: t[0] || null, ultimo: t[t.length - 1] || null, n_reg: t.length, prelim: pr.length, aprov: pr.filter((r) => r.aprovacao === 'aprovado').length, desaprov: pr.filter((r) => r.aprovacao === 'desaprovado').length, por_aprovar: pr.filter((r) => r.aprovacao === 'por_aprovar').length, motivo: mot }); }
    return out; };
  const nomeAct = (id) => (DB.activistas.find((t) => t.id === id) || {}).nome || null;
  const nomeU = (id) => { const p = Object.entries(U).find(([, v]) => v === id); return p ? NOMES[p[0]] : nomeAct(Object.keys(DB.userAct).find((k2) => DB.userAct[k2] === id)) || null; };
  const area = (id) => DB.areas.find((a) => a.id === id) || {};
  const reais = () => DB.registos.filter((r) => !r.teste && r.plantas_regadas > 0);
  const naData = (d, de, ate) => (!de || d >= de) && (!ate || d <= ate);

  function rondas() {          // ronda de cada equipa: uma ronda acaba quando todos os campos da lista foram regados nessa ronda
    const out = {};
    for (const t of DB.activistas) {
      const lista = DB.areas.filter((a) => a.activista_id === t.id).map((a) => a.id), regs = reais().filter((r) => r.activista_id === t.id);
      let n = 1; const feitas = [];
      while (lista.length && lista.every((id) => regs.some((r) => r.area_id === id && r.ronda === n && r.campo_fechado !== false))) {
        const rr = regs.filter((r) => r.ronda === n).map((r) => r.data).sort(); feitas.push({ ronda: n, inicio: rr[0], fim: rr[rr.length - 1], dias: Math.round((new Date(rr[rr.length - 1]) - new Date(rr[0])) / 864e5) + 1 }); n++;
      }
      const daRonda = regs.filter((r) => r.ronda === n);
      out[t.id] = { lista: lista.length, ronda: n, regadas: new Set(daRonda.filter((r) => r.campo_fechado !== false).map((r) => r.area_id)).size, inicio: daRonda.map((r) => r.data).sort()[0] || null, feitas };
    }
    return out;
  }
  function estadoRonda() {
    const ro = rondas();
    return areasVisiveis().map((a) => {
      const regs = reais().filter((r) => r.area_id === a.id), n = ro[a.activista_id]?.ronda || 1;
      return { area_id: a.id, ultima_rega: regs.map((r) => r.data).sort().pop() || null, regas_app: regs.length, plantas_app: regs.reduce((s, r) => s + r.plantas_regadas, 0), ronda_actual: n, regada_na_ronda: regs.some((r) => r.ronda === n && r.campo_fechado !== false),
        // v154: rega a meio (campo_fechado = false) deixa o campo por terminar
        por_terminar: !regs.some((r) => r.ronda === n && r.campo_fechado !== false) && regs.some((r) => r.ronda === n && r.campo_fechado === false),
        plantas_ronda: regs.filter((r) => r.ronda === n).reduce((s, r) => s + r.plantas_regadas, 0), data_parcial: regs.filter((r) => r.ronda === n && r.campo_fechado === false).map((r) => r.data).sort().pop() || null };
    });
  }
  function recontagensLista() {
    const vistas = new Set(areasVisiveis().map((a) => a.id));
    return DB.recontagens.filter((r) => r.estado !== 'cancelada' && (['me', 'gestor', 'director'].includes(papel) || (papel === 'oficial_me' ? r.oficial_id === U.oficial_me : vistas.has(r.area_id))))
      .sort((x, y) => (y.pedido_em || '').localeCompare(x.pedido_em || '')).map((r) => {
        const a = area(r.area_id), q = DB.queimadas.find((x) => x.id === r.queimada_id), ve = papel === 'me' || r.oficial_id === EU || r.estado === 'validada', perto = papel === 'me' || r.oficial_id === EU;
        return { id: r.id, area_id: r.area_id, pr: a.pr, produtor: a.produtor, comunidade: a.comunidade, instaladas: a.instaladas, vivas_campo: a.vivas, queimada_id: r.queimada_id || null, queimada_data: q?.data || null,
          plantas_afectadas: q?.plantas_afectadas ?? null, queimada_mortas: q?.plantas_mortas ?? null, motivo: r.motivo, estado: r.estado, pedido_em: r.pedido_em, pedido_por_nome: nomeU(r.pedido_por),
          encaminhada_em: r.encaminhada_em || null, enviada_em: r.enviada_em || null, validada_em: r.validada_em || null, oficial_id: r.oficial_id || null, oficial: r.oficial_id ? NOMES.oficial_me : null,
          recusa_motivo: r.recusa_motivo || null, recusada_em: r.recusada_em || null, telefone: perto ? '840000000' : null, telefone2: null, telefone_confirmar: perto ? false : null, vivas_antes: r.vivas_antes ?? null, navuna: r.navuna ?? null, oficial_entrou: ['me', 'gestor', 'director'].includes(papel) && r.oficial_id ? true : null,
          vivas: ve ? r.vivas ?? null : null, mortas: ve ? r.mortas ?? null : null, foto_path: ve ? r.foto_path || null : null, foto_campo_path: ve ? r.foto_campo_path || null : null,
          lat: perto ? r.lat ?? null : null, lon: perto ? r.lon ?? null : null, precisao_m: perto ? r.precisao_m ?? null : null, contada_em: ve ? r.contada_em || null : null };
      });
  }
  const hm = (iso) => new Date(iso).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  const mins = (a, b) => (new Date(b) - new Date(a)) / 6e4;
  const media = (l) => (l.length ? Math.round(l.reduce((s, x) => s + x, 0) / l.length) : null);
  function resumo(de, ate) {
    const reg = reais().filter((r) => naData(r.data, de, ate)), ro = rondas();
    const porArea = {}; reg.forEach((r) => { porArea[r.area_id] = (porArea[r.area_id] || 0) + 1; });
    const eqDia = {}; reg.forEach((r) => { const k2 = r.activista_id + '|' + r.data; eqDia[k2] = Math.max(eqDia[k2] || 0, r.pessoas || 1); });
    const intervalos = []; for (const a of DB.areas) { const ds = reais().filter((r) => r.area_id === a.id).map((r) => r.data).sort(); for (let i = 1; i < ds.length; i++) if (naData(ds[i], de, ate)) intervalos.push((new Date(ds[i]) - new Date(ds[i - 1])) / 864e5); }
    const comAgua = reg.filter((r) => r.agua_em && r.agua_em >= r.entrada_em);
    const primeiras = {}; reg.forEach((r) => { const k2 = r.activista_id + '|' + r.data; if (!primeiras[k2] || r.entrada_em < primeiras[k2].entrada_em) primeiras[k2] = r; });
    const atraso = (iso) => { const d = new Date(iso); return Math.max(0, d.getHours() * 60 + d.getMinutes() - 360); };
    const chegadas = Object.values(primeiras);
    const coms = [...new Set(DB.areas.map((a) => a.comunidade))];
    return {
      gerado_em: new Date().toISOString(), periodo: { de, ate },
      universo: { areas: DB.areas.length, vivas: DB.areas.reduce((s, a) => s + (a.vivas || 0), 0), com_activista: DB.areas.filter((a) => a.activista_id).length },
      inicio: reg.map((r) => r.data).sort()[0] || null, fim: reg.map((r) => r.data).sort().pop() || null,
      areas_regadas: Object.keys(porArea).length, vivas_regadas: Object.keys(porArea).reduce((s, id) => s + (area(id).vivas || 0), 0),
      plantas_regadas_total: reg.reduce((s, r) => s + r.plantas_regadas, 0), pessoas_dia_total: Object.values(eqDia).reduce((s, x) => s + x, 0), registos: reg.length,
      dias_medios_entre_regas: intervalos.length ? +(intervalos.reduce((s, x) => s + x, 0) / intervalos.length).toFixed(1) : null, alertas: 0, gps_invalido: 0, fora_lista: 0, fora_lista_sem_motivo: 0, gps_sem_coord: 0,
      espera_agua_min: media(comAgua.map((r) => mins(r.entrada_em, r.agua_em))),
      chegada_equipa: chegadas.length ? { hora_combinada: '06:00', dias: chegadas.length, hora_media: (() => { const m = media(chegadas.map((r) => { const d = new Date(r.entrada_em); return d.getHours() * 60 + d.getMinutes(); })); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); })(),
        atraso_min: media(chegadas.map((r) => atraso(r.entrada_em))), depois_hora: chegadas.filter((r) => atraso(r.entrada_em) > 0).length } : null,
      por_dia: [...new Set(reg.map((r) => r.data))].sort().map((d) => { const l = reg.filter((r) => r.data === d); return { data: d, plantas: l.reduce((s, r) => s + r.plantas_regadas, 0), campos: l.length, pessoas: Object.entries(eqDia).filter(([k2]) => k2.endsWith('|' + d)).reduce((s, [, v]) => s + v, 0), equipas: new Set(l.map((r) => r.activista_id)).size }; }),
      por_comunidade: coms.sort().map((c) => { const as = DB.areas.filter((a) => a.comunidade === c), rg = as.filter((a) => porArea[a.id]);
        return { comunidade: c, areas: as.length, vivas: as.reduce((s, a) => s + (a.vivas || 0), 0), areas_regadas: rg.length, vivas_regadas: rg.reduce((s, a) => s + (a.vivas || 0), 0), regas: rg.reduce((s, a) => s + porArea[a.id], 0), dias_medios_entre_regas: null }; }),
      por_equipa: DB.activistas.map((t) => { const l = reg.filter((r) => r.activista_id === t.id), o = ro[t.id], ed = Object.entries(eqDia).filter(([k2]) => k2.startsWith(t.id + '|'));
        return { nome: t.nome, comunidade: t.comunidade_principal, lista: o.lista, ronda: o.ronda, regadas_ronda: o.regadas, inicio_ronda: o.inicio, rondas_concluidas: o.feitas.length ? o.feitas : null,
          dias_trabalhados: ed.length, plantas: l.reduce((s, r) => s + r.plantas_regadas, 0), pessoas_dia: ed.reduce((s, [, v]) => s + v, 0),
          espera_agua_min: media(l.filter((r) => r.agua_em >= r.entrada_em).map((r) => mins(r.entrada_em, r.agua_em))), min_por_campo: media(l.map((r) => mins(r.entrada_em, r.saida_em))) }; }).sort((x, y) => x.nome.localeCompare(y.nome)),
      chegadas_agua: Object.keys(primeiras).map((k2) => { const [aid, d] = k2.split('|'), l = reg.filter((r) => r.activista_id === aid && r.data === d).sort((x, y) => x.entrada_em.localeCompare(y.entrada_em)), t = DB.activistas.find((x) => x.id === aid);
        return { data: d, equipa: t.nome, comunidade: t.comunidade_principal, inicio_trabalho: hm(l[0].entrada_em), primeira_agua: hm(l[0].agua_em), chegadas: l.length, horas: l.map((r) => hm(r.agua_em)).join(' · '), campos: l.length,
          atraso_min: atraso(l[0].entrada_em), espera_media_min: media(l.map((r) => mins(r.entrada_em, r.agua_em))) }; }).sort((x, y) => y.data.localeCompare(x.data) || x.equipa.localeCompare(y.equipa)),
      constrangimentos: DB.constr.filter((c) => { const r = DB.registos.find((x) => x.id === c.registo_id); return r && !r.teste && naData(r.data, de, ate); }).reduce((o, c) => { o[c.tipo] = (o[c.tipo] || 0) + 1; return o; }, {}),
    };
  }
  function monitoria(de, ate) {
    if (papel === 'cliente') return null;
    const am = DB.amostras.filter((m) => naData(m.data_rega, de, ate)), mo = (m) => DB.monitorias.find((x) => x.amostra_id === m.id), feitas = am.filter(mo).map(mo);
    const soma = (l, k2) => l.reduce((s, x) => s + (x[k2] || 0), 0), nm = (l) => (l.length ? +(soma(l, 'nota') / l.length).toFixed(1) : null);
    const porTec = {}; for (const m of am) { const t = DB.activistas.find((x) => x.id === m.activista_id)?.tecnico || '—'; (porTec[t] ||= []).push(m); }
    return { amostrados: am.length, verificados: feitas.length, nota_media: nm(feitas), solo_regado: feitas.filter((x) => x.solo_regado).length, plantas_obs: soma(feitas, 'plantas_obs'), plantas_humidas: soma(feitas, 'humidas'),
      mudas: { vivas: soma(feitas, 'n_vivas'), secas: soma(feitas, 'n_secas'), mortas: soma(feitas, 'n_mortas') }, lqas_n: 19, lqas_limiar: 13,
      por_tecnico: Object.entries(porTec).map(([t, l]) => { const f = l.filter(mo).map(mo); return { tecnico: t, verificados: f.length, solo_regado: f.filter((x) => x.solo_regado).length, nota_media: nm(f), lqas_regados: null }; }),
      por_equipa: DB.activistas.map((t) => { const f = am.filter((m) => m.activista_id === t.id && mo(m)).map(mo); return { nome: t.nome, comunidade: t.comunidade_principal, verificados: f.length, nota_media: nm(f), sem_sinais_rega: f.filter((x) => !x.solo_regado).length, plantas_obs: soma(f, 'plantas_obs'), plantas_humidas: soma(f, 'humidas'), mudas_secas_mortas: soma(f, 'n_secas') + soma(f, 'n_mortas') }; }),
      por_verificador: ['tecnico', 'supervisor'].map((p2) => { const l = am.filter((m) => m.verificador_id === U[p2]), f = l.filter(mo).map(mo); return { nome: NOMES[p2], papel: p2, amostrados: l.length, verificados: f.length, nota_media: nm(f) }; }) };
  }
  function percursoDe(data, aid) {
    const l = reais().filter((r) => r.activista_id === aid && r.data === data).sort((x, y) => x.entrada_em.localeCompare(y.entrada_em));
    if (!l.length) return { pontos: [], regas: [] };
    const pts = [], add = (la, lo, t) => pts.push([+lo.toFixed(6), +la.toFixed(6), Math.floor(new Date(t) / 1000), 6]);
    let prev = null;
    for (const r of l) {
      const a = area(r.area_id);
      if (prev) { const b = area(prev.area_id); for (let i = 1; i < 6; i++) { const f = i / 6; add(b.latitude + (a.latitude - b.latitude) * f, b.longitude + (a.longitude - b.longitude) * f, +new Date(prev.saida_em) + (new Date(r.entrada_em) - new Date(prev.saida_em)) * f); } }
      else add(a.latitude - 0.002, a.longitude - 0.001, +new Date(r.entrada_em) - 15 * 6e4);
      for (let i = 0; i < 4; i++) add(a.latitude + (i % 2 ? 0.0002 : -0.0002), a.longitude + (i < 2 ? 0.0002 : -0.0002), +new Date(r.entrada_em) + (new Date(r.saida_em) - new Date(r.entrada_em)) * i / 3);
      prev = r;
    }
    return { pontos: pts, regas: l.map((r) => ({ area_id: r.area_id, plantas: r.plantas_regadas, entrada_em: r.entrada_em, saida_em: r.saida_em })) };
  }

  // ---------- v156: ajudas para a área medida, sugestões e manutenção ----------
  function areaM2(pts) {                       // pts = [[lon, lat], ...]; área em m² (projecção local)
    if (!pts || pts.length < 3) return 0; const la0 = pts[0][1] * Math.PI / 180, kx = 111320 * Math.cos(la0), ky = 110540;
    let s2 = 0; for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; s2 += (x1 * kx) * (y2 * ky) - (x2 * kx) * (y1 * ky); }
    return Math.round(Math.abs(s2) / 2);
  }
  const centro = (pts) => [pts.reduce((x, p) => x + p[0], 0) / pts.length, pts.reduce((x, p) => x + p[1], 0) / pts.length];
  function novaSugestao(a) {
    (DB.sugestoes ||= []).push({ id: a.p_id || uid(), texto: a.p_texto, criada_em: new Date().toISOString(), estado: 'nova', papel, quem: NOMES[papel], perfil_id: EU, ecra: a.p_ecra || null, versao: a.p_versao || null,
      area_id: a.p_area || null, foto_path: a.p_foto || null, fotos_extra: a.p_fotos_extra || [], nota: null, diag: a.p_diag || null });
    return a.p_id || null;
  }
  const MANUT_COM = ['Exemplo Sul'];
  const MANUT_DEMO = false;   // v180 (01/11/2026, Valdo: "tirar a manutenção do modo apresentação"): sem botão 💧/🌱, sem cartão no Hoje e sem secção no painel
  function manutCampos() {
    if (!MANUT_DEMO) return null;
    const acesso = ['gestor', 'supervisor'].includes(papel) ? 'escreve' : papel === 'tecnico' ? 'regista' : ['director', 'me'].includes(papel) ? 'le' : null;
    if (!acesso) return null;
    const campos = DB.areas.filter((a) => MANUT_COM.includes(a.comunidade)).map((a) => {
      const l = (DB.manut || []).filter((x) => x.area_id === a.id && !x.removido).sort((x, y) => y.feito_em.localeCompare(x.feito_em)), u = l[0], f = (DB.manutFeitos || []).find((x) => x.area_id === a.id);
      return { id: a.id, pr: a.pr, produtor: a.produtor, comunidade: a.comunidade, zona: a.zona, latitude: a.latitude, longitude: a.longitude, poligono: a.poligono, vivas: a.vivas, instaladas: a.instaladas, activa: true,
        plantas: (a.vivas > 0 ? a.vivas : a.instaladas) || 0, activista: nomeAct(a.activista_id), cavaroda: u ? u.cavaroda : null, mulching: u ? u.mulching : null, ultima: u ? u.data : null, ultima_em: u ? u.feito_em : null, n: l.length,
        feito: !!f, feito_em: f ? f.marcado_em : null, feito_por: f ? nomeU(f.marcado_por) : null };
    });
    return { acesso, inicio: '2026-11-02', teste: false, comunidades: MANUT_COM, campos };
  }

  // ---------- 5. respostas aos pedidos da app ----------
  // v301: totais do plantio por campo (reais ou de teste) e painel do plantio
  const totPlt = (t) => { const m = new Map(), o = (id) => m.get(id) || { area_id: id, demarcacao: 0, abertura: 0, preparacao: 0, plantio: 0, mudas: 0 };
    for (const x of (DB.plt || []).filter((y) => !y.removido && !!y.teste === t)) { const z = o(x.area_id); z[x.etapa] += x.quantidade || 0; m.set(x.area_id, z); }
    for (const x of (DB.mudas || []).filter((y) => !y.removido && !!y.teste === t)) { const z = o(x.area_id); z.mudas += x.mudas || 0; m.set(x.area_id, z); } return [...m.values()]; };
  const painelPlt = (de, ate, t) => {
    if (!['gestor', 'director', 'me', 'tecnico', 'supervisor', 'cliente'].includes(papel)) return null;
    const dentro = (d) => (!de || d >= de) && (!ate || d <= ate);
    const reg = (DB.plt || []).filter((x) => !x.removido && !!x.teste === t), mud = (DB.mudas || []).filter((x) => !x.removido && !!x.teste === t);
    const regp = reg.filter((x) => dentro(x.data)), mudp = mud.filter((x) => dentro(x.data));
    const ids = t ? [...new Set([...reg, ...mud].map((x) => x.area_id))] : DB.areas.filter((a) => a.activa && a.campanha === 2027).map((a) => a.id);
    const soma = (L, f) => L.reduce((n, x) => n + (+f(x) || 0), 0), ets = ['demarcacao', 'abertura', 'preparacao', 'plantio'];
    const dias = [...new Set([...regp, ...mudp].map((x) => x.data))].sort();
    const eqs = new Map(); for (const x of regp) { const k = (x.equipa || '') + '|' + x.etapa, o = eqs.get(k) || { equipa: x.equipa || '', etapa: x.etapa, quantidade: 0, pessoas_dia: 0, registos: 0, d: new Set() }; o.quantidade += x.quantidade || 0; o.pessoas_dia += x.pessoas || 0; o.registos++; o.d.add(x.data); eqs.set(k, o); }
    return { campanha: 2027, teste: t, teste_ligado: DB.pltTeste !== false, n_teste: (DB.plt || []).filter((x) => x.teste && !x.removido).length + (DB.mudas || []).filter((x) => x.teste && !x.removido).length,
      doses: { calcario: 0.2, superfosfato: 0.3, hidrogel: 0.02 }, campos: ids.length,
      etapas: ets.filter((e) => regp.some((x) => x.etapa === e)).map((e) => { const L = regp.filter((x) => x.etapa === e); return { etapa: e, quantidade: soma(L, (x) => x.quantidade), registos: L.length, pessoas_dia: soma(L, (x) => x.pessoas), campos: new Set(L.map((x) => x.area_id)).size, equipas: new Set(L.map((x) => x.activista_id).filter(Boolean)).size }; }),
      insumos: (() => { const L = regp.filter((x) => x.etapa === 'preparacao'); return { covas: soma(L, (x) => x.quantidade), calcario_kg: soma(L, (x) => x.insumos?.calcario_kg), superfosfato_kg: soma(L, (x) => x.insumos?.superfosfato_kg), hidrogel_kg: soma(L, (x) => x.insumos?.hidrogel_kg) }; })(),
      mudas: { mudas: soma(mudp, (x) => x.mudas), chegadas: mudp.length, tuktuk: soma(mudp.filter((x) => x.transporte === 'tuktuk'), (x) => x.mudas), camiao: soma(mudp.filter((x) => x.transporte === 'camiao'), (x) => x.mudas), tractor: soma(mudp.filter((x) => x.transporte === 'tractor'), (x) => x.mudas),
        viagens_tuktuk: mudp.filter((x) => x.transporte === 'tuktuk').length, viagens_camiao: mudp.filter((x) => x.transporte === 'camiao').length, viagens_tractor: mudp.filter((x) => x.transporte === 'tractor').length },
      por_dia: dias.map((d) => ({ data: d, ...Object.fromEntries(ets.map((e) => [e, soma(regp.filter((x) => x.data === d && x.etapa === e), (x) => x.quantidade)])), mudas: soma(mudp.filter((x) => x.data === d), (x) => x.mudas), pessoas_dia: soma(regp.filter((x) => x.data === d), (x) => x.pessoas) })),
      por_equipa: [...eqs.values()].map(({ d, ...o }) => ({ ...o, dias: d.size })),
      por_campo: ids.map((id) => { const a = area(id) || {}; return { area_id: id, produtor: a.produtor, pr: a.pr, area_n: a.area_n, comunidade: a.comunidade, zona: a.zona || null, equipa: nomeAct(a.activista_id), instaladas: a.instaladas || null,
        ...Object.fromEntries(ets.map((e) => [e, soma(reg.filter((x) => x.area_id === id && x.etapa === e), (x) => x.quantidade)])), mudas: soma(mud.filter((x) => x.area_id === id), (x) => x.mudas), ultima: reg.filter((x) => x.area_id === id).map((x) => x.data).sort().pop() || null }; }),
      registos: regp.slice().reverse().map((x) => { const a = area(x.area_id) || {}; return { ...x, produtor: a.produtor, pr: a.pr, area_n: a.area_n, comunidade: a.comunidade }; }) };
  };
  // v352: tentativas sem resposta seguidas desde a última ligação atendida, número novo ou visita que actualizou o contacto
  const sitLig = (lista, alvo) => {
    const ev = [...(DB.lig || []).filter((l) => l.lista === lista && l.alvo === alvo && !l.removida).map((l) => ({ t: l.feita_em, l })),
      ...(DB.ligVis || []).filter((v) => v.lista === lista && v.alvo === alvo).map((v) => ({ t: v.feito_em, v }))].sort((x, y) => (x.t < y.t ? -1 : 1));
    let nsr = 0, err = false, desde = null, semtel = false;
    for (const e of ev) {
      if (e.v) { if (['telefone_novo', 'numero_certo'].includes(e.v.resultado)) { nsr = 0; err = false; desde = null; semtel = false; } else if (e.v.resultado === 'sem_telefone') semtel = true; continue; }
      const l = e.l; if (['produtor', 'familia'].includes(l.contacto) || l.telefone_novo) { nsr = 0; err = false; desde = null; semtel = false; continue; }
      if (l.contacto === 'numero_errado') { err = true; desde = desde || l.feita_em; } else { nsr++; if (nsr === 3) desde = desde || l.feita_em; }
    }
    const visita = !semtel && (err || nsr >= 3), tel = [...(DB.ligTel || [])].reverse().find((t) => t.lista === lista && t.alvo === alvo && t.estado !== 'errado');
    return { n_sr: nsr, visita, visita_errado: err, visita_desde: visita ? desde : null, sem_telefone: semtel, tel_por_confirmar: tel?.estado === 'por_confirmar' };
  };
  const RPC = {
    estado_ronda: () => estadoRonda(), estado_ronda2: () => estadoRonda(), estado_ronda3: () => estadoRonda(), regas_outra_equipa: () => [], trilhos: () => ({ agora: new Date().toISOString(), fontes: {} }), gravar_trilho: () => null, correccoes_nome_lista: () => [], confirmar_correccao_nome: () => null,
    // v204: autorizações do supervisor para regar um campo já regado (só na simulação, guardadas na base de exemplo)
    autorizacoes_rega_lista: () => (DB.autoriz || []).filter((z) => z.para_data >= dia(0)), campos_fechados_sem_plantas: () => [],
    autorizar_rega: (a) => { const d = new Date(); if (!a.p_hoje) d.setDate(d.getDate() + (d.getDay() === 6 ? 2 : 1)); const pd = d.toLocaleDateString('sv-SE');
      const ar = DB.areas.find((x) => x.id === a.p_area); DB.autoriz ||= [];
      let z = DB.autoriz.find((x) => x.area_id === a.p_area && x.para_data === pd);
      if (!z) { z = { id: uid(), area_id: a.p_area, activista_id: ar?.activista_id || null, para_data: pd, motivo: a.p_motivo, quem: 'Supervisor Exemplo', posso: true, autorizado_em: new Date().toISOString() }; DB.autoriz.push(z); }
      return { id: z.id, para_data: pd }; },
    abrir_limites: (a) => { const ar = DB.areas.find((x) => x.id === a.p_area); if (ar) ar.limites_abertos = !!a.p_abrir; return null; },   // v220
    gravar_recolha_agua: (a) => { (DB.agua ||= []).push({ id: a.p_id, activista_id: a.p_activista, em: a.p_em, data: dia(0) }); return null; },   // v235
    retirar_da_rega: (a) => { const ar = DB.areas.find((x) => x.id === a.p_area); if (!ar) return null; if (!ar.activa) return 'ja_retirado'; ar.activa = false; return 'retirado'; },   // v205
    cancelar_autorizacao_rega: (a) => { DB.autoriz = (DB.autoriz || []).filter((x) => x.id !== a.p_id); return null; },
    lista_comunidades: () => [...new Set(DB.areas.map((a) => a.comunidade))].sort(),
    pontos_comunidades: () => (papel === 'oficial_me' ? [] : DB.areas.map((a) => ({ comunidade: a.comunidade, zona: a.zona, lat: a.latitude, lon: a.longitude }))),
    recontagens_lista: () => recontagensLista(),
    oficiais_me: () => [{ id: U.oficial_me, nome: NOMES.oficial_me, entrou: true }],
    meus_activistas: () => vis() || [], minhas_comunidades: () => (papel === 'tecnico' ? ['Exemplo Norte'] : papel === 'supervisor' ? ['Exemplo Norte', 'Exemplo Sul'] : []),
    monitoria_escala_ver: () => (['tecnico', 'supervisor'].includes(papel) ? { n_dias: 1, campos: 2, pausa: false, eu_monitor: true, meus: DB.escala || null, pessoas: [{ id: EU, nome: 'Eu', papel, dias: DB.escala || null, eu: true }, { id: 'x1', nome: 'Técnica Sul', papel: 'tecnico', dias: [1], eu: false }] } : null),
    apoios_lista: () => [], apoio_sugestoes: () => [], apoio_candidatos: () => [], apoio_candidatos2: () => ({ so_actividade: false, campos: [] }), criar_apoio: () => null, terminar_apoio: () => null,
    // horas extras depois das 15:30 (técnico ou supervisor activam para a equipa, nesse dia)
    horas_extras_lista: () => (DB.he || []).filter((h) => h.data >= dia(1) && (papel !== 'activista' || (DB.userAct || {})[h.activista_id] === U.activista)),
    activar_horas_extras: (a) => { DB.he ||= []; const j = DB.he.find((h) => h.activista_id === a.p_activista && h.data === a.p_data);
      if (j) return { id: j.id, ja: true, por: j.por, em: j.em };
      DB.he.push({ id: a.p_id, activista_id: a.p_activista, data: a.p_data, por: NOMES[papel] || 'Eu', papel, em: a.p_em || new Date().toISOString() }); return { id: a.p_id, ja: false }; },
    minhas_mensagens: () => [], destinatarios_mensagem: () => null, mensagens_enviadas: () => null,   // v258: as mensagens não entram na simulação
    enviar_mensagem: () => null, responder_mensagem: () => null, mensagem_vista: () => true, remover_mensagem: () => null,
    cancelar_horas_extras: (a) => { DB.he = (DB.he || []).filter((h) => h.id !== a.p_id); return { ok: true }; },
    // cava-roda e mulching quando não há rega (ramo cc-manutencao): guardados na base de exemplo
    gravar_actividade: (a) => { const x = a.p || {}; DB.act ||= []; if (DB.act.some((y) => y.id === x.id)) return { id: x.id, ja: true };
      DB.act.push({ ...x, data: dia(0), equipa: x.activista_id ? nomeAct(x.activista_id) : null, quem: NOMES[papel] || 'Eu', removido: false });
      if (papel !== 'activista' && x.activista_id && !DB.jornadas.some((j) => j.activista_id === x.activista_id && j.data === dia(0))) DB.jornadas.push({ id: uid(), activista_id: x.activista_id, data: dia(0), pessoas: x.pessoas || 1, inicio_em: x.entrada_em });
      return { id: x.id, manutencao: false, excedente: { cavaroda: 0, mulching: 0 } }; },
    actividades_campo_lista: (a) => { const l = (DB.act || []).filter((x) => x.area_id === a.p_area && !x.removido);
      return { lista: l.map((x) => ({ ...x, excedente: 0 })).reverse(), cavaroda: l.reduce((n, x) => n + (x.cavaroda || 0), 0), mulching: l.reduce((n, x) => n + (x.mulching || 0), 0) }; },
    // v248: conclusão da cava-roda e do mulching (sobrevivência indicativa) e fecho do dia do itinerário
    conclusao_campo: (a) => { const ar = area(a.p_area) || {}, l = (DB.act || []).filter((x) => x.area_id === a.p_area && !x.removido), k = (DB.conc || []).find((x) => x.area_id === a.p_area && !x.removido);
      const r = k && k.recontagem_id ? DB.recontagens.find((x) => x.id === k.recontagem_id) : null;
      return { cavaroda: l.reduce((n, x) => n + (x.cavaroda || 0), 0), mulching: l.reduce((n, x) => n + (x.mulching || 0), 0), fonte: 'actividades', instaladas: ar.instaladas || 0, vivas: ar.vivas || 0,
        pode: ['tecnico', 'supervisor', 'gestor'].includes(papel), conclusao: k ? { ...k, meu: true, recontagem: !!k.recontagem_id, recontagem_estado: r ? r.estado : null } : null }; },
    concluir_cavaroda2: (a) => { const r = RPC.concluir_cavaroda(a); const k = (DB.conc || []).find((x) => x.area_id === a.p_area && !x.removido);   // v321
      if (k && !r.ja) { k.motivo_mulching = a.p_mot_mulching || null; k.motivo_mulching_texto = a.p_mot_texto || null; } return r; },
    concluir_cavaroda: (a) => { const ar = area(a.p_area) || {}, l = (DB.act || []).filter((x) => x.area_id === a.p_area && !x.removido); DB.conc ||= [];
      if (DB.conc.some((x) => x.area_id === a.p_area && !x.removido)) return { ja: true };
      const inst = ar.instaladas || 0, cav = Math.min(l.reduce((n, x) => n + (x.cavaroda || 0), 0), inst || 1e9), viv = ar.vivas || 0; let rid = null;
      if (cav < viv && !DB.recontagens.some((x) => x.area_id === a.p_area && ['por_encaminhar', 'encaminhada', 'enviada', 'recusada'].includes(x.estado))) {
        rid = uid(); DB.recontagens.push({ id: rid, area_id: a.p_area, motivo: `Cava-roda e mulching concluídos com ${cav} plantas vivas encontradas; na base ${viv} vivas (pedido automático)`, estado: 'por_encaminhar', pedido_em: new Date().toISOString(), pedido_por: EU, oficial_id: null }); }
      const k = { id: uid(), area_id: a.p_area, em: a.p_em || new Date().toISOString(), quem: NOMES[papel] || 'Eu', cavaroda: cav, mulching: l.reduce((n, x) => n + (x.mulching || 0), 0), instaladas: inst, vivas_base: viv,
        sobrevivencia: inst > 0 ? Math.round(1000 * cav / inst) / 10 : null, recontagem_id: rid, removido: false };
      DB.conc.push(k); return { id: k.id, sobrevivencia: k.sobrevivencia, recontagem: !!rid }; },
    anular_conclusao_cavaroda: (a) => { const k = (DB.conc || []).find((x) => x.id === a.p_id); if (!k) return null; k.removido = true;
      const r = k.recontagem_id && DB.recontagens.find((x) => x.id === k.recontagem_id && x.estado === 'por_encaminhar'); if (r) r.estado = 'cancelada'; return { ok: true }; },
    painel_sobrevivencia: () => (['activista', 'oficial_me'].includes(papel) ? null : { feitos_antigos: 0, campos: (DB.conc || []).filter((k) => !k.removido).map((k) => { const ar = area(k.area_id) || {}, r = k.recontagem_id ? DB.recontagens.find((x) => x.id === k.recontagem_id) : null;
      return { area_id: k.area_id, produtor: ar.produtor, comunidade: ar.comunidade, zona: ar.zona || null, equipa: nomeAct(ar.activista_id), instaladas: k.instaladas, vivas_base: k.vivas_base, cavaroda: k.cavaroda, mulching: k.mulching, sobrevivencia: k.sobrevivencia,
        data: String(k.em).slice(0, 10), quem: k.quem, recontagem: !!k.recontagem_id, recontagem_estado: r ? r.estado : null }; }).reverse() }),
    itinerario_estado: (a) => ({ fechos: (DB.itF || []).filter((x) => x.plano_id === a.p_plano), falhas: (DB.itX || []).filter((x) => x.plano_id === a.p_plano).map((x) => ({ ...x, produtor: (area(x.area_id) || {}).produtor })), trabalhados: [] }),
    fechar_itinerario_dia: (a) => { DB.itF ||= []; DB.itX ||= []; if (DB.itF.some((x) => x.plano_id === a.p_plano && x.dia_n === a.p_dia)) return { ja: true };
      DB.itF.push({ plano_id: a.p_plano, dia_n: a.p_dia, data: a.p_data });
      for (const f of a.p_falhas || []) DB.itX.push({ plano_id: a.p_plano, dia_n: a.p_dia, data: a.p_data, area_id: f.area_id, motivo: f.motivo, texto: f.texto || null, quem: NOMES[papel] || 'Eu' });
      return { ok: true, falhas: (a.p_falhas || []).length }; },
    // v300: plantio (4 etapas) e chegada das mudas, guardados na base de exemplo
    gravar_plantio: (a) => { const x = a.p || {}; DB.plt ||= []; if (DB.plt.some((y) => y.id === x.id)) return { id: x.id, ja: true };
      if (x.etapa === 'preparacao_plantio') { const r = RPC.gravar_plantio({ p: { ...x, etapa: 'preparacao' } }); RPC.gravar_plantio({ p: { ...x, etapa: 'plantio', id: x.id + '-plantio' } }); return r; }   // v335
      const ins = x.etapa === 'preparacao' ? { calcario_kg: Math.round(x.quantidade * 20) / 100, superfosfato_kg: Math.round(x.quantidade * 30) / 100, hidrogel_kg: Math.round(x.quantidade * 20) / 1000 } : null;
      if (x.teste && (DB.pltTeste === false || !['tecnico', 'supervisor', 'gestor'].includes(papel))) throw new Error('sem acesso');   // v301
      if (x.teste) { x.activista_id = null; x.motivo_tecnico = null; }
      DB.plt.push({ ...x, teste: !!x.teste, insumos: ins, data: dia(0), equipa: x.activista_id ? nomeAct(x.activista_id) : null, quem: NOMES[papel] || 'Eu', removido: false });
      if (!x.teste && papel !== 'activista' && x.activista_id && !DB.jornadas.some((j) => j.activista_id === x.activista_id && j.data === dia(0))) DB.jornadas.push({ id: uid(), activista_id: x.activista_id, data: dia(0), pessoas: x.pessoas || 1, inicio_em: x.entrada_em });
      return { id: x.id, insumos: ins, teste: !!x.teste }; },
    gravar_mudas: (a) => { const x = a.p || {}; DB.mudas ||= []; if (DB.mudas.some((y) => y.id === x.id)) return { id: x.id, ja: true };
      if (x.teste) x.activista_id = null;
      DB.mudas.push({ ...x, teste: !!x.teste, data: dia(0), equipa: x.activista_id ? nomeAct(x.activista_id) : null, quem: NOMES[papel] || 'Eu', removido: false }); return { id: x.id, teste: !!x.teste }; },
    plantio_campo: (a) => ({ registos: (DB.plt || []).filter((x) => x.area_id === a.p_area && !x.removido).slice().reverse(), mudas: (DB.mudas || []).filter((x) => x.area_id === a.p_area && !x.removido).slice().reverse() }),
    plantio_campos: () => totPlt(false),
    plantio_campos_teste: () => totPlt(true),   // v301
    gravar_estado_telefone: () => null,   // v302
    definir_plantio_teste: (a) => { DB.pltTeste = !!a.p_ligado; return DB.pltTeste; },
    painel_plantio: (a) => painelPlt(a.p_de, a.p_ate, !!a.p_teste),
    plantio_hoje: (a) => { const t = !!a.p_teste; if (t && papel === 'activista') return { data: dia(0), teste: true, metas: null, registos: [] };   // v333
      const L = (DB.plt || []).filter((x) => !x.removido && !!x.teste === t && x.data === dia(0) && (t || papel !== 'activista' || x.activista_id === A1));
      return { data: dia(0), teste: t, metas: DB.pltMetas || null, registos: L.map((x) => { const ar = (DB.areas || []).find((y) => y.id === x.area_id) || {}; return { ...x, produtor: ar.produtor, pr: ar.pr, area_n: ar.area_n, comunidade: ar.comunidade, zona: ar.zona, eu: true }; }) }; },
    // v279: estado da cava-roda por campo (lista e mapa sem rega) e medições da área no painel
    cavaroda_por_campo: () => { const m = new Map(); for (const x of (DB.act || []).filter((y) => !y.removido)) { const o = m.get(x.area_id) || { area_id: x.area_id, cavaroda: 0, mulching: 0, ultima: null, concluido: false }; o.cavaroda += x.cavaroda || 0; o.mulching += x.mulching || 0; if (!o.ultima || x.data > o.ultima) o.ultima = x.data; m.set(x.area_id, o); }
      for (const k of (DB.conc || []).filter((y) => !y.removido)) { const o = m.get(k.area_id) || { area_id: k.area_id, cavaroda: 0, mulching: 0, ultima: null }; o.concluido = true; m.set(k.area_id, o); } return [...m.values()]; },
    // v281: estado de hoje das actividades nos campos activos (percentagens dos cartões da Agrotecnia)
    painel_agro_progresso: () => { if (['activista', 'oficial_me'].includes(papel)) return null; const A = (DB.areas || []).filter((x) => x.activa !== false), m = new Map();
      for (const x of (DB.act || []).filter((y) => !y.removido)) { const o = m.get(x.area_id) || { c: 0, u: 0 }; o.c += x.cavaroda || 0; o.u += x.mulching || 0; m.set(x.area_id, o); }
      const conc = new Set((DB.conc || []).filter((y) => !y.removido).map((y) => y.area_id)), viv = (x) => Math.max(0, x.vivas || 0);
      return { campos: A.length, vivas: A.reduce((t, x) => t + viv(x), 0), cavaroda: A.reduce((t, x) => t + (conc.has(x.id) ? viv(x) : Math.min((m.get(x.id) || {}).c || 0, viv(x))), 0),
        mulching: A.reduce((t, x) => t + (conc.has(x.id) ? viv(x) : Math.min((m.get(x.id) || {}).u || 0, viv(x))), 0), campos_cavaroda: A.filter((x) => m.has(x.id) || conc.has(x.id)).length,
        concluidos: A.filter((x) => conc.has(x.id)).length, com_inventario: new Set((DB.morb || []).filter((y) => !y.removido).map((y) => y.area_id)).size,
        com_limite: A.filter((x) => x.poligono).length, por_aprovar: A.filter((x) => x.poligono_proposto).length }; },
    painel_medicoes_area: () => (['activista', 'oficial_me'].includes(papel) ? null : { eventos: [], por_aprovar: (DB.areas || []).filter((x) => x.poligono_proposto).map((x) => ({ area_id: x.id, pr: x.pr, area_n: x.area_n, produtor: x.produtor, comunidade: x.comunidade, m2: Math.round(x.area_m2_proposta || 0), em: x.proposta_em, quem: 'Activista' })) }),
    painel_actividades: (a) => (['activista', 'oficial_me'].includes(papel) ? null : (DB.act || []).filter((x) => !x.removido && (!a?.p_de || x.data >= a.p_de) && (!a?.p_ate || x.data <= a.p_ate)).map((x) => { const ar = area(x.area_id) || {}; return { ...x, produtor: ar.produtor, comunidade: ar.comunidade, zona: ar.zona, excedente: 0, manutencao: false }; }).reverse()),
    // v251: inventário de plantas mórbidas
    gravar_inventario_morbidas: (a) => { DB.morb ||= []; if (DB.morb.some((x) => x.id === a.p_id)) return { id: a.p_id, repetido: true }; const ar = area(a.p_area);
      DB.morb.push({ id: a.p_id, area_id: a.p_area, activista_id: ar.activista_id || null, data: String(a.p_feito_em || new Date().toISOString()).slice(0, 10), feito_em: a.p_feito_em, amostra: a.p_amostra, morbidas: a.p_morbidas,
        foto_campo: a.p_foto_campo, foto_equipa: a.p_foto_equipa, observacao: a.p_obs || null, quem: NOMES[papel] || 'Eu', papel, removido: false,
        metodo: a.p_metodo || null, plantas_campo: a.p_plantas_campo ?? null, plantas_alvo: a.p_plantas_alvo ?? null }); guardarDB(); return { id: a.p_id }; },
    gravar_inventario_morbidas2: (a) => { if (!a.p_metodo) throw Object.assign(new Error('Escolha o percurso que usou no campo (X, W, Z ou Diagonal).'), { erro400: true }); return RPC.gravar_inventario_morbidas(a); },
    inventarios_morbidas_campo: (a) => (DB.morb || []).filter((x) => x.area_id === a.p_area && !x.removido).map((x) => ({ ...x, meu: x.papel === papel })).reverse(),
    sobreposicoes_lista: () => [],   // v374
    morbidas_por_campo: () => { if (['activista', 'oficial_me'].includes(papel)) return []; const m = new Map(); for (const x of (DB.morb || []).filter((y) => !y.removido)) { const o = m.get(x.area_id); if (!o || String(x.feito_em) > String(o.f)) m.set(x.area_id, { area_id: x.area_id, n: (o?.n || 0) + 1, ultima: x.data, amostra: x.amostra, morbidas: x.morbidas, f: x.feito_em }); else o.n++; } return [...m.values()].map(({ f, ...r }) => r); },
    remover_inventario_morbidas: (a) => { const x = (DB.morb || []).find((y) => y.id === a.p_id); if (x) { x.removido = true; guardarDB(); } return null; },
    painel_morbidas: () => (['activista', 'oficial_me'].includes(papel) ? null : (DB.morb || []).filter((x) => !x.removido).map((x) => { const ar = area(x.area_id); return { ...x, pr: ar.pr, area_n: ar.area_n, produtor: ar.produtor, comunidade: ar.comunidade, zona: ar.zona || null, equipa: nomeAct(ar.activista_id), vivas: ar.vivas, instaladas: ar.instaladas }; }).reverse()),
    acompanhamentos_campo: (a) => (DB.acomp || []).filter((c) => c.area_id === a.p_area).map((c) => ({ ...c, quem: 'Exemplo', meu: true, teste: false })),
    gravar_acompanhamento: (a) => ({ id: a.p_id, teste: false }), remover_acompanhamento: (a) => { DB.acomp = (DB.acomp || []).filter((c) => c.id !== a.p_id); return null; },
    gravar_acompanhamento2: (a) => { (DB.acomp ||= []).push({ id: a.p_id, area_id: a.p_area, data: String(a.p_feito_em || '').slice(0, 10), feito_em: a.p_feito_em, observacao: a.p_obs, actividade: a.p_actividade, actividade_outra: a.p_outra, papel }); return { id: a.p_id, teste: false }; },
    // v299: inventários e acompanhamentos que a própria pessoa fez num dia («O meu dia»)
    telefones_equipas: () => [],   // v315
    meu_dia_feito: (a = {}) => { const dia = a.p_data || new Date().toLocaleDateString('sv-SE'), ex = (x) => { const ar = area(x.area_id) || {}; return { ...x, produtor: ar.produtor, comunidade: ar.comunidade, equipa: nomeAct(ar.activista_id) }; };
      return { data: dia, morbidas: (DB.morb || []).filter((x) => !x.removido && x.papel === papel && x.data === dia).map(ex), acompanhamentos: (DB.acomp || []).filter((x) => x.papel === papel && x.data === dia).map(ex) }; },
    definir_rega_activa: (a) => { DB.regaActiva = !!a.p_activa; return { rega_activa: DB.regaActiva }; },   // v277
    gravar_monitoria_escala: (a) => { DB.escala = (a.p_dias || []).slice().sort(); guardarDB(); return { dias: DB.escala }; },
    monitoria_lista: () => { const l = DB.amostras.filter((m) => m.verificador_id === EU); return l.filter((m) => m.data_rega >= dia(2)).map((m) => ({ amostra_id: m.id, data_rega: m.data_rega, area_id: m.area_id, activista_id: m.activista_id, feita: DB.monitorias.some((x) => x.amostra_id === m.id) })); },
    regas_campo: (a) => DB.registos.filter((r) => r.area_id === a.p_area && !r.teste).sort((x, y) => y.saida_em.localeCompare(x.saida_em)).slice(0, 10).map((r) => ({ id: r.id, data: r.data, quem: nomeAct(r.activista_id), teste: false, pessoas: r.pessoas,
      entrada_em: r.entrada_em, saida_em: r.saida_em, plantas_regadas: r.plantas_regadas, foto_entrada: r.foto_entrada, foto_rega: r.foto_rega, foto_saida: r.foto_saida, foto_entrada_em: r.foto_entrada_em, foto_rega_em: r.foto_rega_em, foto_saida_em: r.foto_saida_em,
      fotos_outro: false, corrigido_por: null, motivo_correccao: null, plantas_originais: r.plantas_originais ?? null, plantas_corrigidas_em: r.plantas_corrigidas_em ?? null, agua_em: r.agua_em || null, tuk_codigo: r.tuk_codigo || null, tuk_outro: r.tuk_outro || null, tuk_chegada: r.tuk_chegada || null, tuk_extra: r.tuk_extra || null, tuk_corrigido_em: r.tuk_corrigido_em || null })),
    monitorias_campo: (a) => DB.monitorias.filter((m) => m.area_id === a.p_area).map((m) => ({ id: m.amostra_id, feito_em: m.feito_em, nota: m.nota, solo_regado: m.solo_regado, pct_humido: m.pct_humido, verificador: nomeU(m.verificador_id), foto_path: 'demo/monitoria.jpg', fotos_outro: false, n_vivas: m.n_vivas, n_secas: m.n_secas, n_mortas: m.n_mortas })),
    percursos_dia: (a) => (['tecnico', 'supervisor', 'gestor', 'director', 'cliente'].includes(papel) ? DB.activistas.filter((t) => !vis() || vis().includes(t.id)).map((t) => { const l = reais().filter((r) => r.activista_id === t.id && r.data === a.p_data).sort((x, y) => x.entrada_em.localeCompare(y.entrada_em));
      return l.length ? { activista_id: t.id, nome: t.nome, teste: false, user_id: null, n: l.length * 5 + 1, primeiro: new Date(+new Date(l[0].entrada_em) - 15 * 6e4).toISOString(), ultimo: l[l.length - 1].saida_em } : null; }).filter(Boolean) : []),
    percurso_dia: (a) => percursoDe(a.p_data, a.p_activista),
    dias_sem_rega_lista: (a) => DB.dsr.filter((d) => !d.removido && naData(d.data, a.p_de, a.p_ate) && (!act() || d.activista_id === A1) && (!vis() || vis().includes(d.activista_id))).map((d) => { const t = DB.activistas.find((x) => x.id === d.activista_id) || {}, ar = d.area_id ? area(d.area_id) : null;
      return { ...d, activista: t.nome, comunidade: ar ? ar.comunidade : t.comunidade_principal, tecnico: t.tecnico, produtor: ar ? ar.produtor : null, meu: d.user_id === EU, regas: reais().filter((r) => r.activista_id === d.activista_id && r.data === d.data).length }; }),
    painel_resumo_periodo: (a) => resumo(a.p_de, a.p_ate), painel_resumo: () => resumo(null, null),
    painel_monitoria: (a) => monitoria(a.p_de, a.p_ate),
    painel_monitoria_campos: (a) => (papel === 'cliente' ? null : DB.amostras.filter((m) => naData(m.data_rega, a.p_de, a.p_ate)).map((m) => { const o = DB.monitorias.find((x) => x.amostra_id === m.id), ar = area(m.area_id);
      return { id: m.id, verificador: NOMES[m.papel], papel: m.papel, data_rega: m.data_rega, sorteado_em: m.criado_em, area_id: m.area_id, produtor: ar.produtor, comunidade: ar.comunidade, zona: null, activista: nomeAct(m.activista_id), verificado_em: o?.feito_em || null, nota: o?.nota ?? null, solo_regado: o?.solo_regado ?? null, pct_humido: o?.pct_humido ?? null }; })),
    painel_plantas_dia_equipa: (a) => { const o = {}; reais().filter((r) => naData(r.data, a.p_de, a.p_ate)).forEach((r) => { const k2 = r.activista_id + '|' + r.data, t = DB.activistas.find((x) => x.id === r.activista_id);
      const x = (o[k2] ||= { data: r.data, equipa: t.nome, comunidade: t.comunidade_principal, plantas: 0, campos: 0, pessoas: 0, tamanho: t.equipa_tamanho }); x.plantas += r.plantas_regadas; x.campos++; x.pessoas = Math.max(x.pessoas, r.pessoas || 1); }); return Object.values(o); },
    painel_tempos_equipa: (a) => DB.activistas.map((t) => { const l = reais().filter((r) => r.activista_id === t.id && naData(r.data, a.p_de, a.p_ate)).sort((x, y) => x.entrada_em.localeCompare(y.entrada_em)); if (!l.length) return null;
      const d = []; for (let i = 1; i < l.length; i++) if (l[i].data === l[i - 1].data) d.push(mins(l[i - 1].saida_em, l[i].entrada_em));
      return { equipa: t.nome, rega_min: media(l.map((r) => mins(r.entrada_em, r.saida_em))), deslocacao_min: media(d), deslocacoes: d.length }; }).filter(Boolean),
    painel_tempos_equipa2: (a) => { const regas = [], eqs = [], med = (v) => { const l = v.filter((x) => x != null).sort((x, y) => x - y); return l.length ? (l.length % 2 ? l[(l.length - 1) / 2] : (l[l.length / 2 - 1] + l[l.length / 2]) / 2) : null; };
      DB.activistas.forEach((t) => { const l = reais().filter((r) => r.activista_id === t.id && naData(r.data, a.p_de, a.p_ate)).sort((x, y) => x.entrada_em.localeCompare(y.entrada_em)); if (!l.length) return;
        const rs = l.map((r, i) => { const ar = area(r.area_id), ok = r.agua_em && r.agua_em > r.entrada_em && r.agua_em <= r.saida_em, esp = ok ? mins(r.entrada_em, r.agua_em) : 0, rg = mins(ok ? r.agua_em : r.entrada_em, r.saida_em), ant = i && l[i - 1].data === r.data ? l[i - 1] : null;
          return { id: r.id, data: r.data, equipa: t.nome, area_id: r.area_id, produtor: ar.produtor, comunidade: ar.comunidade, vivas: ar.vivas, instaladas: ar.instaladas, area_m2: null, plantas: r.plantas_regadas, pessoas: r.pessoas, entrada_em: r.entrada_em, agua_em: r.agua_em, saida_em: r.saida_em,
            espera_min: esp, rega_min: rg, ritmo: r.pessoas > 0 && rg > 0 ? Math.round(r.plantas_regadas / (r.pessoas * rg / 60)) : null, desloc_min: ant ? mins(ant.saida_em, r.entrada_em) : null, dist_m: null }; });
        regas.push(...rs); const d = rs.filter((r) => r.desloc_min != null && r.desloc_min <= 60);
        eqs.push({ equipa: t.nome, regas: rs.length, plantas: rs.reduce((s2, r) => s2 + r.plantas, 0), plantas_campo: Math.round(rs.reduce((s2, r) => s2 + r.plantas, 0) / rs.length), espera_med: med(rs.map((r) => r.espera_min)), rega_med: med(rs.map((r) => r.rega_min)), ritmo_med: med(rs.map((r) => r.ritmo)), desloc_med: med(d.map((r) => r.desloc_min)), desloc_n: d.length, dist_med: null, pausas: rs.filter((r) => r.desloc_min > 60).length }); });
      return { equipas: eqs, regas }; },
    membros_lista: () => (['activista', 'tecnico', 'supervisor', 'gestor', 'director', 'me'].includes(papel) ? membros().filter((m) => m.activo && (act() ? m.activista_id === A1 : !vis() || vis().includes(m.activista_id))).map((m) => {
      const p = (DB.presencas || []).find((x) => x.activista_id === m.activista_id && x.data === dia(0)); return { ...m, presente_hoje: p ? p.presentes.includes(m.id) : null }; }) : null),
    gravar_membro: (a) => { const l = membros(); let m = l.find((x) => x.id === a.p_id); const antes = m ? m.activista_id : null;
      if (!m) { m = { id: a.p_id, activista_id: a.p_activista, equipa_rh: a.p_activista, nome: a.p_nome, contrato: null, inicio: null, fim: null, activo: true }; l.push(m); }
      Object.assign(m, { activista_id: a.p_activista, nome: a.p_nome, activo: a.p_activo !== false });
      [antes, a.p_activista].filter(Boolean).forEach((id) => { const t = DB.activistas.find((x) => x.id === id); if (t) t.equipa_tamanho = 1 + l.filter((x) => x.activo && x.activista_id === id).length; });
      guardarDB(); return { id: m.id }; },
    gravar_presencas2: (a) => { const r = RPC.gravar_presencas(a); const p = DB.presencas.find((x) => x.activista_id === a.p_activista && x.data === a.p_data); if (p) p.ausente = a.p_activista_presente === false; return { pessoas: r.pessoas - (p && p.ausente ? 1 : 0) }; },   // v171
    ausentes_hoje: () => (DB.presencas || []).filter((x) => x.data === dia(0) && x.ausente).map((x) => x.activista_id),
    gravar_presencas: (a) => { DB.presencas ||= []; DB.presencas = DB.presencas.filter((x) => !(x.activista_id === a.p_activista && x.data === a.p_data));
      const ok = (a.p_presentes || []).filter((id) => membros().some((m) => m.id === id && m.activista_id === a.p_activista));
      DB.presencas.push({ id: a.p_id, activista_id: a.p_activista, data: a.p_data, presentes: ok, outros: a.p_outros || 0 }); guardarDB(); return { pessoas: 1 + ok.length + (a.p_outros || 0) }; },
    // v156: «O meu dia» do técnico e do supervisor de exemplo, «Fechar o dia» e confirmar regas com ⚠️
    meu_dia: (a0 = {}) => {
      if (!['tecnico', 'supervisor'].includes(papel)) return null;
      const hoje = (a0 && a0.p_data) || dia(0), ids = vis(), est = estadoRonda();   // v249: «O meu dia» de outro dia
      const eqs = DB.activistas.filter((t) => ids.includes(t.id) && DB.areas.some((a) => a.activista_id === t.id)).map((t) => {
        const l = reais().filter((r) => r.activista_id === t.id && r.data === hoje), ms = DB.dsr.filter((d) => !d.removido && d.activista_id === t.id && d.data <= hoje && (d.ate || d.data) >= hoje), sr = ms.map((d) => d.motivo);
        return { id: t.id, nome: t.nome, comunidade: t.comunidade_principal, sem_telefone: false, regas: l.length, plantas: l.reduce((x, r) => x + r.plantas_regadas, 0),
          chegada: l.map((r) => r.entrada_em).sort()[0] || null, sem_rega: sr.length ? sr.join(', ') : null, comecou: null,
          agua: ((DB.agua || []).filter((w) => w.activista_id === t.id && w.data === hoje).map((w) => w.em).sort()[0]) || null,   // v235
          actividade: (() => { const l = (DB.act || []).filter((x) => x.activista_id === t.id && x.data === hoje && !x.removido); return l.length ? { campos: new Set(l.map((x) => x.area_id)).size, cavaroda: l.reduce((n, x) => n + (x.cavaroda || 0), 0), mulching: l.reduce((n, x) => n + (x.mulching || 0), 0) } : null; })(),
          motivos: ms.map((d) => ({ id: d.id, motivo: d.motivo, descricao: d.descricao, sem_act: d.sem_act || null, todo_dia: d.todo_dia, data: d.data, ate: d.ate || null, quem: d.quem, papel_quem: d.papel_quem || 'tecnico',
            criado_em: d.criado_em, por_confirmar: d.papel_quem === 'activista' && !d.confirmado_em, confirmado_nome: d.confirmado_nome || null, confirmado_em: d.confirmado_em || null })) }; });
      const base = (a) => (a.vivas > 0 ? a.vivas : a.instaladas) || 0;
      const alertas = reais().filter((r) => ids.includes(r.activista_id) && r.data <= hoje && !r.alerta_confirmado_em && !r.plantas_corrigidas_em && r.plantas_regadas > base(area(r.area_id)))
        .map((r) => ({ registo_id: r.id, data: r.data, area_id: r.area_id, produtor: area(r.area_id).produtor, equipa: nomeAct(r.activista_id), plantas: r.plantas_regadas, base: base(area(r.area_id)), ritmo: null, mediana: null, tipo: 'mais_que_base' }))
        .concat(reais().filter((r) => ids.includes(r.activista_id) && !r.foto_confirmada_em && r.fotos_origem && Object.values(r.fotos_origem).some((f) => f && f.tirada && String(f.tirada).slice(0, 10) !== r.data))
          .map((r) => ({ registo_id: r.id, data: r.data, area_id: r.area_id, produtor: area(r.area_id).produtor, equipa: nomeAct(r.activista_id), plantas: r.plantas_regadas, base: base(area(r.area_id)), ritmo: null, mediana: null, tipo: 'foto_data', fotos: r.fotos_origem })));
      const comunidades = papel === 'tecnico' ? ['Exemplo Norte'] : ['Exemplo Norte', 'Exemplo Sul'];
      return { data: hoje, hora_chegada: '06:00', trabalho_inicio: dia(0), fechado_em: (DB.fechos || {})[EU + hoje] || null, equipas: eqs, alertas,
        monitoria_hoje: DB.amostras.filter((m) => m.verificador_id === EU && m.data_rega >= dia(1) && !DB.monitorias.some((o) => o.amostra_id === m.id)).length, monitoria_falhas_ontem: 0,
        sem_equipa: DB.areas.filter((a) => !a.activista_id && comunidades.includes(a.comunidade)).length,
        por_aprovar: DB.areas.filter((a) => a.poligono_proposto && ids.includes(a.activista_id)).map((a) => ({ area_id: a.id, produtor: a.produtor, comunidade: a.comunidade, equipa: nomeAct(a.activista_id), area_m2: a.area_m2_proposta, proposta_em: a.proposta_em, quem: nomeAct(a.activista_id) })),
        por_terminar: est.filter((e) => e.por_terminar && ids.includes(area(e.area_id).activista_id)).map((e) => { const a = area(e.area_id); return { area_id: a.id, produtor: a.produtor, equipa: nomeAct(a.activista_id), base: base(a), regadas: e.plantas_ronda, data: e.data_parcial }; }) };
    },
    fechar_dia: () => { const hoje = dia(0), m = RPC.meu_dia(); const falta = (m?.equipas || []).filter((e) => !e.regas && !e.sem_rega && !e.actividade);
      if (falta.length) throw Object.assign(new Error('Ainda sem rega nem motivo: ' + falta.map((e) => e.nome).join(', ')), { erro400: true });
      (DB.fechos ||= {})[EU + hoje] = new Date().toISOString(); return DB.fechos[EU + hoje]; },
    confirmar_rega2: (a) => { const r = DB.registos.find((x) => x.id === a.p_id); if (!r) return null;
      const ar = DB.areas.find((x) => x.id === r.area_id) || {}; const base = ar.vivas > 0 ? ar.vivas : (ar.instaladas || 0); const v = a.p_vivas;
      if (base > 0 && r.plantas_regadas > base && v != null && v < r.plantas_regadas) throw Object.assign(new Error(`Contou ${v} plantas vivas, menos do que as ${r.plantas_regadas} regadas. Corrija as plantas regadas na ficha do campo.`), { erro400: true });
      Object.assign(r, { alerta_confirmado_em: new Date().toISOString(), alerta_confirmado_nota: a.p_nota, alerta_vivas_contadas: v ?? null });
      let rc = 'nao';
      if (v != null && v !== base) { if (DB.recontagens.some((x) => x.area_id === r.area_id && ['por_encaminhar', 'encaminhada', 'enviada', 'recusada'].includes(x.estado))) rc = 'ja_havia';
        else { DB.recontagens.push({ id: uid(), area_id: r.area_id, motivo: `Rega com ${r.plantas_regadas} plantas regadas: contou ${v} plantas vivas; a base tem ${base}.`, estado: 'por_encaminhar', pedido_em: new Date().toISOString(), pedido_por: EU, oficial_id: null }); rc = 'pedida'; } }
      return { recontagem: rc }; },
    anular_aprovacao_plano: () => null,
    editar_plano: () => null, pedir_plano_novo: () => null, cancelar_pedido_plano: () => null,   // v264: os planos não entram na simulação
    gestao_equipa_campo: () => null,
    motivos_anteriores: () => [],   // v224   // v223: painel só do gestor principal, não existe na simulação
    confirmar_foto_rega: (a) => { const r = DB.registos.find((x) => x.id === a.p_id); if (r) { r.foto_confirmada_em = new Date().toISOString(); r.foto_confirmada_nota = a.p_nota; } return null; },
    confirmar_rega: (a) => { const r = DB.registos.find((x) => x.id === a.p_id); if (r) { r.alerta_confirmado_em = new Date().toISOString(); r.alerta_confirmado_nota = a.p_nota; } return null; },
    // v156: medir a área: o activista deixa a área por aprovar; técnico, supervisor e gestor gravam o limite
    gravar_poligono: (a) => { const ar = area(a.p_area); if (!ar.id || !Array.isArray(a.p_pontos)) return null; const m2 = areaM2(a.p_pontos);
      if (papel === 'activista') Object.assign(ar, { poligono_proposto: a.p_pontos, area_m2_proposta: m2, proposta_em: a.p_medido_em || new Date().toISOString() });
      else { Object.assign(ar, { poligono: a.p_pontos, area_m2: m2, limites_abertos: false }); if (ar.latitude == null) { const c = centro(a.p_pontos); ar.latitude = c[1]; ar.longitude = c[0]; } }
      return null; },
    monitoria_falhas: () => [], painel_cumprimento: () => null, painel_nunca_agua: () => null, painel_meta_causas: () => null, painel_plantas_vivas: () => null, lista_campos_rega: () => [], meta_por_explicar: () => [], gravar_meta_motivo: () => null,
    // v156: sugestões ficam na base de exemplo (antes iam para o servidor verdadeiro; Valdo, 30/10/2026: o que se faz na apresentação não entra no servidor)
    enviar_sugestao2: (a) => novaSugestao(a), enviar_sugestao3: (a) => novaSugestao(a),
    avaliar_sugestao: (a) => { const x = (DB.sugestoes || []).find((y) => y.id === a.p_id); if (x) Object.assign(x, { estado: a.p_estado, nota: a.p_nota ?? x.nota, avaliada_em: new Date().toISOString() }); return null; },
    // v156: manutenção (cava-roda e mulching) em Exemplo Sul
    manutencao_campos: () => manutCampos(),
    manutencao_registos_campo: (a) => (DB.manut || []).filter((x) => x.area_id === a.p_area && !x.removido).sort((x, y) => y.feito_em.localeCompare(x.feito_em)).map((x) => ({ ...x, quem: nomeU(x.feito_por) })),
    gravar_manutencao: (a) => { (DB.manut ||= []).push({ id: a.p_id, area_id: a.p_area, data: a.p_data, cavaroda: a.p_cavaroda, mulching: a.p_mulching, pessoas: a.p_pessoas ?? null, obs: a.p_obs || null, foto_path: a.p_foto || null, feito_por: EU, feito_em: a.p_em || new Date().toISOString() });
      const ar = area(a.p_area), pl = (ar.vivas > 0 ? ar.vivas : ar.instaladas) || 0; if (a.p_cavaroda < pl || a.p_mulching < pl) DB.manutFeitos = (DB.manutFeitos || []).filter((f) => f.area_id !== a.p_area); return null; },
    remover_manutencao: (a) => { const x = (DB.manut || []).find((y) => y.id === a.p_id); if (x) x.removido = true; return null; },
    marcar_manutencao_feita: (a) => { DB.manutFeitos = (DB.manutFeitos || []).filter((f) => f.area_id !== a.p_area); if (a.p_feito) DB.manutFeitos.push({ area_id: a.p_area, feito: true, marcado_em: a.p_em || new Date().toISOString(), marcado_por: EU }); return null; },
    painel_dias_trabalho: () => null,   // v318
    painel_manutencao2: (a) => RPC.painel_manutencao(a),
    painel_manutencao_dia: (a) => { if (['activista', 'oficial_me'].includes(papel)) return null;   // v322: cava-roda e mulching por dia, comunidade e equipa
      const m = new Map(); for (const x of (DB.act || []).filter((x) => !x.removido && (!a?.p_de || x.data >= a.p_de) && (!a?.p_ate || x.data <= a.p_ate))) {
        const ar = (DB.areas || []).find((y) => y.id === x.area_id) || {}, eq = ((DB.activistas || []).find((y) => y.id === x.activista_id) || {}).nome || 'Sem equipa';
        const k = x.data + '|' + (ar.comunidade || '—') + '|' + eq, o = m.get(k) || { data: x.data, comunidade: ar.comunidade || '—', equipa: eq, campos: 0, cavaroda: 0, mulching: 0, _a: new Set() };
        o._a.add(x.area_id); o.campos = o._a.size; o.cavaroda += x.cavaroda || 0; o.mulching += x.mulching || 0; m.set(k, o); }
      return [...m.values()].map(({ _a, ...o }) => o).sort((p, q) => p.data.localeCompare(q.data)); },   // v317: todas as comunidades (na simulação, a manutenção está desligada)
    painel_manutencao: (a) => { const M = manutCampos(); if (!M) return null; const C = M.campos, pl = (c) => c.plantas || 0;
      const por_comunidade = [...new Set(C.map((c) => c.comunidade))].map((com) => { const l = C.filter((c) => c.comunidade === com), e = (c) => (c.feito ? 'feito' : c.cavaroda == null ? 'por' : c.cavaroda >= pl(c) && c.mulching >= pl(c) ? 'completo' : 'curso');
        return { comunidade: com, campos: l.length, feitos: l.filter((c) => e(c) === 'feito').length, completos: l.filter((c) => e(c) === 'completo').length, em_curso: l.filter((c) => e(c) === 'curso').length, por_fazer: l.filter((c) => e(c) === 'por').length,
          plantas: l.reduce((x, c) => x + pl(c), 0), cavaroda: l.reduce((x, c) => x + Math.min(c.cavaroda || 0, pl(c)), 0), mulching: l.reduce((x, c) => x + Math.min(c.mulching || 0, pl(c)), 0) }; });
      const dias = {}; (DB.manut || []).filter((x) => !x.removido && naData(x.data, a.p_de, a.p_ate)).forEach((x) => { const d = (dias[x.data] ||= { data: x.data, campos: new Set(), cavaroda: 0, mulching: 0, pessoas: 0 }); d.campos.add(x.area_id); d.cavaroda += x.cavaroda; d.mulching += x.mulching; d.pessoas += x.pessoas || 0; });
      return { por_comunidade, por_dia: Object.values(dias).sort((x, y) => x.data.localeCompare(y.data)).map((d) => ({ ...d, campos: d.campos.size })) }; },
    painel_zonas: () => [],
    painel_chuva: (a) => DB.chuva.filter((c) => naData(c.data, a.p_de, a.p_ate)).map((c) => ({ data: c.data, comunidade: c.comunidade, zona: c.zona, mm: c.mm, registos: 1, fotos: papel === 'cliente' ? undefined : [{ path: c.foto, mm: c.mm, lida_em: c.lida_em, activista: c.activista }] })),
    painel_constrangimentos: (a) => DB.constr.map((c) => { const r = DB.registos.find((x) => x.id === c.registo_id); if (!r || r.teste || !naData(r.data, a.p_de, a.p_ate)) return null; const ar = area(r.area_id);
      return { data: r.data, tipo: c.tipo, descricao: c.descricao, area_id: r.area_id, produtor: ar.produtor, comunidade: ar.comunidade, zona: null, activista: nomeAct(r.activista_id), plantas_regadas: r.plantas_regadas, plantas_campo: ar.vivas }; }).filter(Boolean),
    painel_testes: () => null, painel_plantas_marcadas: () => null, painel_medicoes: () => null,
    coqueiros_lista: () => null, planos_lista: () => [], testes_equipa: () => [], plantas_por_campo: () => [], regas_sem_motivo: () => [],
    minhas_respostas: () => (DB.sugestoes || []).filter((x) => x.perfil_id === EU && ['feita', 'aprovada', 'recusada'].includes(x.estado)).map((x) => ({ id: x.id, texto: x.texto, estado: x.estado, nota: x.nota, avaliada_em: x.avaliada_em })),
    minhas_sugestoes_feitas: () => [], avisos_monitoria: () => [], visitas_painel_resumo: () => [],
    sugestoes_lista: () => (papel === 'gestor' ? { sugestoes: [...(DB.sugestoes || [])].sort((x, y) => y.criada_em.localeCompare(x.criada_em)), problemas: [] } : null),
    areas_fora_plano2: () => ({ fora: [], na_rega: [] }), areas_fora_plano: () => [], medicoes_alvo: () => [],
    // ---- o que muda a base de exemplo ----
    encaminhar_recontagem2: (a) => { const r = DB.recontagens.find((x) => x.id === a.p_id); if (r) Object.assign(r, { estado: 'encaminhada', oficial_id: a.p_oficial, encaminhada_em: a.p_em || new Date().toISOString() }); return null; },
    enviar_recontagem2: (a) => { const r = DB.recontagens.find((x) => x.id === a.p_id); if (r) Object.assign(r, { estado: 'enviada', vivas: a.p_vivas, mortas: a.p_mortas, foto_path: a.p_foto, foto_campo_path: a.p_foto_campo, lat: a.p_lat, lon: a.p_lon, precisao_m: a.p_precisao, contada_em: a.p_em, enviada_em: new Date().toISOString(), navuna: a.p_navuna ?? null }); return null; },
    enviar_recontagem3: (a) => RPC.enviar_recontagem2(a),        // v170: a app usa a 3 desde a v122 (com o NAVUNA); faltava na apresentação
    validar_recontagem2: (a) => { const r = DB.recontagens.find((x) => x.id === a.p_id); if (!r) return null;
      if (a.p_validar && (r.estado !== 'enviada' || r.vivas == null)) { const e = new Error('A recontagem ainda não foi enviada pelo oficial.'); e.erro400 = true; throw e; }   // v170: como o servidor
      if (a.p_validar) { const ar = area(r.area_id); Object.assign(r, { estado: 'validada', validada_em: a.p_em || new Date().toISOString(), vivas_antes: ar.vivas }); ar.vivas = r.vivas; }
      else Object.assign(r, { estado: 'recusada', recusa_motivo: a.p_motivo, recusada_em: new Date().toISOString(), navuna: null }); return null; },
    cancelar_recontagem: (a) => { const r = DB.recontagens.find((x) => x.id === a.p_id); if (r) r.estado = 'cancelada'; return null; },
    pedir_recontagem2: (a) => { if (!DB.recontagens.some((x) => x.id === a.p_id)) DB.recontagens.push({ id: a.p_id, area_id: a.p_area, motivo: a.p_motivo, estado: a.p_oficial && ['me', 'gestor'].includes(papel) ? 'encaminhada' : 'por_encaminhar', pedido_em: a.p_em || new Date().toISOString(), pedido_por: EU, oficial_id: ['me', 'gestor'].includes(papel) ? a.p_oficial || null : null }); return null; },
    gravar_queimada2: (a) => { if (!DB.queimadas.some((x) => x.id === a.p_id)) { DB.queimadas.push({ id: a.p_id, area_id: a.p_area, data: a.p_data, observacao: a.p_obs || null, foto_path: a.p_foto || null, registada_por: EU, registada_em: new Date().toISOString(), plantas_afectadas: a.p_afectadas, plantas_mortas: a.p_mortas ?? null, removida: false });
      DB.recontagens.push({ id: uid(), area_id: a.p_area, queimada_id: a.p_id, motivo: 'Queimada', estado: 'por_encaminhar', pedido_em: new Date().toISOString(), pedido_por: EU, oficial_id: null }); } return null; },
    // v340: campos candidatos 2027 (simulação: 4 candidatos de exemplo na comunidade Exemplo Norte, prioritária)
    candidatos_lista: () => {
      if (['cliente', 'oficial_me'].includes(papel)) return [];
      DB.cand ||= [['PrX000001', 'Produtor Candidato Um', true], ['PrX000002', 'Produtora Candidata Dois', false], ['PrX000003', 'Produtor Candidato Três', false], ['PRIO-1', 'Produtor Prioritário Exemplo', true]]
        .map(([id, nome, pri]) => ({ id, nome, comunidade: 'Exemplo Norte', data_registo: dia(9), data_lista: dia(12), data_engajamento: dia(20), prioritario: pri }));
      const R = DB.candReg || [];
      return DB.cand.map((c) => { const mine = R.filter((r) => r.candidato_id === c.id && !r.removido).sort((x, y) => (x.feito_em < y.feito_em ? 1 : -1));
        const dec = mine.find((r) => r.tipo === 'tecnico' || (r.tipo === 'navuna' && !r.aprovacao) || r.aprovacao === 'aprovado');   // v373
        return { ...c, engajamento_com: false, fase1: true, com_prioritaria: true, tecnico: NOMES.tecnico, supervisor: NOMES.supervisor, estado: dec?.estado || null, motivo: dec?.motivo || null, estado_em: dec?.feito_em || null,
          condicional_vencido: false, area_id: null, por_aprovar: mine.filter((r) => r.aprovacao === 'por_aprovar').length,
          ultimo: mine[0] ? { id: mine[0].id, tipo: mine[0].tipo, estado: mine[0].estado, feito_em: mine[0].feito_em, quem: mine[0].quem, aprovacao: mine[0].aprovacao, dist_m: mine[0].dist_m, meu: mine[0].papel === papel } : null,
          // v354: medição no NAVUNA (quem mediu) e os 4 critérios
          navuna: (() => { const n = mine.find((r) => r.tipo === 'navuna'); return n ? { por: U[n.papel] || null, quem: n.quem, em: n.feito_em, id: n.id, aprovacao: n.aprovacao || null, papel: n.papel } : null; })(),
          criterios_ok: mine.some((r) => (r.tipo === 'tecnico' || r.aprovacao === 'aprovado') && r.criterios && ['agua', 'limpo', 'queimada', 'corte'].every((k) => r.criterios[k])) }; });
    },
    candidatos_comunidades_nomes: () => ['Exemplo Norte', 'Exemplo Sul'],
    criar_candidato: (a) => { if (!DB.cand) RPC.candidatos_lista(); if (DB.cand.some((c) => c.id === a.p_id)) return { ja: true, id: a.p_id };
      const nn = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
      const ig = DB.cand.find((c) => c.comunidade === a.p_comunidade && nn(c.nome) === nn(a.p_nome));
      if (ig && !a.p_foto_bi) throw new Error(`Há um produtor com o mesmo nome nesta comunidade: ${ig.nome} (${ig.id}). Se é outra pessoa, junte a fotografia do BI`);
      DB.cand.push({ id: a.p_id, nome: a.p_nome, comunidade: a.p_comunidade, data_registo: dia(0), prioritario: true, na_app: true, criado_por_nome: NOMES[papel], criado_em: new Date().toISOString(), foto_bi: a.p_foto_bi || null, parecidos: a.p_parecidos || null }); return { ok: true, id: a.p_id }; },
    candidato_registos: (a) => (DB.candReg || []).filter((r) => r.candidato_id === a.p_cand && !r.removido).map((r) => ({ ...r, meu: r.papel === papel })).reverse(),
    gravar_candidato_registo: (a) => { const p = a.p; DB.candReg ||= []; if (DB.candReg.some((r) => r.id === p.id)) return { ja: true };
      const tipo = papel === 'activista' ? 'preliminar' : 'tecnico';
      DB.candReg.push({ ...p, tipo, papel, quem: NOMES[papel], aprovacao: tipo === 'preliminar' ? 'por_aprovar' : null, dist_m: p.dist_m ?? 0, removido: false }); return { ok: true, tipo }; },
    aprovar_candidato_registo: (a) => { const r = (DB.candReg || []).find((x) => x.id === a.p_id); if (!r) throw new Error('Validação preliminar não encontrado');
      Object.assign(r, { aprovacao: a.p_aprovar ? 'aprovado' : 'desaprovado', aprovado_por: NOMES[papel], aprovado_em: a.p_em || new Date().toISOString(), aprovacao_motivo: a.p_motivo }); return { ok: true }; },
    remover_candidato_registo: () => null,
    // v371: só as validações preliminares por aprovar (cartão do «O meu dia» e do Hoje do gestor)
    painel_candidatos: () => ({ por_aprovar: (DB.candReg || []).filter((r) => r.aprovacao === 'por_aprovar' && !r.removido).map((r) => { const c = (DB.cand || []).find((x) => x.id === r.candidato_id) || {};
      return { id: r.id, candidato_id: r.candidato_id, nome: c.nome, comunidade: c.comunidade, quem: r.quem, feito_em: r.feito_em || new Date().toISOString() }; }) }),
    // v350: ligações aos produtores (simulação: 4 produtores de exemplo com boa sobrevivência; a lista da limpeza vem dos candidatos condicionais)
    // v352: situação das tentativas (3 sem resposta, ou número errado → visita do activista) e número novo por confirmar
    ligacoes_lista: () => {
      if (!['ligacoes', 'gestor', 'director', 'me'].includes(papel)) return null;
      DB.lig ||= []; DB.ligSob ||= [['PRX100001', 'Produtor Sobrevivência Um', 'Exemplo Norte', 0.96, 1], ['PRX100002', 'Produtora Sobrevivência Dois', 'Exemplo Norte', 0.9, 1], ['PRX100003', 'Produtor Sobrevivência Três', 'Exemplo Sul', 0.82, 2], ['PRX100004', 'Produtora Sobrevivência Quatro', 'Exemplo Sul', 0.78, 2]]
        .map(([id, nome, com, taxa, fase], i) => ({ alvo: id, pr: 'Pr' + id.slice(2), nome, comunidade: com, taxa, fase, vivas: 120 - i * 10, ordem: i + 1, tem_telefone: true, telefone: null }));
      const h = dia(0), est = (lista, alvo) => { const L = DB.lig.filter((l) => l.lista === lista && l.alvo === alvo && !l.removida).sort((x, y) => (x.feita_em < y.feita_em ? 1 : -1));
        return { n: L.length, atendidas: L.filter((l) => ['produtor', 'familia'].includes(l.contacto)).length, ultima: L[0] ? { ...L[0], quem: L[0].quem } : null, proxima: L[0]?.proxima || null, candidato: L.map((l) => l.candidato_criado).find(Boolean) || null }; };
      RPC.candidatos_lista(); const R = DB.candReg || [];
      const limpeza = (DB.cand || []).map((c) => { const dec = R.filter((r) => r.candidato_id === c.id && !r.removido && (r.tipo === 'tecnico' || r.aprovacao === 'aprovado')).sort((x, y) => (x.feito_em < y.feito_em ? 1 : -1))[0];
        return dec && (dec.estado === 'condicional' || (dec.so_ponto && dec.estado !== 'validado')) ? { alvo: c.id, nome: c.nome, comunidade: c.comunidade, estado: dec.estado, motivo: dec.motivo || null, condicao: dec.condicao || null, so_ponto: !!dec.so_ponto, visita_em: dec.feito_em, visita_por: dec.quem, telefone: null, tem_telefone: !!dec.telefone_produtor, ...est('limpeza', c.id) } : null; }).filter(Boolean);
      const ord = (x) => (x.visita || x.sem_telefone ? 2 : x.n === 0 || (x.proxima && x.proxima <= h) ? 0 : 1);
      const mais = (l, x) => ({ ...x, ...sitLig(l, x.alvo) });   // v352
      return { hoje: h, tentativas: 3, limpeza: limpeza.map((x) => mais('limpeza', x)).sort((a, b) => ord(a) - ord(b)), interesse: DB.ligSob.map((o) => mais('interesse', { ...o, ...est('interesse', o.alvo) })).sort((a, b) => ord(a) - ord(b) || a.ordem - b.ordem) };
    },
    ligacoes_feitas: () => { if (!['ligacoes', 'gestor', 'director', 'me'].includes(papel)) return null; RPC.ligacoes_lista();   // v376
      return DB.lig.filter((l) => !l.removida).map((l) => { const o = (l.lista === 'interesse' ? DB.ligSob.find((x) => x.alvo === l.alvo) : (DB.cand || []).find((c) => c.id === l.alvo)) || {}; return { ...l, nome: o.nome, comunidade: o.comunidade }; }).sort((x, y) => (x.feita_em < y.feita_em ? 1 : -1)); },
    gravar_ligacao: (a) => { const p = a.p; DB.lig ||= []; if (DB.lig.some((l) => l.id === p.id)) return { ja: true, id: p.id };
      const at = ['produtor', 'familia'].includes(p.contacto), r = p.respostas || {}; let cand = null;
      if (p.lista === 'interesse' && at && r.quer === 'sim') { RPC.candidatos_lista(); const o = (DB.ligSob || []).find((x) => x.alvo === p.alvo);
        if (o) { cand = o.pr; if (!DB.cand.some((c) => c.id === cand)) DB.cand.push({ id: cand, nome: o.nome, comunidade: o.comunidade, data_registo: null, prioritario: ['campo', 'perto', 'sim'].includes(r.agua), origem: 'ligacao' }); } }
      if (p.telefone_novo) { DB.ligTel ||= []; DB.ligTel.push({ id: p.id + '-tel', lista: p.lista, alvo: p.alvo, telefone: p.telefone_novo, estado: 'por_confirmar', criado_em: p.feita_em }); }   // v352
      const prox = p.proxima || (['nao_atendeu', 'sem_rede'].includes(p.contacto) ? dia(-1) : p.lista === 'limpeza' && ['parte', 'nao'].includes(r.limpou) ? r.ate : p.lista === 'interesse' && r.quer === 'pensar' ? r.voltar : null) || null;
      DB.lig.push({ ...p, respostas: at ? r : {}, proxima: prox, quem: NOMES[papel], feito_por: EU, candidato_criado: cand, removida: false }); return { ok: true, id: p.id, proxima: prox, candidato: cand }; },
    remover_ligacao: (a) => { const l = (DB.lig || []).find((x) => x.id === a.p_id); if (l) l.removida = true; return { ok: true }; },
    ligacoes_limpos: () => { if (!['tecnico', 'supervisor', 'gestor', 'director', 'me'].includes(papel)) return []; RPC.candidatos_lista(); const ult = new Map();
      for (const l of (DB.lig || []).filter((x) => x.lista === 'limpeza' && !x.removida && ['produtor', 'familia'].includes(x.contacto)).sort((x, y) => (x.feita_em < y.feita_em ? -1 : 1))) ult.set(l.alvo, l);
      return [...ult.values()].filter((l) => l.respostas?.limpou === 'sim' && !(DB.candReg || []).some((r) => r.candidato_id === l.alvo && !r.removido && r.tipo === 'tecnico' && r.feito_em > l.feita_em))
        .map((l) => { const c = DB.cand.find((x) => x.id === l.alvo) || {}; return { candidato_id: l.alvo, nome: c.nome, comunidade: c.comunidade, feita_em: l.feita_em, limpou: 'sim', dia_tecnico: l.respostas?.dia_tecnico || null, quem: l.quem }; }); },
    ligacoes_candidato: (a) => (DB.lig || []).filter((l) => !l.removida && ((l.lista === 'limpeza' && l.alvo === a.p_cand) || (l.lista === 'interesse' && l.candidato_criado === a.p_cand))).sort((x, y) => (x.feita_em < y.feita_em ? 1 : -1)),
    painel_ligacoes: () => null,
    // v352: contacto dos produtores no campo (simulação: o activista, o técnico e o supervisor vêem todos)
    ligacoes_campo: () => { if (!['activista', 'tecnico', 'supervisor', 'gestor'].includes(papel)) return null;
      const out = { visitas: [], telefones: [], sem_telefone: [] };
      for (const o of (DB.ligSob || [])) { const si = sitLig('interesse', o.alvo); if (si.visita) out.visitas.push({ lista: 'interesse', alvo: o.alvo, nome: o.nome, comunidade: o.comunidade, pr: o.pr, motivo: si.visita_errado ? 'numero_errado' : 'tentativas', n_sr: si.n_sr, desde: si.visita_desde, ult_visita: null }); }
      for (const t of (DB.ligTel || []).filter((x) => x.estado === 'por_confirmar')) { const o = (DB.ligSob || []).find((x) => x.alvo === t.alvo) || {}; out.telefones.push({ ...t, nome: o.nome || t.alvo, comunidade: o.comunidade, pr: o.pr, quem: NOMES.ligacoes }); }
      return out; },
    gravar_visita_ligacao: (a) => { const p = a.p; DB.ligVis ||= []; if (DB.ligVis.some((v) => v.id === p.id)) return { ja: true }; DB.ligVis.push({ ...p });
      if (p.resultado === 'telefone_novo') { DB.ligTel ||= []; DB.ligTel.push({ id: p.id + '-tel', lista: p.lista, alvo: p.alvo, telefone: p.telefone, estado: 'confirmado', criado_em: p.feito_em }); } return { ok: true, id: p.id }; },
    confirmar_telefone_ligacao: (a) => { const t = (DB.ligTel || []).find((x) => x.id === a.p_id); if (t && t.estado === 'por_confirmar') t.estado = a.p_certo ? 'confirmado' : 'errado'; return { ok: true }; },
    painel_candidatos_mudas: () => null,
    // v341: acompanhamento individual (simulação: Activista Exemplo, metas por definir; pode o supervisor e o gestor)
    planos_individuais_lista: () => { const P = piPlano(); if (!P) return []; const seg = (() => { const x = new Date(); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toLocaleDateString('sv-SE'); })();
      const D = piDias(P).filter((d) => d.data >= seg);
      return [{ ...piJson(P), semana: { de: seg, dias: D.length, com_registo: D.filter((d) => d.n_reg > 0).length, prelim: D.reduce((s, d) => s + d.prelim, 0), aprov: D.reduce((s, d) => s + d.aprov, 0), desaprov: D.reduce((s, d) => s + d.desaprov, 0), por_aprovar: D.reduce((s, d) => s + d.por_aprovar, 0) } }]; },
    plano_individual: (a) => { const P = piPlano(); if (!P || P.id !== a.p_id) return null; return { ...piJson(P), dias: piDias(P), pontos: [...(P.pontos || [])].sort((x, y) => (x.semana < y.semana ? 1 : -1)) }; },
    gravar_metas_individuais: (a) => { const P = piPlano(); if (!P || !['supervisor', 'gestor'].includes(papel)) throw new Error('Só o supervisor da equipa ou o gestor define as metas');
      if (a.p_metas) Object.assign(P, { metas: a.p_metas, metas_por_nome: NOMES[papel], metas_em: new Date().toISOString() }); if (a.p_foto) Object.assign(P, { foto_assinada: a.p_foto, assinada_em: new Date().toISOString() }); guardarDB(); return { ok: true }; },
    gravar_ponto_situacao: (a) => { const P = piPlano(); if (!P || !['supervisor', 'gestor'].includes(papel)) throw new Error('Só o supervisor da equipa ou o gestor escreve o ponto de situação');
      const x = new Date(a.p_semana + 'T12:00:00'); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); const seg = x.toLocaleDateString('sv-SE');
      P.pontos = (P.pontos || []).filter((y) => y.semana !== seg); P.pontos.push({ id: a.p_id, semana: seg, avaliacao: a.p_avaliacao, grupos_nota: a.p_grupos_nota, texto: a.p_texto, feito_em: new Date().toISOString(), feito_por_nome: NOMES[papel] }); guardarDB(); return { ok: true }; },
    terminar_plano_individual: () => null, criar_plano_individual: () => null,
    // v342: dúvidas e orientações (técnico → supervisor → coordenação) e painel do plano de melhoria
    duvidas_lista: () => { if (!['tecnico', 'supervisor', 'gestor', 'director', 'me'].includes(papel)) return [];
      const eu = papel === 'tecnico' ? NOMES.tecnico : papel === 'supervisor' ? NOMES.supervisor : null;
      return (DB.duv || []).filter((d) => ['gestor', 'director', 'me'].includes(papel) || d.autor_nome === eu || d.para_nome === eu)
        .map((d) => ({ ...d, minha: d.autor_nome === eu, para_mim: d.para_nome === eu, coord: false })).sort((x, y) => (x.criada_em < y.criada_em ? 1 : -1)); },
    gravar_duvida: (a) => { const p = a.p; DB.duv ||= []; if (DB.duv.some((d) => d.id === p.id)) return { ja: true };
      if (!['tecnico', 'supervisor'].includes(papel)) throw new Error('Só o técnico e o supervisor registam dúvidas');
      const para = papel === 'tecnico' ? NOMES.supervisor : null;
      DB.duv.push({ id: p.id, autor_nome: NOMES[papel], papel, categoria: p.categoria, texto: p.texto, foto_path: p.foto, area_id: p.area_id, para_nome: para, para: para ? 'sup' : null,
        estado: 'aberta', criada_em: p.em || new Date().toISOString(), passos: [] }); guardarDB(); return { ok: true, para }; },
    acao_duvida: (a) => { const d = (DB.duv || []).find((x) => x.id === a.p_duvida); if (!d) throw new Error('Dúvida não encontrada');
      if (d.passos.some((x) => x.id === a.p_id)) return { ja: true };
      const t = a.p_tipo, em = a.p_em || new Date().toISOString();
      if (t === 'resposta' || t === 'transmitida') d.estado = 'respondida'; else if (t === 'escalada') { d.estado = 'escalada'; d.escalada_em = em; }
      else if (t === 'esclarecida') d.estado = 'esclarecida'; else if (t === 'reaberta') d.estado = 'aberta'; else if (t === 'resposta_coord') { d.coord_resposta_em = em; d.estado = d.para ? 'escalada' : 'respondida'; }
      if (['resposta', 'escalada'].includes(t) && !d.primeira_resposta_em) d.primeira_resposta_em = em;
      d.passos.push({ id: a.p_id, tipo: t, texto: a.p_texto, em, quem: NOMES[papel], papel }); guardarDB(); return { ok: true }; },
    painel_plano_melhoria: () => { if (!['tecnico', 'supervisor', 'gestor', 'director', 'me'].includes(papel)) return null;
      const x = new Date(); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); const seg = x.toLocaleDateString('sv-SE');
      const dias = Math.max(1, Math.min(6, ((new Date().getDay() + 6) % 7) + 1)), D = DB.duv || [];
      const lin = (nome, p) => { const rec = p === 'supervisor' ? D.filter((d) => d.para_nome === nome) : [];
        const nr = rec.length ? Math.round(100 * rec.filter((d) => d.primeira_resposta_em).length / rec.length) / 10 : null, ns = rec.length ? Math.round(100 * rec.filter((d) => !d.escalada_em && ['respondida', 'esclarecida'].includes(d.estado)).length / rec.length) / 10 : null;
        const N = [0, 0, 0, nr, ns].filter((v) => v != null); return { perfil_id: p, nome, papel: p, semana: seg, dias, dias_com_registo: 0, n_presenca: 0, inicio_medio: null, fim_medio: null,
          fechou: 0, n_fecho: 0, campos: 0, n_campos: 0, alertas: 0, alertas_tratados: 0, n_alertas: null, duvidas: rec.length, n_resposta: nr, n_sem_escalar: ns,
          media: Math.round(10 * N.reduce((s, v) => s + v, 0) / N.length) / 10 }; };
      const L = [lin(NOMES.tecnico, 'tecnico'), lin(NOMES.supervisor, 'supervisor')].filter((l) => ['gestor', 'director', 'me'].includes(papel) || l.papel === papel || (papel === 'supervisor'));
      return { inicio: seg, fim: dia(0), presenca: '06:00–14:30', meta_campos: 5, horas_resposta: 24, linhas: L }; },
    areas_expansao_lista: () => [], areas_expansao_retiradas: () => null, definir_estado_expansao: () => null, gravar_registo_expansao: () => null, expansao_pontos: () => [], campos_em_expansao: () => [], gravar_evidencia_expansao: () => null, remover_evidencia_expansao: () => null, registos_expansao: () => [], remover_registo_expansao: () => null, retirar_areas_expansao: () => null, repor_area_expansao: () => null,   // v310: retirar só o gestor principal (fora da simulação)
    campos_projecto: () => null,   // v268: na simulação não há campos fora da rega
    aprovar_poligono: (a) => { const ar = area(a.p_area); if (ar.id && ar.poligono_proposto) { if (a.p_aprovar) { ar.poligono = ar.poligono_proposto; ar.area_m2 = ar.area_m2_proposta; ar.limites_abertos = false; ar.recusa_medicao_motivo = null; ar.recusa_medicao_em = null; ar.recusa_medicao_por = null; } else { ar.recusa_medicao_motivo = a.p_motivo || null; ar.recusa_medicao_em = new Date().toISOString(); ar.recusa_medicao_por = null; } ar.poligono_proposto = null; ar.area_m2_proposta = null; ar.proposta_em = null; } return null; },
    atribuir_area2: (a) => { const ar = area(a.p_area); if (ar.id) ar.activista_id = a.p_activista; return null; },
    // v247: a razão de não fazer cava-roda e mulching depois de «não houve rega»
    gravar_dia_sem_rega5: (a) => { const r = RPC.gravar_dia_sem_rega4(a); const d = DB.dsr.find((x) => x.id === a.p_id); if (d) d.sem_act = a.p_sem_act || null; return r; },
    gravar_dia_sem_rega4: (a) => { RPC.gravar_dia_sem_rega3(a); const d = DB.dsr.find((x) => x.id === a.p_id); if (d) { d.ate = a.p_ate && a.p_ate > a.p_data ? a.p_ate : null; if (papel !== 'activista') { d.confirmado_em = new Date().toISOString(); d.confirmado_nome = NOMES[papel]; } else d.papel_quem = 'activista'; } return { substituido: false }; },
    confirmar_dia_sem_rega: (a) => { const d = DB.dsr.find((x) => x.id === a.p_id); if (d) { d.confirmado_em = new Date().toISOString(); d.confirmado_nome = NOMES[papel]; d.confirmacao_nota = a.p_nota || null; } return { estado: 'confirmado' }; },
    gravar_dia_sem_rega3: (a) => { DB.dsr.push({ id: a.p_id, activista_id: a.p_activista, data: a.p_data, motivo: a.p_motivo, todo_dia: a.p_todo_dia, descricao: a.p_descricao || null, quem: NOMES[papel], user_id: EU, criado_em: new Date().toISOString(), foto_path: a.p_foto || null, area_id: a.p_area || null, entrada_em: a.p_entrada || null }); return null; },
    remover_dia_sem_rega: (a) => { const d = DB.dsr.find((x) => x.id === a.p_id); if (d) d.removido = true; return null; },
    corrigir_tuk_rega: (a) => { const r = DB.registos.find((x) => x.id === a.p_id); if (r) { r.tuk_codigo = a.p_codigo; r.tuk_outro = a.p_outro; r.tuk_chegada = a.p_chegada; r.tuk_corrigido_em = new Date().toISOString(); } return null; },
    painel_apoios: () => (['activista', 'oficial_me'].includes(papel) ? null : { regas: DB.registos.filter((r) => !r.teste && r.apoio_id && r.apoio_para).map((r) => { const a = DB.areas.find((x) => x.id === r.area_id) || {}, nm = (id) => (DB.activistas.find((x) => x.id === id) || {}).nome || null; return { data: r.data, campo: r.area_id, produtor: a.produtor, comunidade: a.comunidade, zona: a.zona || null, responsavel: nm(r.apoio_para), executor: nm(r.activista_id), plantas: r.plantas_regadas, pessoas: r.pessoas }; }), activos: (DB.apoios || []).filter((x) => !x.terminado_em).map((x) => { const nm = (id) => (DB.activistas.find((y) => y.id === id) || {}).nome || null; return { executor: nm(x.ajuda_activista_id), responsavel: nm(x.para_activista_id), campos: (x.area_ids || []).length, inicio: x.inicio, so_actividade: !!x.so_actividade }; }) }),
    painel_agua: () => null,
    meta_pendentes_equipa: () => [], gravar_meta_motivo2: () => ({ ok: true }),   // v246   // v245: água declarada e água das viagens (só no servidor)
    painel_tuktuks: () => (['activista', 'oficial_me'].includes(papel) ? null : { inicio: DB.registos.map((r) => r.data).sort()[0] || null, lista: ['03', '12', '20', '30', 'TTO1', 'TTO2', 'VGB1', 'VGB2'],
      chegadas: DB.registos.filter((r) => !r.teste && r.agua_em).map((r) => { const ar = area(r.area_id) || {}; return { data: r.data, hora: r.agua_em, equipa: nomeAct(r.activista_id), activista_id: r.activista_id, campo: r.area_id, produtor: ar.produtor, comunidade: ar.comunidade, zona: ar.zona, tuk: r.tuk_codigo || null, outro: r.tuk_outro || null, chegada: r.tuk_chegada || null, viagem: r.tuk_chegada === 'nova', corrigido: !!r.tuk_corrigido_em }; })
        .concat(DB.registos.filter((r) => !r.teste && Array.isArray(r.tuk_extra)).flatMap((r) => { const ar = area(r.area_id) || {}; return r.tuk_extra.map((x) => ({ data: r.data, hora: x.em, equipa: nomeAct(r.activista_id), activista_id: r.activista_id, campo: r.area_id, produtor: ar.produtor, comunidade: ar.comunidade, zona: ar.zona, tuk: x.codigo || null, outro: x.outro || null, chegada: 'nova', viagem: true, outra_volta: true, corrigido: false })); })) }),
    // v242: última chegada da água de hoje por equipa (a da rega ou outra volta)
    tuks_hoje: () => { const h = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10), m = {};
      for (const r of DB.registos) { if (r.teste || r.data !== h) continue;
        const l = [...(r.agua_em && r.tuk_chegada && r.tuk_chegada !== 'ja_estava' ? [{ em: r.agua_em, codigo: r.tuk_codigo, outro: r.tuk_outro }] : []), ...(Array.isArray(r.tuk_extra) ? r.tuk_extra : [])];
        for (const x of l) if ((x.codigo || x.outro) && (!m[r.activista_id] || m[r.activista_id].em < x.em)) m[r.activista_id] = { activista_id: r.activista_id, codigo: x.codigo || null, outro: x.outro || null, em: x.em, area_id: r.area_id }; }
      return Object.values(m).filter((x) => papel !== 'activista' || x.activista_id === A1); },
    corrigir_plantas_rega: (a) => { const r = DB.registos.find((x) => x.id === a.p_id); if (r) { if (r.plantas_originais == null) r.plantas_originais = r.plantas_regadas; r.plantas_regadas = a.p_plantas; r.plantas_corrigidas_em = new Date().toISOString(); } return null; },
  };
  const TABELAS = {
    perfis: () => [{ id: EU, nome: NOMES[papel], papel, activista_id: act(), titulo: null, gere_acessos: papel === 'gestor', trocar_senha: false, marca_coqueiros: false, so_teste: false }],
    activistas: () => DB.activistas, areas: () => areasVisiveis(), zonas: () => [], pocos: () => [], tuktuks: () => ['03', '12', '20', '30', 'TTO1', 'TTO2', 'VGB1', 'VGB2'].map((c, i) => ({ codigo: c, ordem: i, activo: true })), pluviometros: () => [{ id: 'demo-pluv', nome: 'Pluviómetro Exemplo', comunidade: 'Exemplo Norte', zona: null, lat: cfg.lat, lon: cfg.lon, ultima_leitura_origem: null }], coberturas: () => [], pessoas_acesso: () => [], plantas: () => [], config: () => [{ chave: 'monitoria_campos_por_dia', valor: 2 }, { chave: 'rega_activa', valor: !!DB.regaActiva }, { chave: 'plantio_campanha', valor: 2027 }, { chave: 'plantio_teste', valor: DB.pltTeste !== false }, { chave: 'plantio_doses', valor: { calcario: 0.2, superfosfato: 0.3, hidrogel: 0.02 } }],
    queimadas: () => DB.queimadas.filter((q) => !q.removida).map((q) => ({ removida: false, ...q })), /* v172: sem «removida» o filtro removida=eq.false deixava-a de fora */ registos_rega: () => DB.registos.filter((r) => !act() || r.activista_id === A1),
    jornadas: () => DB.jornadas, chuva: () => [], monitorias: () => [], constrangimentos: () => DB.constr,
  };
  function filtrar(linhas, q) {
    let out = linhas;
    for (const [c, v] of q.entries()) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'or'].includes(c)) continue;
      const i = v.indexOf('.'), opr = v.slice(0, i), val = v.slice(i + 1);
      const cmp = (x) => { const a = x[c]; if (opr === 'is') return val === 'null' ? a == null : String(a) === val; if (a == null) return false;
        const n1 = +a, n2 = +val, num = !isNaN(n1) && !isNaN(n2) && typeof a !== 'boolean';
        if (opr === 'eq') return String(a) === val; if (opr === 'neq') return String(a) !== val;
        if (opr === 'in') return val.replace(/^\(|\)$/g, '').split(',').includes(String(a));
        const d = num ? n1 - n2 : String(a).localeCompare(val);
        return opr === 'gt' ? d > 0 : opr === 'gte' ? d >= 0 : opr === 'lt' ? d < 0 : opr === 'lte' ? d <= 0 : true; };
      out = out.filter(cmp);
    }
    return out;
  }
  const resp = (b, st = 200, h = {}) => new Response(st === 204 || b === undefined ? null : JSON.stringify(b), { status: st, headers: { 'Content-Type': 'application/json', ...h } });
  const fotosMem = {};
  // v179 (01/11/2026, Valdo: a fotografia da queimada aparecia partida ao M&E): as fotografias da apresentação ficam numa base
  // própria do navegador, que sobrevive à troca de função (a troca recarrega a página e apaga a base do «telefone»)
  const FIDB = 'rega-coco-demo-fotos';
  const fotosDB = () => new Promise((ok, ko) => { const q = op.call(indexedDB, FIDB, 1); q.onupgradeneeded = () => q.result.createObjectStore('f'); q.onsuccess = () => ok(q.result); q.onerror = () => ko(q.error); });
  const fotoGuardar = async (k, blob) => { try { const db = await fotosDB(); await new Promise((ok) => { const t = db.transaction('f', 'readwrite'); t.objectStore('f').put(blob, k); t.oncomplete = ok; t.onerror = ok; }); db.close(); } catch {} };
  const fotoLer = async (k) => { try { const db = await fotosDB(); const b = await new Promise((ok) => { const q = db.transaction('f').objectStore('f').get(k); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); }); db.close(); return b; } catch { return null; } };
  const fotoUrl = async (p) => { if (fotosMem[p]) return fotosMem[p]; const b = await fotoLer(p); if (b) { fotosMem[p] = URL.createObjectURL(b); return fotosMem[p]; } return FOTO_EX; };
  async function demoFetch(entrada, init = {}) {
    const url = new URL(typeof entrada === 'string' ? entrada : entrada.url), metodo = (init.method || (entrada.method) || 'GET').toUpperCase();
    const h = new Headers(init.headers || (typeof entrada === 'string' ? {} : entrada.headers));
    let corpo = init.body; if (corpo == null && typeof entrada !== 'string') { try { corpo = await entrada.text(); } catch {} }
    const json = () => { try { return typeof corpo === 'string' ? JSON.parse(corpo || '{}') : {}; } catch { return {}; } };
    const c = url.pathname;
    try {
      if (c.startsWith('/auth/v1/')) { if (c.endsWith('/logout')) return resp(undefined, 204); return c.endsWith('/token') ? resp(SESSAO) : resp(USER); }
      if (c.startsWith('/storage/v1/')) {
        if (metodo === 'POST' || metodo === 'PUT') {
          const p = decodeURIComponent(c.split('/object/')[1] || ''), blob = corpo instanceof Blob ? corpo : corpo instanceof FormData ? [...corpo.values()].find((v) => v instanceof Blob) : null;
          if (blob) { const k = p.split('/').slice(1).join('/'); fotosMem[k] = URL.createObjectURL(blob); await fotoGuardar(k, blob); }
          return resp({ Key: p, Id: p });
        }
        return resp([]);
      }
      if (c.startsWith('/functions/v1/')) return resp({ activistas: [], utilizadores: [], clientes: [], nomes: {} });
      if (c.startsWith('/rest/v1/rpc/')) {
        const f = c.slice('/rest/v1/rpc/'.length), a = json();
        if (RPC[f]) { let r; try { r = RPC[f](a); } catch (e) { if (e.erro400) return resp({ code: 'P0001', message: e.message }, 400); throw e; } guardarDB(); return resp(r === undefined ? null : r); }
        return resp(/^(gravar|definir|remover|registar|enviar|aprovar|abrir|justificar|marcar|avaliar|estado_|senha|voltar|validar|encaminhar|pedir|cancelar)/.test(f) ? null : []);
      }
      if (c.startsWith('/rest/v1/')) {
        const t = c.slice('/rest/v1/'.length);
        if (metodo === 'POST' || metodo === 'PATCH' || metodo === 'PUT') {
          let l = json(); l = Array.isArray(l) ? l : [l];
          const alvo = { registos_rega: DB.registos, constrangimentos: DB.constr, jornadas: DB.jornadas }[t];
          if (alvo) for (const x of l) if (!alvo.some((y) => y.id === x.id)) alvo.push(t === 'registos_rega' ? { user_id: EU, ...x } : x);
          // v170: a rega real feita na apresentação vai logo para a monitoria do técnico (no campo verifica-se no dia seguinte)
          if (t === 'registos_rega') for (const x of l) if (!x.teste && x.area_id && !DB.amostras.some((m) => m.area_id === x.area_id && m.data_rega === x.data))
            DB.amostras.push({ id: uid(), data_rega: x.data, verificador_id: U.tecnico, papel: 'tecnico', area_id: x.area_id, activista_id: x.activista_id, criado_em: new Date().toISOString() });
          if (t === 'monitorias') for (const x of l) DB.monitorias.push({ amostra_id: x.amostra_id, area_id: x.area_id, verificador_id: EU, feito_em: x.feito_em || new Date().toISOString(), nota: x.nota, solo_regado: x.solo_regado, pct_humido: x.pct_humido,
            plantas_obs: x.plantas_obs?.length || 0, humidas: (x.plantas_obs || []).filter((o) => o.humido).length, n_vivas: x.n_vivas, n_secas: x.n_secas, n_mortas: x.n_mortas });
          if (t === 'chuva') for (const x of l) DB.chuva.push({ data: x.data, comunidade: x.comunidade, zona: x.zona || null, mm: x.mm, activista: NOMES[papel], lida_em: x.lida_em, foto: x.foto_path });
          guardarDB(); return resp(undefined, 201);
        }
        if (metodo === 'DELETE') return resp(undefined, 204);
        const linhas = filtrar((TABELAS[t] || (() => []))(), url.searchParams);
        if (metodo === 'HEAD') return new Response(null, { status: 200, headers: { 'Content-Range': `0-${Math.max(0, linhas.length - 1)}/${linhas.length}` } });
        if ((h.get('Accept') || '').includes('vnd.pgrst.object')) return resp(linhas[0] || null);
        return resp(linhas, 200, { 'Content-Range': `0-${Math.max(0, linhas.length - 1)}/${linhas.length}` });
      }
    } catch (e) { console.error('[demo]', e); return resp({ message: 'Erro no modo simulação: ' + e.message }, 500); }
    return resp([]);
  }
  const fetchReal = window.fetch.bind(window);
  window.fetch = (e, i) => { const u = typeof e === 'string' ? e : e?.url || ''; return u.includes('.supabase.co') ? demoFetch(e, i) : fetchReal(e, i); };
  // fotografias: as tiradas na apresentação aparecem; as outras são uma imagem de exemplo
  const FOTO_EX = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420"><rect width="640" height="420" fill="#dfe9d8"/><path d="M0 330 Q160 290 320 320 T640 300 V420 H0Z" fill="#b7a07a"/><g fill="#3f7d3a"><path d="M300 330 q-60-80-120-90 q70 0 120 60z"/><path d="M320 330 q50-90 130-100 q-80 10-120 90z"/><path d="M310 330 q0-110 10-150 q10 60-2 150z"/></g><text x="320" y="70" text-anchor="middle" font-family="sans-serif" font-size="30" fill="#2c5228">Fotografia de exemplo</text><text x="320" y="108" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#2c5228">Modo apresentação</text></svg>');
  const sbOrig = window.supabase;
  if (sbOrig && sbOrig.createClient) {
    window.supabase = Object.assign({}, sbOrig, { createClient(u, k3, o = {}) {
      const cl = sbOrig.createClient(u, k3, { ...o, global: { ...(o.global || {}), fetch: demoFetch } });
      // v179: «cl.storage» é criado de novo a cada leitura, por isso muda-se o método no protótipo (antes não tinha efeito)
      const proto = Object.getPrototypeOf(cl.storage.from('x'));
      if (proto && !proto.__demo) { proto.__demo = true; proto.createSignedUrl = async function (p) { const u = await fotoUrl(p); return { data: { signedUrl: u, signedURL: u }, error: null }; }; }
      return cl;
    } });
  }

  function parar() { if (andar) { clearInterval(andar); andar = null; } }
  function volta(a) {                       // pontos a cada ~4 m à volta de um rectângulo de 60 × 50 m (sentido dos ponteiros), a fechar no início
    const ky = 110540, kx = 111320 * Math.cos(a.latitude * Math.PI / 180), cs = [[-30, -25], [-30, 25], [30, 25], [30, -25], [-30, -25]], out = [];
    for (let j = 0; j < cs.length - 1; j++) { const [x1, y1] = cs[j], [x2, y2] = cs[j + 1], n = Math.round(Math.hypot(x2 - x1, y2 - y1) / 4);
      for (let t = 0; t < n; t++) { const x = x1 + (x2 - x1) * t / n + (Math.random() - 0.5) * 0.6, y = y1 + (y2 - y1) * t / n + (Math.random() - 0.5) * 0.6; out.push([a.latitude + y / ky, a.longitude + x / kx]); } }
    out.push([a.latitude + cs[0][1] / ky, a.longitude + cs[0][0] / kx]); return out;
  }
  window.DEMO = { papel, lat: cfg.lat, lon: cfg.lon, desde: cfg.desde, NOMES, modo: MODO,
    limparTelefone,
    // v156: «🎬 Pôr-me neste campo» — a posição passa a ser o centro do campo e a ficha volta a abrir
    irPara(id) { const a = area(id); if (a.latitude == null) return; parar(); porPos(a.latitude, a.longitude);
      setTimeout(() => { if (typeof window.abrirFicha === 'function') window.abrirFicha(id, '<div class="msg ok">🎬 Está agora neste campo (simulação). Já pode marcar a entrada.</div>'); }, 500); },
    // v156: medir a área ao vivo: vai para um canto do campo (rectângulo de 60 × 50 m à volta do ponto) e, ao «Começar», anda à volta
    cantoMedir(id) { const a = area(id); if (a.latitude == null) return; parar(); const k = volta(a); porPos(k[0][0], k[0][1]); },
    andarMedir(id) { const a = area(id); if (a.latitude == null) return; parar(); const k = volta(a); let i = 0;
      andar = setInterval(() => { i++; if (i >= k.length) { parar(); return; } porPos(k[i][0], k[i][1]); }, 350); },
    pararAndar: () => parar(),
    terminar() { limparTelefone(); try { indexedDB.deleteDatabase(FIDB); } catch {} try { ['rega.demo', 'rega.demo.db', 'rega.demo.pos', 'rega.demo.modo'].forEach((x) => sessionStorage.removeItem(x)); } catch {} location.reload(); },
    recomecar(modo) { limparTelefone(); try { indexedDB.deleteDatabase(FIDB); } catch {} try { sessionStorage.setItem('rega.demo.modo', modo === 'exemplos' ? 'exemplos' : 'zero'); sessionStorage.removeItem('rega.demo.db'); sessionStorage.removeItem('rega.demo.pos'); } catch {} location.reload(); },
  };
})();
