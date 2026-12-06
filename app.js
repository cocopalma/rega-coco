/* Rega Coco — app de reporte de rega (fase de aprendizagem)
   Funciona offline: as áreas ficam guardadas no telefone e os registos ficam numa fila
   até haver rede. Nada é apagado do telefone antes de o servidor confirmar. */
'use strict';
const CFG = {
  url: 'https://fgzdqnvobgfzjetbbxcm.supabase.co',
  chave: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZnemRxbnZvYmdmempldGJieGNtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE2NDgyMzUsImV4cCI6MjEwNzIyNDIzNX0.1bSDbPLWMvhIG2fzu_Ta2vm1qV1NutzMEmii3wbN7mY',
  dominio: 'rega-coco.example.com', // utilizadores dos activistas: <utilizador>@este-dominio
  margemGPS: 200,      // metros: distância máxima ao centro do campo para validar (campos sem polígono; a afinar no terreno)
  margemPoligono: 50,  // metros: distância máxima à borda do polígono (13/10/2026, Valdo)
  litrosPlanta: 5,     // litros por planta em cada rega (16/10/2026, Valdo)
  dataOrigem: '16/10/2026', // último dia dos dados de rega do Dalmar importados (Controlo_Rega_Areas.xlsx)
  precisaoCoord: 10,   // metros: pior precisão aceite para gravar a coordenada de um campo (a afinar no terreno)
  precisaoIdeal: 5,    // metros: precisão recomendada
  metaPlantas: 140,    // plantas por pessoa por dia (meta do Valdo, 11/10/2026)
  meta20Inicio: '2026-11-19', meta20Peso: 4, litros20: 20,
  metaMotivo2Inicio: '2026-11-20', horaChegada: '06:00', litrosViagemMax: 350, viagensMinimas: 3,   // v246: = config meta_motivo2_inicio, hora_chegada_equipa, litros_viagem_max, meta_viagens_minimas   // v245 (18/11/2026, Valdo): planta mórbida a 20 L conta como 4 na meta, desde 19/11
  // monitoria por planta (11/10/2026): amostra de Cochran com correcção para população finita
  monZ: 1.96, monMargem: 0.15, monP: 0.80,   // 95% de confiança, ±15% (v145, 30/10/2026: antes ±10%), proporção esperada 80%
  monLimiar: 80,       // % mínima de plantas com solo húmido para o campo contar como regado
};
/* Regra da fase de aprendizagem (1–2 semanas): cada equipa rega a sua lista em "rondas".
   Um campo da lista não pode ser regado de novo enquanto a equipa não regar todos os campos da lista.
   A duração de cada ronda concluída é o ciclo provisório da comunidade. */
// Passo A do ponto 1 do MELHORIAS.md (cópia de teste, 10/11/2026): nenhum pedido ao servidor fica pendurado.
// Sem limite, um pedido sem resposta deixava o envio preso (aSincronizar = true) até fechar a app (caso provável do Guidion, 10/11).
const LIMITE_PEDIDO_MS = 30000, LIMITE_FOTO_MS = 90000;
function fetchComLimite(input, init = {}) {
  const url = typeof input === 'string' ? input : (input && input.url) || '';
  const ms = /\/storage\/v1\//.test(url) ? LIMITE_FOTO_MS : LIMITE_PEDIDO_MS;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms), sig = init && init.signal;
  if (sig) { if (sig.aborted) ctl.abort(); else sig.addEventListener('abort', () => ctl.abort(), { once: true }); }
  return fetch(input, { ...init, signal: ctl.signal }).finally(() => clearTimeout(t));
}
const sb = supabase.createClient(CFG.url, CFG.chave, { auth: { persistSession: true, autoRefreshToken: true }, global: { fetch: fetchComLimite } });
const $ = (s) => document.querySelector(s);
const LOC = typeof LINGUA !== 'undefined' && LINGUA !== 'pt' ? 'en-GB' : 'pt-PT';
const hojeISO = () => new Date().toLocaleDateString('sv-SE');
const fmtData = (d) => d ? new Date(d + (d.length === 10 ? 'T12:00:00' : '')).toLocaleDateString(LOC) : '—';
const fmtHora = (t) => t ? new Date(t).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' }) : '—';
const fmtDataHora = (t) => t ? fmtData(String(t)) + ' ' + fmtHora(t) : '—';   // v221: data e hora (ex.: medição da área)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => (n ?? 0).toLocaleString(LOC);

// ---------- guardar no telefone ----------
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem('rega.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  // espaço cheio (v168): apaga as cópias do painel e o que sobrou de apresentações, tenta de novo e só então avisa (no máximo 1 vez por minuto)
  set(k, v) { const t = JSON.stringify(v); if (typeof S !== 'undefined' && S) S._crC = null; try { localStorage.setItem('rega.' + k, t); return true; } catch {}
    try { window.regaLibertar?.(); localStorage.setItem('rega.' + k, t); return true; } catch {}
    if (Date.now() - (LS.avisoEm || 0) > 60e3) { LS.avisoEm = Date.now(); alert('O espaço da app neste aparelho está cheio e não foi possível guardar no aparelho. Não feche a app até ter rede e toque em 💡 para avisar o gestor.'); }
    return false; },
  del(k) { try { localStorage.removeItem('rega.' + k); } catch {} },
};
let S = { perfil: null, areas: [], activistas: [], estado: {}, meus: [], filtro: 'meus', pos: null, user: null };

// ---------- distância ----------
function metros(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
// Distância ao campo (13/10/2026, pedido do Dalmar): com polígono, 0 dentro e, fora, a distância à linha mais próxima do polígono;
// sem polígono, a distância ao ponto do campo (centroide).
function dentroPoligono(lat, lon, pol) {
  let d = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [xi, yi] = pol[i], [xj, yj] = pol[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi) d = !d;
  }
  return d;
}
function distPoligono(lat, lon, pol) {
  if (dentroPoligono(lat, lon, pol)) return 0;
  const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540; let best = Infinity;
  for (let i = 0; i < pol.length; i++) {
    const [x1, y1] = pol[i], [x2, y2] = pol[(i + 1) % pol.length];
    const ax = (x1 - lon) * kx, ay = (y1 - lat) * ky, bx = (x2 - lon) * kx, by = (y2 - lat) * ky, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
// v337: ponto da borda do limite mais perto de (lat, lon), em [lat, lon]
function bordaMaisPerto(lat, lon, pol) {
  const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540; let best = Infinity, r = null;
  for (let i = 0; i < pol.length; i++) {
    const [x1, y1] = pol[i], [x2, y2] = pol[(i + 1) % pol.length];
    const ax = (x1 - lon) * kx, ay = (y1 - lat) * ky, bx = (x2 - lon) * kx, by = (y2 - lat) * ky, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < best) { best = d; r = [y1 + t * (y2 - y1), x1 + t * (x2 - x1)]; }
  }
  return r;
}
const temPoligono = (a) => Array.isArray(a.poligono) && a.poligono.length >= 3;
function distCampo(a, pos) {
  if (temPoligono(a)) return distPoligono(pos[0], pos[1], a.poligono);
  return a.latitude != null ? metros(pos, [a.latitude, a.longitude]) : null;
}
function rumo(a, b) {
  const r = Math.PI / 180, y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r);
  const x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r);
  const g = (Math.atan2(y, x) / r + 360) % 360;
  return ['Norte', 'Nordeste', 'Este', 'Sudeste', 'Sul', 'Sudoeste', 'Oeste', 'Noroeste'][Math.round(g / 45) % 8];
}
// GPS sem autorização (24/10/2026: Sitambur e Eduardo, "User denied Geolocation"). O bloqueio é do site no Chrome,
// não do telefone: o vídeo do Gelson mostra que nas definições do telefone o Chrome tinha autorização.
function ajudaGps(forcar) {
  const f = $('#gps-neg'); if (f) f.style.display = '';           // faixa vermelha fica até a localização voltar
  if (!forcar && (S.ajudaGpsVista || $('#folha').classList.contains('on'))) return;
  S.ajudaGpsVista = true;
  folha(`<h2>📍 <span>A app não consegue ler a localização</span></h2>
   <p>O Chrome está a bloquear a localização desta app. Sem localização não se pode marcar a entrada nos campos.</p>
   ${passosPermissao('Localização')}
   <p class="pequeno">A localização do telefone tem de estar ligada.</p>
   <button class="btn" onclick="location.reload()">Já autorizei</button><button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
}
// Passos para desbloquear (v112, 26/10/2026): instalada no ecrã do telefone, a app não mostra o endereço; por isso os passos
// «ícone à esquerda do endereço» não serviam a quem abre a app pelo ícone. Agora há os dois caminhos.
const appInstalada = () => { try { return matchMedia('(display-mode: standalone)').matches; } catch { return false; } };
function passosPermissao(qual) {
  const viaChrome = `<li>Abra o Chrome › ⋮ (3 pontos, em cima à direita) › «Definições» › «Definições de sites» › «${qual}».</li>
     <li>Em «Bloqueados», toque em cocopalma.github.io › «Permitir».</li>`;
  return appInstalada()
    ? `<ol style="padding-left:20px">${viaChrome}<li>Volte à app Agrotecnia e toque em «Já autorizei».</li></ol>
       <p class="pequeno">Ou: toque sem soltar no ícone Agrotecnia no ecrã do telefone › ⓘ «Informações da app» › «Autorizações» › «${qual}» › «Permitir».</p>`
    : `<ol style="padding-left:20px"><li>Toque no ícone à esquerda do endereço (cocopalma.github.io), em cima.</li>
       <li>Toque em «Permissões» › «${qual}» › «Permitir».</li><li>Toque em «Já autorizei».</li></ol>
       <p class="pequeno">Se não aparecer:</p><ol style="padding-left:20px">${viaChrome}</ol>
       <p class="pequeno">Se continuar: Definições do telefone › Aplicações › Chrome › Autorizações › «${qual}» › «Permitir».</p>`;
}
// Câmara bloqueada no Chrome (v112: Oliveira, Eduardo; "NotAllowedError"). Não fecha o formulário: abre por cima, ensina a
// desbloquear e deixa tirar a fotografia com a câmara do telefone, que não precisa desta autorização.
function ajudaCamara(continuar) {
  if ($('#perm-ov')) return;
  const ov = document.createElement('div'); ov.id = 'perm-ov';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:10000;display:flex;align-items:flex-end;justify-content:center';
  ov.innerHTML = `<div style="background:var(--fundo,#fff);color:inherit;max-width:520px;width:100%;max-height:90vh;overflow:auto;border-radius:16px 16px 0 0;padding:16px">
    <h2 style="margin-top:0">📷 <span>O Chrome está a bloquear a câmara</span></h2>
    <p>Pode tirar a fotografia agora com a câmara do telefone. Para a câmara voltar a abrir dentro da app:</p>
    ${passosPermissao('Câmara')}
    <button class="btn" id="perm-cont">📷 Tirar com a câmara do telefone</button><button class="btn sec" id="perm-ok">Já autorizei</button></div>`;
  document.body.appendChild(ov);
  ov.querySelector('#perm-cont').onclick = () => { ov.remove(); continuar && continuar(); };
  ov.querySelector('#perm-ok').onclick = () => { ov.remove(); };
}
function lerGPS() {
  return new Promise((ok, falha) => {
    if (!navigator.geolocation) return falha(new Error('Este telefone não tem GPS disponível no navegador.'));
    if (S.fix && Date.now() - S.fix.t < 15000) return ok(S.fix.coords);   // leitura recente do GPS contínuo
    navigator.geolocation.getCurrentPosition(
      (p) => { S.pos = [p.coords.latitude, p.coords.longitude]; S.fix = { coords: p.coords, t: Date.now() }; ok(p.coords); },
      (e) => { problemaApp('gps', `GPS falhou (código ${e.code})`, { msg: e.message }); if (e.code === 1) ajudaGps(); falha(new Error(e.code === 1 ? 'O Chrome está a bloquear a localização. Toque no ícone à esquerda do endereço › Permissões › Localização › Permitir.' : 'Não foi possível obter o GPS. Vá para céu aberto e tente de novo.')); },
      { enableHighAccuracy: true, timeout: 30000, maximumAge: 5000 });
  });
}

// Entrada e saída (v118, 27/10/2026, Carimo: "o ponteiro… por vezes diz que estou no oceano… e não aceita dar entrada"): o GPS do
// telefone às vezes dá leituras de ±100 m ou mais. Em vez de usar a primeira leitura, espera até 20 s por uma de ±25 m ou melhor
// (mostra a precisão ao vivo) e fica com a melhor que tiver.
function lerGPSBom(alvo = 25, maxMs = 20000, basta = null) {   // basta(coords): já serve (ex.: dentro do campo), não espera mais
  return new Promise((ok, falha) => {
    if (!navigator.geolocation) return falha(new Error('Este telefone não tem GPS disponível no navegador.'));
    if (S.fix && Date.now() - S.fix.t < 15000 && (S.fix.coords.accuracy <= alvo || basta?.(S.fix.coords))) return ok(S.fix.coords);
    let melhor = S.fix && Date.now() - S.fix.t < 15000 ? S.fix.coords : null, fim = false, w = null;
    const acabar = () => { if (fim) return; fim = true; if (w != null) navigator.geolocation.clearWatch(w); clearTimeout(t);
      if (melhor) ok(melhor); else lerGPS().then(ok, falha); };
    const mostra = () => { const el = $('#gps-prec'); if (el && melhor) el.textContent = `±${Math.round(melhor.accuracy)} m`; };
    const t = setTimeout(acabar, maxMs); mostra();
    w = navigator.geolocation.watchPosition((p) => {
      S.pos = [p.coords.latitude, p.coords.longitude]; S.fix = { coords: p.coords, t: Date.now() };
      if (!melhor || p.coords.accuracy <= melhor.accuracy) melhor = p.coords;
      mostra(); if (melhor.accuracy <= alvo || basta?.(p.coords)) { melhor = basta?.(p.coords) ? p.coords : melhor; acabar(); }
    }, (e) => { if (e.code === 1) { fim = true; clearTimeout(t); if (w != null) navigator.geolocation.clearWatch(w); lerGPS().then(ok, falha); } },
    { enableHighAccuracy: true, timeout: maxMs, maximumAge: 0 });
  });
}
const FOLHA_GPS = (txt) => `<h2>A ler o GPS…</h2><p class="pequeno">${txt}</p><p style="font-size:28px;font-weight:700;text-align:center;margin:12px 0" id="gps-prec">…</p><p class="pequeno">Fique em céu aberto, longe de árvores grandes e casas. Pode levar até 20 segundos.</p>`;
const dicaGpsFraco = (g) => g.precisao > 50 ? `<div class="pequeno" style="margin-top:6px">O GPS está fraco (±${g.precisao} m): a posição pode estar errada. Vá para céu aberto, espere uns segundos e tente de novo.</div>` : '';

// ---------- estado das áreas e rondas ----------
// registos válidos da minha equipa: os que o servidor já tem + os que estão na fila do telefone
function meusRegistos() {
  const vistos = new Set(), out = [];
  for (const r of [...LS.get('meusRegs', []), ...filaRegistos()]) {
    if (vistos.has(r.id) || r.teste || !(r.plantas_regadas > 0)) continue;
    vistos.add(r.id); out.push(r);
  }
  return out;
}
function ultimaRega(a) {
  let u = S.estado[a.id]?.u || null;
  for (const r of meusRegistos()) if (r.area_id === a.id && (!u || r.data > u)) u = r.data;
  return u;
}
// ronda actual de uma equipa: mesma regra do servidor (privado.rondas)
function rondaInfo(actId) {
  const lista = S.areas.filter((a) => a.activista_id === actId), ids = new Set(lista.map((a) => a.id));
  const porRonda = {};
  for (const r of meusRegistos()) {
    if ((r.activista_id !== actId && r.apoio_para !== actId) || !ids.has(r.area_id)) continue;   // v149: regas de outra equipa em apoio contam
    const n = r.ronda || 1; (porRonda[n] ??= { areas: new Set(), parc: {}, ini: r.data, fim: r.data });
    const o = porRonda[n]; if (r.data < o.ini) o.ini = r.data; if (r.data > o.fim) o.fim = r.data;
    // v154 (30/10/2026, Valdo): rega a meio por água/avaria (campo_fechado = false) não fecha o campo na ronda
    if (r.campo_fechado === false) { const q = (o.parc[r.area_id] ??= { pl: 0, data: r.data }); q.pl += r.plantas_regadas || 0; if (r.data > q.data) q.data = r.data; }
    else o.areas.add(r.area_id);
  }
  // v163 (31/10/2026, Valdo: "Sim"): a rega fica com o campo. A rega feita por outra equipa antes de o campo passar para esta
  // conta na ronda desta equipa (o servidor diz em que ronda: privado.regas_contadas)
  for (const r of S.outras || []) {
    if (!ids.has(r.area_id)) continue;
    const n = r.ronda || 1; (porRonda[n] ??= { areas: new Set(), parc: {}, ini: r.data, fim: r.data });
    const o = porRonda[n]; if (r.data < o.ini) o.ini = r.data; if (r.data > o.fim) o.fim = r.data;
    if (r.campo_fechado === false) { const q = (o.parc[r.area_id] ??= { pl: 0, data: r.data }); q.pl += r.plantas || 0; if (r.data > q.data) q.data = r.data; }
    else o.areas.add(r.area_id);
  }
  const mr = Math.max(1, ...Object.keys(porRonda).map(Number));
  const cur = porRonda[mr] || { areas: new Set(), parc: {} };
  if (lista.length && cur.areas.size >= lista.length) return { n: mr + 1, feitas: new Set(), terminar: new Map(), total: lista.length, anterior: { n: mr, ...cur } };
  const terminar = new Map(Object.entries(cur.parc || {}).filter(([id]) => !cur.areas.has(id)));
  return { n: mr, feitas: cur.areas, terminar, total: lista.length, ini: cur.ini };
}
// v154 (30/10/2026, Valdo): "se um activista não termina de regar as plantas, no dia seguinte devia começar por esse campo".
// Só a partir de 31/10. O campo fica por terminar quando faltam plantas por falta de água, porque a água acabou, esperaram pela
// água, avaria ou outro motivo; fecha quando regaram todas as plantas da base ou quando as que faltam são mudas secas ou mortas.
const POR_TERMINAR_INICIO = '2026-10-31';
const FECHA_COM = ['mudas_secas'];
// plantas já regadas nesta ronda num campo por terminar ({ regadas, falta, data }) ou null
function infoTerminar(a, ri = null) {
  if (!a?.activista_id) return null;
  let t = null;
  if (souActivista() && a.activista_id === S.perfil.activista_id) t = (ri || rondaInfo(a.activista_id)).terminar.get(a.id) || null;
  else {
    const e = S.estado[a.id] || {}; if (e.feita) return null;
    const f = filaRegistos().filter((r) => r.area_id === a.id && !r.teste && r.plantas_regadas > 0);   // regas no telefone por enviar
    if (f.some((r) => r.campo_fechado !== false)) return null;
    if (e.pt || f.length) t = { pl: (e.pt ? e.plr || 0 : 0) + f.reduce((x, r) => x + (r.plantas_regadas || 0), 0), data: [e.pt ? e.dp : null, ...f.map((r) => r.data)].filter(Boolean).sort().pop() || null };
  }
  if (!t) return null;
  return { regadas: t.pl, falta: Math.max(0, plantasN(a) - t.pl), data: t.data };
}
// v163: a rega deste campo nesta ronda foi feita por outra equipa, antes de o campo passar para a equipa actual
function linhaOutraEquipa(a, s) {
  const r = (S.outras || []).filter((x) => x.area_id === a.id && (x.ronda || 1) === (s.n || 1)).sort((x, y) => (x.data < y.data ? 1 : -1))[0];
  return r ? `<div class="msg info">🔁 <span>Regado nesta ronda pela equipa de</span> <b class="sem-trad">${esc(r.quem || '?')}</b> (${fmtData(r.data)}), <span>antes de o campo passar para esta equipa. Conta para a ronda desta equipa: não é preciso voltar a regar nesta ronda.</span></div>` : '';
}
const souActivista = () => S.perfil?.papel === 'activista';
// activista sem telemóvel (24/10/2026, Raul/Valdo: Azizi e Mariano): o técnico, o supervisor ou o gestor registam por ele
// nos campos da lista dele e a rega conta a sério para essa equipa (no servidor: privado.regista_por).
const semTelefone = (id) => !!(id && (S.activistas || []).find((t) => t.id === id)?.sem_telefone);
// v166 (31/10/2026, Valdo): o técnico/supervisor também pode registar uma rega que conta para a equipa de um activista com telemóvel,
// com motivo obrigatório (registos_rega.motivo_tecnico); escolhe-o antes da entrada (S.motTec) e fica na entrada em curso.
const tecPelaEquipa = (a) => !!a && (S.motTec?.id === a.id || (() => { const e = LS.get('emCurso'); return !!(e && e.area_id === a.id && e.motivo_tecnico); })());
const podeTecEquipa = (a) => !!(a && a.activista_id && !souActivista() && !S.perfil?.so_teste && ['tecnico', 'supervisor', 'gestor'].includes(S.perfil?.papel) && meuCampo(a));
// v288 (29/11/2026, Valdo: uma só manutenção para todos os campos): num campo sem activista, o técnico, o supervisor ou o gestor
// regista a cava-roda e o mulching sem equipa (campo da sua lista, ou da manutenção de Quiwia e Farol a que tem acesso)
const podeSemEquipa = (a) => !!(a && !a.activista_id && !souActivista() && !S.perfil?.so_teste && ['tecnico', 'supervisor', 'gestor'].includes(S.perfil?.papel)
  && (meuCampo(a) || (temManut() && MANUT_COM_ACT.includes(a.comunidade))));
const porEquipa = (a) => podeTecEquipa(a) && (semTelefone(a.activista_id) || tecPelaEquipa(a));
// o que cada função pode fazer na app
const FUNCOES = {
  tecnico: { nome: 'Técnico', desc: 'vê os campos e a rega das equipas dos seus activistas (e das que cobre) e o painel geral; grava coordenadas, atribui campos e pode fazer regas de teste.' },
  supervisor: { nome: 'Supervisor', desc: 'o mesmo que o técnico, para as equipas dos seus técnicos; também muda a zona dos campos.' },
  director: { nome: 'Director (só leitura)', desc: 'vê todos os campos, a rega do dia e o painel; não regista regas.' },
  me: { nome: 'M&E (só leitura)', desc: 'o mesmo que o director.' },
  cliente: { nome: 'Só painel (cliente / administração)', desc: 'vê o painel geral, o mapa e as fichas dos campos com as fotografias; não regista nada.' },
  oficial_me: { nome: 'Oficial de M&E (recontagens)', desc: 'vê só os campos que o M&E lhe encaminha para recontagem e regista as plantas vivas e mortas, com a fotografia no campo (com o produtor e o oficial) e a da declaração. Sem recontagens, a app fica vazia.' },
};
// v285 (29/11/2026, Valdo: «tudo da rega já saiu?»): com a rega desligada, as descrições das funções não falam de rega
const FUNCOES_SEM_REGA = {
  tecnico: 'vê os campos das equipas dos seus activistas (e das que cobre) e o painel geral; grava coordenadas, atribui campos, mede áreas e regista o trabalho no campo pela equipa.',
  director: 'vê todos os campos, o trabalho do dia e o painel; não regista nada.' };
const descFuncao = (k) => (!regaOn() && FUNCOES_SEM_REGA[k]) || FUNCOES[k].desc;
const PODE_REGAR = ['activista', 'tecnico', 'supervisor', 'gestor'];
// v277 (29/11/2026, Valdo: «Sim» à fase 1 da Agrotecnia): a rega acaba a 30/11/2026. Interruptor «Rega» (config rega_activa; só o gestor
// principal o muda, em Gestão › Configurações). Desligado: sai tudo o que é de regar (entrada de rega, planos, itinerário, meta, sugestão
// do próximo campo, «primeiro os campos que nunca receberam água»); o histórico e o painel continuam para ver. Sem o valor do servidor
// no telefone, a rega conta como desligada desde 30/11. window.__REGA_ON: só nos testes.
const REGA_FIM = '2026-11-30';
const regaOn = () => { if (typeof window.__REGA_ON === 'boolean') return window.__REGA_ON; const v = LS.get('regaActiva'); return v == null ? hojeISO() < REGA_FIM : !!v; };
const VER_PAINEL = ['tecnico', 'supervisor', 'gestor', 'director', 'me', 'cliente'];
// v279 (29/11/2026, Valdo: «Sim»): com a rega desligada, a situação do campo é a da cava-roda e do mulching
// v288: com 1 900 campos, o que vem do telefone lê-se uma vez por desenho (LS.set limpa a cópia)
function crCache() {
  const n = Date.now(); if (!S._crC || n - S._crC.t > 500) S._crC = { t: n, cl: LS.get('conclusoes', {}) || {}, cc: LS.get('crConc', {}) || {}, tot: LS.get('actTot', {}) || {}, fila: filaAct(), cur: actCurso() };
  return S._crC;
}
// v289 (29/11/2026, Valdo: «a aba Campos vai ter todas as actividades»): «Ver por actividade» muda a situação, as cores, os filtros e o mapa
// Valdo (29/11/2026): «neste mapa proponho colocarmos campos, manutenção, expansão, etc.»: «Campos» (os campos e as equipas) é a vista de partida
const VER_ACT = [['campos', '🥥 Campos'], ['man', '🌱 Manutenção'], ['plt', '🌳 Plantio'], ['morb', '🩺 Plantas mórbidas'], ['exp', '🗺 Áreas de expansão']];
// v300: «Plantio» só quando há campos da campanha do plantio no telefone (as áreas de 2027 vêm do NAVUNA)
const actsVisiveis = () => VER_ACT.filter(([k]) => k === 'man' || (k === 'campos' && !souActivista()) || (k === 'plt' && (camposPlantio().length > 0 || pltTesteOn())) || (k === 'morb' && verMorb()) || (k === 'exp' && verExpansao()));
function verAct() { const L = actsVisiveis(), v = S.verAct || LS.get('verAct', L[0][0]); return L.some(([k]) => k === v) ? v : L[0][0]; }
function setVerAct(v) { S.verAct = v; LS.set('verAct', v); const fs = $('#f-sit'); if (fs) fs.value = ''; mostrarVerAct(); desenharMapa(v === 'exp'); desenharLista(); }
// v292 (29/11/2026, Valdo): o 🩺 e a sua linha na legenda só nas vistas «Campos» e «Plantas mórbidas»
function verMorbMapa() { return regaOn() || ['campos', 'morb'].includes(verAct()); }
function mostrarVerAct() {
  const L = regaOn() ? [] : actsVisiveis(), v = verAct();
  { const d = $('#ver-lista'); if (d) { d.style.display = L.length > 1 ? '' : 'none';
    d.innerHTML = L.map(([k, t]) => botaoVerAct(k, rotuloVerAct(k, t), v)).join(''); } }
  { const d = $('#ver-mapa'); if (d) { const vis = L.length > 1; d.style.display = vis ? '' : 'none';   // v290: no mapa os mesmos botões da lista, numa barra no topo
    const e = $('#e-mapa'); if (e) e.classList.toggle('com-ver', vis);
    const kk = L.map((x) => x[0]).join() + v + (pltVistaTeste() ? 't' : '') + '|' + (expSel()?.id || '') + ($('#dd-exp') ? '^' : '');
    if (d.dataset.k !== kk) { d.dataset.k = kk;
      d.innerHTML = L.map(([k, t]) => botaoVerAct(k, rotuloVerAct(k, t), v)).join('');
      }
    if (!d._ro && window.ResizeObserver) { d._ro = new ResizeObserver(() => { if (d.offsetHeight && e) e.style.setProperty('--ver-h', d.offsetHeight + 'px'); }); d._ro.observe(d); } } }
  const on = (c, x) => document.querySelectorAll(c).forEach((e) => { e.style.display = x ? '' : 'none'; });
  { const lg = $('#legenda'); if (lg) { lg.classList.toggle('so-exp', !regaOn() && v === 'exp' && !S.planoIds); lg.classList.toggle('nao-campos', !regaOn() && v !== 'campos'); lg.classList.toggle('sem-morb', !verMorbMapa()); } }   // v291: a legenda segue a vista
  if (!regaOn()) { on('.leg-cr', v === 'man'); on('.leg-pl', v === 'plt'); on('.leg-mb', v === 'morb'); on('.leg-ex', v === 'exp');   /* v295: os campos dentro das áreas */ on('.leg-cp', v === 'campos'); on('.leg-27', v !== 'plt' && camposPlantio().length > 0); }
  else { on('.leg-27', false); on('.leg-pl', false); on('.leg-mb', false); on('.leg-ex', false); on('.leg-cp', false); }
}
function expDe(id) {
  if (!S._expIdx || S._expIdx.src !== S.expansao) { const m = {}, a = {}; for (const e of S.expansao || []) for (const c of e.campos || []) { if (!m[c.id]) m[c.id] = e.nome; (a[e.id] = a[e.id] || new Set()).add(c.id); } S._expIdx = { src: S.expansao, m, a }; }
  return S._expIdx.m[id] || null;
}
// v338 (05/12/2026, Valdo: «Nos campos dos produtores que estão dentro das áreas de expansão… devem vir do NAVUNA. Só se vai medir áreas
// se forem áreas de expansão no processo de avaliação.»): nesses campos a app não mede a área (todos os papéis; lista do servidor no telefone)
async function carregarEmExp() { const r = await sb.rpc('campos_em_expansao'); if (!r.error && Array.isArray(r.data)) { S.emExp = r.data; LS.set('emExp', r.data); } }
function expDoCampo(id) {
  const L = S.emExp || (S.emExp = LS.get('emExp', []) || []);
  if (!S._emExpIdx || S._emExpIdx.src !== L) { const m = {}; for (const x of L) if (x && !m[x.id]) m[x.id] = x.exp; S._emExpIdx = { src: L, m }; }
  return S._emExpIdx.m[id] || null;
}
const dentroExp = (id) => !!(expDoCampo(id) || expDe(id));
function notaNavuna(id) {
  const eid = expDoCampo(id), e = eid && (S.expansao || []).find((x) => x.id === eid), n = e ? nomeCurtoExp(e) : (expDe(id) ? nomeCurtoExp({ nome: expDe(id) }) : '');
  return `<div class="msg info" id="f-navuna">📐 <span>A área deste campo mede-se no NAVUNA e depois passa para a app.</span>${n ? ` <span>Fica dentro da área de expansão:</span> <b class="sem-trad">${esc(n)}</b>` : ''}</div>`;
}
// v309 (01/12/2026, Valdo: «uma dropdown list… ao clicar no titulo ele abria as areas e o utilizador escolhia a area que lhe conviesse»):
// na vista «Áreas de expansão» escolhe-se uma área (ou todas); vale para o Mapa e para os Campos e fica no telefone
const expSel = () => { const id = S.expSel ?? LS.get('expSel', ''); return id ? (S.expansao || []).find((e) => e.id === id) || null : null; };
function naExp(id) { if (!expDe(id)) return false; const e = expSel(); return !e || !!S._expIdx.a[e.id]?.has(id); }
function nomeCurtoExp(e) { let n = e.nome || ''; for (const p of ['Área de expansão 2027 · ', 'Área de expansão · ']) if (n.startsWith(p)) n = n.slice(p.length); return n.charAt(0).toUpperCase() + n.slice(1); }
// v326 (03/12/2026, Valdo: «Aqui não está o módulo de plantio»): enquanto não há campos da campanha do plantio, com o plantio em teste
// ligado, a vista «Plantio (teste)» aparece a técnicos, supervisores e gestores, com todos os campos e os registos de teste
const pltVistaTeste = () => camposPlantio().length === 0 && pltTesteOn();
const rotuloVerAct = (k, t) => (k === 'plt' && pltVistaTeste() ? '🌳 Plantio (teste)' : t);
function botaoVerAct(k, t, v) {
  if (k !== 'exp') return `<button data-v="${k}" class="${k === v ? 'on' : ''}" onclick="setVerAct('${k}')">${t}</button>`;
  const e = expSel(), ab = $('#dd-exp') ? '▴' : '▾';
  return `<button data-v="exp" class="${k === v ? 'on' : ''}" onclick="tocarExp(this)">${e ? `🗺 <span>${esc(nomeCurtoExp(e))}</span>` : `<span>${t}</span>`} ${ab}</button>`;
}
function tocarExp(b) {
  const bar = b.closest('.ver-act')?.id || 'ver-mapa';
  if ($('#dd-exp')) { fecharListaExp(); return; }
  if (verAct() !== 'exp') setVerAct('exp');
  abrirListaExp(bar);
}
function fecharListaExp() { $('#dd-exp')?.remove(); document.removeEventListener('pointerdown', foraListaExp, true); mostrarVerAct(); }
function foraListaExp(ev) { const d = $('#dd-exp'); if (d && !d.contains(ev.target) && !ev.target.closest?.('button[data-v="exp"]')) fecharListaExp(); }
function abrirListaExp(bar) {
  $('#dd-exp')?.remove();
  const L = [...(S.expansao || [])].sort((a, b) => (estExp(a) === 'descartada') - (estExp(b) === 'descartada') || nomeCurtoExp(a).localeCompare(nomeCurtoExp(b), 'pt', { sensitivity: 'base' }));
  const sel = expSel()?.id || '', uni = new Set(L.flatMap((e) => (e.campos || []).map((c) => c.id))).size;
  const ha = (e) => ((+e.area_m2 || areaPontos(e.poligono)) / 10000).toLocaleString(LOC, { maximumFractionDigits: (+e.area_m2 || 0) < 100000 ? 1 : 0 });
  const it = (id, b, sub, tag) => `<button class="dd-i${id === sel ? ' on' : ''}" data-id="${esc(id)}" onclick="escolherExp('${esc(id)}')"><span class="dd-r"></span><span class="dd-t"><b><span>${b}</span>${tag ? ` <span class="dd-tag">${tag}</span>` : ''}</b><small>${sub}</small></span></button>`;
  const d = document.createElement('div'); d.id = 'dd-exp';
  d.innerHTML = `<div class="dd-h">Escolha a área de expansão</div>` + it('', 'Todas as áreas de expansão', `${L.length} áreas · ${uni} campos dentro`)
    + L.map((e) => it(e.id, esc(nomeCurtoExp(e)), `<span>${esc(e.comunidade || 'sem comunidade')}</span> · <span>${ha(e)} ha · ${(e.campos || []).length} campos dentro</span>`
      + (estExp(e) !== 'avaliacao' ? ` · ${EST_EXP[estExp(e)].ic} <span>${EST_EXP[estExp(e)].t}</span>` : ''), e.ano && !nomeCurtoExp(e).includes(String(e.ano)) ? String(e.ano) : '')).join('');
  if (souGestorPrincipal()) d.innerHTML += `<button class="dd-i dd-ret" id="dd-ret" onclick="fecharListaExp();ecraRetirarExp()">🗑 <span>Retirar áreas de expansão…</span></button>`;   // v310
  document.body.appendChild(d);
  const r = $('#' + bar)?.getBoundingClientRect(), nv = $('#nav')?.getBoundingClientRect();
  d.style.top = Math.round((r ? r.bottom : 60) + 6) + 'px'; d.style.bottom = Math.round((nv ? innerHeight - nv.top : 0) + 8) + 'px';
  setTimeout(() => document.addEventListener('pointerdown', foraListaExp, true), 0);
  mostrarVerAct();
}
function escolherExp(id) {
  S.expSel = id; LS.set('expSel', id); fecharListaExp();
  if ($('#e-mapa')?.classList.contains('on')) desenharMapa(true); else { S.expEnq = true; desenharMapa(); }
  desenharLista();
}
function situacaoMorb(a) {
  const m = infoMorb(a.id);
  return m ? { cod: 'mbfeito', txt: `Inventário: ${m.pct} % mórbidas · ${fmtData(m.ultima)}` } : { cod: 'mbsem', txt: 'Sem inventário de plantas mórbidas' };
}
const situacaoCampo = (a) => (a.activista_id ? { cod: 'campo', txt: `Equipa de ${nomeAct(a.activista_id)}` } : { cod: 'sem', txt: 'Sem activista' });
const soExpMapa = () => !regaOn() && verAct() === 'exp' && !S.planoIds;
function situacaoExp(a) { const e = expDe(a.id); return e ? { cod: 'exdentro', txt: expSel() ? 'Dentro da área' : `Na área de expansão: ${e}` } : { cod: 'exfora', txt: 'Fora da expansão' }; }
function situacaoCr(a) {
  const C = crCache(), t0 = C.tot[a.id] || { c: 0, m: 0 };
  const t = C.fila.filter((y) => y.area_id === a.id).reduce((r, y) => ({ c: r.c + (y.cavaroda || 0), m: r.m + (y.mulching || 0) }), { c: t0.c || 0, m: t0.m || 0 });
  const n = plantasN(a), cl = C.cl[a.id];
  const conc = cl && typeof cl === 'object' && 'conclusao' in cl ? !!cl.conclusao : !!C.cc[a.id];
  if (conc) return { cod: 'crfeito', txt: 'Cava-roda e mulching concluídos' };
  const x = C.cur;
  if (t.c || t.m || (x && x.area_id === a.id)) return { cod: 'crcurso', txt: n ? `Cava-roda ${num(Math.min(t.c, n))} de ${num(n)} · mulching ${num(Math.min(t.m, n))}` : `Cava-roda ${num(t.c)} · mulching ${num(t.m)}` };
  return { cod: 'crpor', txt: a.activista_id ? 'Cava-roda e mulching por fazer' : 'Cava-roda e mulching por fazer · sem activista' };   // v288: todos os campos
}
// v279: ficha sem rega: cava-roda e mulching do campo no lugar da última rega
function linhaCrFicha(a) {
  const t = totaisAct(a.id), n = plantasN(a), s = situacaoCr(a);
  const v = s.cod === 'crpor' ? '<span>Por fazer</span>' : `<span>cava-roda</span> ${num(n ? Math.min(t.c, n) : t.c)} · <span>mulching</span> ${num(n ? Math.min(t.m, n) : t.m)}${n ? ` <span>de</span> ${num(n)}` : ''}${s.cod === 'crfeito' ? ' ✓' : ''}`;
  return `<div class="lin"><span>Cava-roda e mulching</span><b>${v}</b></div>`;
}
async function carregarCr() {
  if (!navigator.onLine || !S.perfil) return;
  const r = await sb.rpc('cavaroda_por_campo'); if (r.error || !Array.isArray(r.data)) return;
  const o = {}, cc = {}; for (const x of r.data) { o[x.area_id] = { c: x.cavaroda || 0, m: x.mulching || 0 }; if (x.concluido) cc[x.area_id] = 1; }
  LS.set('actTot', o); LS.set('crConc', cc);
  if (!regaOn()) { if ($('#e-lista')?.classList.contains('on')) desenharLista(); desenharMapa(); }
}
function situacao(a) {
  if (a._proj) return a._proj === 'ret' ? { cod: 'ret', txt: regaOn() ? (a.nao_existe ? 'Retirado da rega · não existe' : 'Retirado da rega') : (a.nao_existe ? 'Retirado do projecto · não existe' : 'Retirado do projecto') } : { cod: 'fora', txt: regaOn() ? 'Fora do plano de rega' : 'Fora da lista activa' };   // v268
  if (!regaOn()) { const v = verAct(); if (v !== 'plt' && campoPlantio(a)) return { cod: 'plt27', txt: 'Campo de plantio 2027' };   /* v336: cor e nome próprios fora da vista Plantio */ return v === 'campos' ? situacaoCampo(a) : v === 'morb' ? situacaoMorb(a) : v === 'exp' ? situacaoExp(a) : v === 'plt' ? situacaoPlt(a) : situacaoCr(a); }   // v289; v300: plantio
  const u = ultimaRega(a);
  if (!a.activista_id) return { cod: 'sem', txt: 'Sem activista', u };
  let feita, n;
  let ri = null;
  if (souActivista() && a.activista_id === S.perfil.activista_id) { ri = rondaInfo(a.activista_id); feita = ri.feitas.has(a.id); n = ri.n; }
  else if (apoioMeu(a.id)) { const e = S.estado[a.id] || {}; n = e.ronda || 1;   // campo em apoio: ronda da equipa dona (+ regas no telefone)
    feita = !!e.feita || filaRegistos().some((r) => r.area_id === a.id && r.apoio_id && !r.teste && r.plantas_regadas > 0); }
  else { const e = S.estado[a.id] || {}; feita = !!e.feita; n = e.ronda || 1; }
  if (!feita) { const pt = infoTerminar(a, ri); if (pt) return { cod: 'terminar', txt: `Por terminar (faltam ${pt.falta} plantas)`, u, n, pt }; }
  if (!feita && !souActivista()) { const t = testeEm(a.id); if (t) return { cod: 'teste', txt: `Regado em teste (${fmtData(t).slice(0, 5)})`, u, n };
    const q = testeEquipa(a.id); if (q) return { cod: 'teste', txt: `Regado em teste (${fmtData(q.data).slice(0, 5)} · ${q.quem || ''})`, u, n }; }
  return feita ? { cod: 'feita', txt: `Regada na ronda ${n}`, u, n } : { cod: 'por', txt: `Por regar (ronda ${n})`, u, n };
}
// regas de teste do próprio técnico/supervisor (12/10/2026, Valdo): não contam para a ronda, mas o campo aparece com a cor "Teste"
function testeEm(id) {
  let d = (LS.get('meusTestes', {}) || {})[id] || null;
  for (const r of filaRegistos()) if (r.teste && r.area_id === id && (!d || r.data > d)) d = r.data;
  return d;
}
// regas de teste da equipa, últimos 14 dias (v90, 21/10/2026, Valdo: "assim consigo ver as regas de teste de outros"):
// técnico, supervisor, gestor e director; campos que a pessoa vê. Também a roxo no mapa. Guardado no telefone (rega.testesEquipa).
const VER_TESTES_EQ = ['tecnico', 'supervisor', 'gestor', 'director'];
const testeEquipa = (id) => (VER_TESTES_EQ.includes(S.perfil?.papel) ? (S.testesEq || {})[id] || null : null);
const COR = { por: '#d84315', feita: '#2e7d32', sem: '#8a8f8b', teste: '#6a1b9a', terminar: '#f9a825', ret: '#6d4c41', fora: '#9e9e9e', crpor: '#d84315', crcurso: '#f9a825', crfeito: '#2e7d32', pltpor: '#d84315', pltcurso: '#f9a825', pltfeito: '#2e7d32', pltsob: '#8e24aa', plt27: '#00838f', mbfeito: '#1565c0', mbsem: '#9e9e9e', campo: '#558b2f', exdentro: '#ad1457', exfora: '#bdbdbd' };
// borda do campo no mapa (16/10/2026, Dalmar via Valdo): azul = já recebeu rega nesta ronda, vermelho = ainda não (ver bordaAzul)
const BORDA = { regado: '#1e5bd8', nunca: '#c62828' };
// v288 (29/11/2026): com todos os campos de 2025 e 2026 activos (1 900), os campos ficam no telefone sem as colunas vazias (menos espaço)
const semNulos = (l) => (l || []).map((a) => { const o = {}; for (const k in a) if (a[k] != null) o[k] = a[k]; return o; });
const COLS_AREAS = 'id,pr,area_n,comunidade,zona,produtor,instaladas,vivas,latitude,longitude,activista_id,activista_proposto,data_plantio,poligono,reactivada_em,area_m2,limites_abertos,poligono_proposto,area_m2_proposta,proposta_em,recusa_medicao_motivo,recusa_medicao_em,recusa_medicao_por,n_regas_origem,ultima_rega_origem,datas_rega_origem,plantas_regadas_origem,regas_origem_por_pr,wa_ultima,wa_n,wa_por_pr,na_rega,campanha,sobrepoe';
// regas do campo: antes da app (ficheiro do Dalmar, dados até CFG.dataOrigem) + na app (servidor e as que ainda estão no telefone)
function regasDoCampoInfo(a) {
  const e = S.estado[a.id] || {}, fila = filaRegistos().filter((r) => r.area_id === a.id && !r.teste && r.plantas_regadas > 0);
  const app = (e.n || 0) + fila.length, plApp = (e.pl || 0) + fila.reduce((t, r) => t + (r.plantas_regadas || 0), 0);
  // regas antes da app registadas para o produtor (iguais em várias áreas do PR): não se sabe que campo foi regado,
  // por isso não contam neste campo (18/10/2026, Valdo: "as regas devem ser por campo e não por produtor")
  const orig = a.regas_origem_por_pr ? 0 : (a.n_regas_origem || 0), plOrig = a.regas_origem_por_pr ? 0 : (a.plantas_regadas_origem || 0);
  return { orig, app, total: orig + app, plOrig, plApp, litros: (plOrig + plApp) * CFG.litrosPlanta };
}
const jaRegado = (a) => regasDoCampoInfo(a).total > 0;
// borda azul = já recebeu rega NESTA ronda (16/10/2026, Valdo: "zera em cada ronda"). Na 1.ª ronda contam também as regas
// de antes da app (ficheiro do Dalmar); a partir da 2.ª ronda só conta a rega da ronda (interior verde).
const bordaAzul = (a, s = situacao(a)) => s.cod === 'feita' || ((s.n || 1) === 1 && jaRegado(a));
// v204 (05/11/2026, Valdo: "priorizar… os que ainda não receberam água nem uma vez"): primeiro os campos que nunca receberam
// água, nem na app nem no WhatsApp (ficheiro do Dalmar, areas.wa_ultima). Registo do WhatsApp só por produtor (wa_por_pr,
// regas_origem_por_pr): não se sabe que campo foi regado, conta como nunca regado (Valdo: o KMZ de 04/11 também não diz).
// Enquanto a equipa tiver campos destes, um campo que já recebeu água só se rega com autorização do supervisor, dada para
// o dia de rega seguinte (autorizacoes_rega). Os campos por terminar e os de apoio entre equipas não ficam presos.
function nuncaAgua(a) {
  if (!a || (S.estado[a.id]?.n || 0) > 0) return false;
  if (a.wa_ultima && !a.wa_por_pr) return false;
  if (!a.regas_origem_por_pr && (a.n_regas_origem || 0) > 0) return false;
  return !regadosNoTelefone().has(a.id);
}
let _regTel = null;                                    // campos com rega real no telefone (fila + equipa), guardado 0,5 s
function regadosNoTelefone() {
  if (_regTel && Date.now() - _regTel.t < 500) return _regTel.s;
  const s = new Set(S.fechSemPl || []);                 // rega real sem plantas vivas (v200) também conta
  for (const r of filaRegistos()) if (!r.teste && (r.plantas_regadas > 0 || r.campo_fechado)) s.add(r.area_id);
  for (const r of meusRegistos()) s.add(r.area_id);
  _regTel = { t: Date.now(), s }; return s;
}
const ultimaAgua = (a) => [ultimaRega(a), a.wa_ultima && !a.wa_por_pr ? a.wa_ultima : null].filter(Boolean).sort().pop() || null;
const nuncaDaEquipa = (act) => (act ? S.areas.filter((x) => x.activista_id === act && nuncaAgua(x)) : []);
const autorizacao = (id, dia = hojeISO()) => (S.autoriz || []).find((z) => z.area_id === id && z.para_data === dia) || null;
const autorizacoesDe = (id) => (S.autoriz || []).filter((z) => z.area_id === id && z.para_data >= hojeISO());
const podeAutorizar = (a) => !!(a?.activista_id && !S.perfil?.so_teste && (S.perfil?.papel === 'gestor' || (S.perfil?.papel === 'supervisor' && !S.perfil?.ve_tudo && meuCampo(a))));
// dia de rega seguinte: amanhã (sábado → segunda; não há rega ao domingo), como privado.dia_verif no servidor
function diaRegaSeguinte() { const d = new Date(); d.setDate(d.getDate() + (d.getDay() === 6 ? 2 : 1)); return d.toLocaleDateString('sv-SE'); }
// campos nunca regados da equipa que impedem a entrada neste campo (ou null)
function bloqueioAgua(a) {
  if (!regaOn()) return null;   // v277: rega desligada
  if (!a?.activista_id || nuncaAgua(a) || infoTerminar(a) || apoioMeu(a.id) || autorizacao(a.id)) return null;
  const l = nuncaDaEquipa(a.activista_id);
  return l.length ? l : null;
}
const plantasTxt = (a) => (a.vivas > 0 ? `${num(a.vivas)} plantas vivas` : `${num(a.instaladas)} mudas plantadas`);
const plantasN = (a) => (a.vivas > 0 ? a.vivas : a.instaladas) || 0;
const nomeAct = (id) => (S.activistas.find((x) => x.id === id) || {}).nome || '(por atribuir)';
const minhas = () => S.areas.filter((a) => a.activista_id && a.activista_id === S.perfil?.activista_id);
// supervisores vêem todos os campos, mas têm a sua lista (24/10/2026, Valdo): campos dos activistas da equipa e,
// sem activista, os das comunidades da equipa. Fora da lista: só ver, ou passar o campo para a sua equipa (com motivo).
const listaPropria = () => ['supervisor', 'tecnico'].includes(S.perfil?.papel) && Array.isArray(S.visiveis);   // técnicos desde 24/10/2026 (Valdo)
const meuCampo = (a) => !listaPropria() || (a.activista_id ? S.visiveis.includes(a.activista_id) : (S.minhasCom || []).includes(a.comunidade));
const meusCampos = () => S.areas.filter(meuCampo);
const visiveis = () => (S.filtro === 'meus' && S.perfil?.papel === 'activista' ? [...minhas(), ...S.areas.filter((a) => apoioMeu(a.id))] : S.filtro === 'meus' && listaPropria() ? meusCampos() : S.areas);

// ---------- fila offline ----------
const filaRegistos = () => LS.get('fila', []);
function porNaFila(reg) { const f = filaRegistos(); f.push(reg); LS.set('fila', f); _regTel = null; }
// Erro passageiro = sem rede, tempo esgotado, sessão expirada, base de dados ocupada: pára o envio e tenta mais tarde.
// Qualquer outro código é uma recusa do servidor (restrição, permissão, formato, mensagem de uma função): esse registo
// fica de lado, marcado, e os outros seguem (caso de 02/11: 23514 em `constrangimentos` prendeu 4 telefones 3–4 dias).
function erroPassageiro(e) {
  if (!e) return false;
  const c = String(e.code || ''), m = String(e.message || '');
  if (!c) return true;
  if (/^PGRST[03]/.test(c) || /JWT|fetch|network|abort|timeout/i.test(m)) return true;
  return ['57014', '57P01', '57P03', '53300', '08000', '08003', '08006', '40001', '40P01'].includes(c);
}
const erroSessao = (e) => !!e && (/^PGRST3/.test(String(e.code || '')) || /JWT/i.test(String(e.message || '')));
// marca o registo recusado na própria fila (não sai do telefone: o activista não o pode descartar) e regista o problema
function marcarRecusa(fila, item, e, tabela, igual = (x) => x.id === item.id) {
  const agora = new Date().toISOString();
  LS.set(fila, LS.get(fila, []).map((x) => !igual(x) ? x : { ...x, _recusa: { codigo: String(e.code || ''), msg: String(e.message || '').slice(0, 300), tabela, desde: x._recusa?.desde || agora, ultima: agora, tentativas: (x._recusa?.tentativas || 0) + 1 } }));
  problemaApp('envio_recusado', `${tabela}: ${e.message}`, { codigo: e.code || null, id: item.id, area: item.area_id || null, fila });
}
// os envios que ainda deitam fora o que o servidor recusa passam a deixar rasto em problemas_app
function avisoRecusado(e, txt, tipo) { problemaApp('envio_descartado', String(e?.message || ''), { codigo: e?.code || null }); aviso(txt, tipo); }
// v302 (01/12/2026, Valdo: «Trata disto»): todas as filas guardam o que o servidor recusa (antes, queimadas, acompanhamentos,
// inventários, sugestões, manutenção, coqueiros, medições, recontagens e monitorias deitavam-no fora)
const FILAS_RECUSA = ['fila', 'filaJ', 'filaAlt', 'filaChuva', 'filaAct', 'filaPlt', 'filaMudas', 'filaQueim', 'filaAcomp', 'filaMorb', 'filaSug', 'filaMan', 'filaCoq', 'filaMed', 'filaRecG', 'filaRec', 'filaMon', 'filaExp', 'filaEvid'];
// v302: fotografia recusada pelo armazenamento (4xx: formato, tamanho, permissão) = recusa como as outras; sem rede ou servidor ocupado pára o envio
function fotoRecusada(e) { const st = +(e?.status || e?.statusCode || 0), m = String(e?.message || ''); return st >= 400 && st < 500 && ![401, 408, 429].includes(st) && !/JWT|fetch|network|abort|timeout/i.test(m); }
const erroFoto = (e) => ({ code: 'FOTO' + (e?.status || e?.statusCode || ''), message: 'Fotografia: ' + String(e?.message || '') });
const recusados = () => FILAS_RECUSA.flatMap((f) => (LS.get(f, []) || []).filter((x) => x && x._recusa).map((x) => ({ fila: f, x })));
let aSincronizar = false, aSincronizarDesde = 0, sincN = 0;
const LIMITE_SINC_MS = 5 * 60 * 1000;
async function sincronizar(silencioso = false) {
  // um envio que não acaba em 5 min não bloqueia os seguintes (cada pedido já tem limite; isto cobre o resto)
  if (aSincronizar && Date.now() - aSincronizarDesde < LIMITE_SINC_MS) return;
  if (aSincronizar) problemaApp('sinc_presa', 'Envio anterior sem fim ao fim de 5 min');
  const meu = ++sincN; aSincronizar = true; aSincronizarDesde = Date.now();
  try { await sincronizarAgora(silencioso); } finally { if (sincN === meu) aSincronizar = false; }
}
async function sincronizarAgora(silencioso) {
  const f = [...filaRegistos()].sort((a, b) => (a._recusa ? 1 : 0) - (b._recusa ? 1 : 0));   // os recusados no fim
  if (!navigator.onLine) { actSync(); if (!silencioso) aviso('Sem rede. Os registos ficam guardados no telefone.', 'info'); return; }
  if (S.credPend && !(await autenticarPendente())) { actSync(); return; }
  let enviados = 0, erro = null, sessao = false, recusadas = 0;
  envio: for (const reg of f) {
    const { constr, fotos, _recusa, ...linha } = reg;
    for (const [tipo, em] of Object.entries(fotos || {})) {   // fotografias da rega (entrada, rega, saída) primeiro
      const k = `${reg.id}-${tipo}`, caminho = `${S.perfil.id}/${k}.jpg`;
      let b = null; try { b = await FOTOS.ler(k); } catch {} b = b || S.fotosMem?.[k] || null;
      if (b) { const up = await sb.storage.from('rega-fotos').upload(caminho, b, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) { erro = up.error.message; break envio; } marcarRecusa('fila', reg, erroFoto(up.error), 'rega-fotos'); recusadas++; continue envio; } }
      linha['foto_' + tipo] = b ? caminho : null; linha['foto_' + tipo + '_em'] = em;
    }
    const r1 = await sb.from('registos_rega').upsert(linha, { onConflict: 'id', ignoreDuplicates: true });
    if (r1.error) {
      if (erroPassageiro(r1.error)) { erro = r1.error.message; sessao = erroSessao(r1.error); break; }
      marcarRecusa('fila', reg, r1.error, 'registos_rega'); recusadas++; continue;
    }
    if (constr?.length) {
      const r2 = await sb.from('constrangimentos').upsert(constr.map((c) => ({ ...c, registo_id: reg.id })), { onConflict: 'id', ignoreDuplicates: true });
      if (r2.error) {
        if (erroPassageiro(r2.error)) { erro = r2.error.message; sessao = erroSessao(r2.error); break; }
        marcarRecusa('fila', reg, r2.error, 'constrangimentos'); recusadas++; continue;   // a rega fica na fila até os constrangimentos entrarem
      }
    }
    // já está no servidor: passa da fila para "meus registos" no mesmo passo (não se perde nem se conta duas vezes)
    const m = LS.get('meusRegs', []); if (!m.some((x) => x.id === reg.id)) m.push({ id: reg.id, area_id: reg.area_id, activista_id: reg.activista_id, data: reg.data, ronda: reg.ronda, plantas_regadas: reg.plantas_regadas, plantas_20l: reg.plantas_20l ?? null, pessoas: reg.pessoas ?? null, entrada_em: reg.entrada_em ?? null, tuk_chegada: reg.tuk_chegada ?? null, tuk_extra: reg.tuk_extra ?? null, teste: reg.teste, campo_fechado: reg.campo_fechado ?? null });
    LS.set('meusRegs', m);
    LS.set('fila', filaRegistos().filter((x) => x.id !== reg.id));
    for (const tipo of Object.keys(fotos || {})) { try { await FOTOS.apagar(`${reg.id}-${tipo}`); } catch {} }
    enviados++;
  }
  if (!erro) {                                           // início do dia (pessoas presentes)
    for (const j of [...LS.get('filaJ', [])].sort((a, b) => (a._recusa ? 1 : 0) - (b._recusa ? 1 : 0))) {
      const { _recusa, ...jj } = j;
      const r3 = await sb.from('jornadas').upsert(jj, { onConflict: 'id', ignoreDuplicates: true });
      if (r3.error) {
        if (erroPassageiro(r3.error)) { erro = r3.error.message; sessao = erroSessao(r3.error); break; }
        marcarRecusa('filaJ', j, r3.error, 'jornadas'); recusadas++; continue;
      }
      LS.set('filaJ', LS.get('filaJ', []).filter((x) => x.id !== j.id));
    }
  }
  let alteradas = 0;
  if (!erro) {                                           // coordenadas e atribuições feitas no terreno
    for (const x of LS.get('filaAlt', [])) {
      // recontagem directa do M&E (v64–v66) deixou de existir: passa a ser feita pelos oficiais de M&E (18/10/2026, Valdo)
      if (x.tipo === 'recontagem') { LS.set('filaAlt', LS.get('filaAlt', []).filter((y) => y.id !== x.id)); aviso('A recontagem passou a ser feita pelos oficiais de M&E: a recontagem guardada neste telefone não foi enviada.', 'erro'); continue; }
      const r4 = x.tipo === 'coord'
        ? await sb.rpc('gravar_coordenada', { p_area: x.area_id, p_lat: x.lat, p_lon: x.lon, p_precisao: x.precisao })
        : x.tipo === 'zona' ? await sb.rpc('definir_zona', { p_area: x.area_id, p_zona: x.zona })
        : x.tipo === 'comunidade' ? await sb.rpc('definir_comunidade', { p_area: x.area_id, p_comunidade: x.comunidade })
        : x.tipo === 'limites' ? await sb.rpc('abrir_limites', { p_area: x.area_id, p_abrir: x.abrir, p_motivo: x.motivo || null })
        : x.tipo === 'aprovar' ? await sb.rpc('aprovar_poligono', { p_area: x.area_id, p_aprovar: x.aprovar, p_motivo: x.motivo || null })
        : x.tipo === 'poligono' ? await sb.rpc('gravar_poligono', { p_area: x.area_id, p_pontos: x.pontos, p_precisao: x.precisao, p_medido_em: x.medido_em })
        : x.tipo === 'planta' ? await sb.rpc('gravar_planta', { p_id: x.planta.id, p_area: x.area_id, p_n: x.planta.n, p_lat: x.planta.lat, p_lon: x.planta.lon, p_precisao: x.planta.precisao_m, p_em: x.planta.marcada_em, p_estado: x.planta.estado, p_cavaroda: x.planta.cavaroda, p_mulching: x.planta.mulching })
        : x.tipo === 'planta_est' ? await sb.rpc('estado_planta', { p_id: x.planta_id, p_estado: x.estado, p_cavaroda: x.cavaroda, p_mulching: x.mulching, p_em: x.em })
        : x.tipo === 'planta_rem' ? await sb.rpc('remover_planta', { p_id: x.planta_id, p_em: x.em })
        : x.tipo === 'plantas_rega' ? await sb.rpc('corrigir_plantas_rega', { p_id: x.registo_id, p_plantas: x.plantas, p_motivo: x.motivo, p_em: x.em })
        : x.tipo === 'tuk_rega' ? await sb.rpc('corrigir_tuk_rega', { p_id: x.registo_id, p_codigo: x.codigo, p_outro: x.outro, p_chegada: x.chegada, p_motivo: x.motivo, p_em: x.em })   // v241
        : x.tipo === 'aval_sug' ? await sb.rpc('avaliar_sugestao', { p_id: x.sug_id, p_estado: x.estado, p_nota: x.nota })
        : x.tipo === 'msg_vista' ? await sb.rpc('mensagem_vista', { p_id: x.msg_id, p_em: x.em })   // v258
        : x.tipo === 'msg_resp' ? await sb.rpc('responder_mensagem', { p_id: x.resp_id, p_msg: x.msg_id, p_texto: x.texto, p_em: x.em })
        : x.tipo === 'com_act' ? await sb.rpc('definir_comunidade_activista', { p_activista: x.activista_id, p_comunidade: x.comunidade })
        : x.tipo === 'membro' ? await sb.rpc('gravar_membro', { p_id: x.membro_id, p_activista: x.activista_id, p_nome: x.nome, p_activo: x.activo, p_motivo: x.motivo || null })
        : x.tipo === 'presencas' ? (x.ausente ? await sb.rpc('gravar_presencas2', { p_id: x.pres_id, p_activista: x.activista_id, p_data: x.data, p_presentes: x.presentes, p_outros: x.outros || 0, p_activista_presente: false })
          : await sb.rpc('gravar_presencas', { p_id: x.pres_id, p_activista: x.activista_id, p_data: x.data, p_presentes: x.presentes, p_outros: x.outros || 0 }))
        : x.tipo === 'justif' ? await sb.rpc('justificar_rega', { p_id: x.registo_id, p_motivo: x.motivo })
        : x.tipo === 'dia_sem_rega' ? await enviarDiaSemRega(x.d)
        : x.tipo === 'dia_sem_rega_rem' ? await sb.rpc('remover_dia_sem_rega', { p_id: x.dsr_id })
        : x.tipo === 'conf_dsr' ? await sb.rpc('confirmar_dia_sem_rega', { p_id: x.dsr_id, p_nota: x.nota || null })
        : x.tipo === 'meta_mot' ? await sb.rpc('gravar_meta_motivo', { p_id: x.mm_id, p_activista: x.activista_id, p_data: x.data, p_motivo: x.motivo })   // v226
        : x.tipo === 'meta_mot2' ? await sb.rpc('gravar_meta_motivo2', { p_id: x.mm_id, p_activista: x.activista_id, p_data: x.data, p_tipo: x.mtipo, p_texto: x.texto })   // v246
        : x.tipo === 'retirar' ? await sb.rpc('retirar_da_rega', { p_area: x.area_id, p_motivo: x.motivo, p_obs: x.obs || null, p_em: x.em })   // v205
        : x.tipo === 'agua' ? await sb.rpc('gravar_recolha_agua', { p_id: x.agua_id, p_activista: x.activista_id, p_em: x.em, p_lat: x.lat, p_lon: x.lon, p_precisao: x.precisao })   // v235
        : x.tipo === 'horas_extras' ? await sb.rpc('activar_horas_extras', { p_id: x.he_id, p_activista: x.activista_id, p_data: x.data, p_em: x.em })
        : x.tipo === 'it_fecho' ? await sb.rpc('fechar_itinerario_dia', { p_plano: x.plano_id, p_dia: x.dia_n, p_data: x.data, p_falhas: x.falhas })   // v248
        : x.tipo === 'concluir' ? (filaAct().some((y) => y.area_id === x.area_id) ? { adiar: true } : await sb.rpc('concluir_cavaroda2', { p_area: x.area_id, p_em: x.em, p_mot_mulching: x.mot_mul || null, p_mot_texto: x.mot_mul_txt || null }))   // v248, v321
        : x.tipo === 'chefe_man' ? { error: null }   // v239: já não há chefes de manutenção (14/11/2026, Valdo); o pedido antigo sai da fila
        : await sb.rpc('atribuir_area2', { p_area: x.area_id, p_activista: x.activista_id, p_motivo: x.motivo || null });
      if (r4.adiar) continue;                            // v248: a conclusão espera que a cava-roda desse campo seja enviada
      if (r4.error && erroPassageiro(r4.error)) { erro = r4.error.message; sessao = erroSessao(r4.error); break; }   // sem rede: fica na fila
      if (r4.error) { marcarRecusa('filaAlt', x, r4.error, x.tipo || 'atrib'); recusadas++; continue; }   // recusado: fica na fila, marcado (antes saía e perdia-se)
      LS.set('filaAlt', LS.get('filaAlt', []).filter((y) => y.id !== x.id)); if (!['aval_sug', 'msg_vista', 'msg_resp', 'com_act', 'justif', 'dia_sem_rega', 'dia_sem_rega_rem', 'conf_dsr', 'membro', 'presencas', 'meta_mot', 'meta_mot2', 'agua', 'chefe_man', 'horas_extras', 'it_fecho'].includes(x.tipo)) alteradas++;
      if (x.tipo === 'horas_extras') {   // v249: fica já no telefone como enviada (sem esperar pela lista do servidor), para o Hoje não perder o «Cancelar»
        const L = (LS.get('horasExtras', []) || []).filter((h) => !(h.activista_id === x.activista_id && h.data === x.data));
        L.push({ id: x.he_id, activista_id: x.activista_id, data: x.data, por: S.perfil?.nome, em: x.em }); LS.set('horasExtras', L);
        carregarHorasExtras();
      }
      if (x.tipo === 'it_fecho') carregarItEstado().catch(() => {});
      if (x.tipo === 'concluir') { const o = LS.get('conclusoes', {}) || {}; delete o[x.area_id]; LS.set('conclusoes', o); }
    }
  }
  if (!erro && filaAct().length) erro = await enviarAct();   // cava-roda e mulching (depois do início do dia)
  if (!erro && (filaPlt().length || filaMudas().length)) erro = await enviarPlt();   // v300: plantio e chegada das mudas
  if (!erro && (LS.get('filaAlt', []) || []).some((x) => x.tipo === 'concluir' && !x._recusa && !filaAct().some((y) => y.area_id === x.area_id))) {
    for (const x of LS.get('filaAlt', []).filter((y) => y.tipo === 'concluir')) {   // v248: conclusões que esperavam pela cava-roda
      const r = await sb.rpc('concluir_cavaroda2', { p_area: x.area_id, p_em: x.em, p_mot_mulching: x.mot_mul || null, p_mot_texto: x.mot_mul_txt || null });
      if (r.error && erroPassageiro(r.error)) { erro = r.error.message; break; }
      if (r.error) { marcarRecusa('filaAlt', x, r.error, 'concluir'); recusadas++; continue; }
      LS.set('filaAlt', LS.get('filaAlt', []).filter((y) => y.id !== x.id));
    }
  }
  if (!erro) erro = await enviarPercurso();
  if (!erro && podeVerPercursos() && Date.now() - (S.percActEm || 0) > 15 * 60 * 1000) { S.percActEm = Date.now(); actualizarPercursos(hojeISO()).catch(() => {}); }
  if (!erro) erro = await enviarMonitorias();
  if (!erro) {                                           // chuva medida no pluviómetro
    for (const c of LS.get('filaChuva', [])) {
      let foto = null; try { foto = await FOTOS.ler(c.id); } catch {} foto = foto || S.fotosMem?.[c.id] || null;
      const caminho = `${S.perfil.id}/${c.id}.jpg`;
      if (foto) { const up = await sb.storage.from('chuva-fotos').upload(caminho, foto, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) { erro = up.error.message; break; } marcarRecusa('filaChuva', c, erroFoto(up.error), 'chuva-fotos'); recusadas++; continue; } }
      const { _recusa, ...cc } = c;
      const r5 = await sb.from('chuva').upsert({ ...cc, zona: c.zona ?? null, teste: !!c.teste, foto_path: foto ? caminho : null }, { onConflict: c.teste ? 'id' : 'data,comunidade,zona,activista_id' });
      if (r5.error && erroPassageiro(r5.error)) { erro = r5.error.message; sessao = erroSessao(r5.error); break; }
      if (r5.error) { marcarRecusa('filaChuva', c, r5.error, 'chuva'); recusadas++; continue; }   // fica no telefone com a fotografia
      LS.set('filaChuva', LS.get('filaChuva', []).filter((y) => y.id !== c.id));
      try { await FOTOS.apagar(c.id); } catch {}
    }
  }
  if (!erro) erro = await enviarQueimadas();
  if (!erro) erro = await enviarAcomp();
  if (!erro && LS.get('filaMorb', []).length) erro = await enviarMorb();
  if (!erro && LS.get('filaExp', []).length) erro = await enviarExp();   // v311
  if (!erro && LS.get('filaEvid', []).length) erro = await enviarEvid();   // v329
  if (!erro) erro = await enviarSugestoes();
  if (!erro && filaMan().length) erro = await enviarManut();
  if (!erro && filaCoq().length) erro = await enviarCoq();
  if (!erro && filaMed().length) erro = await enviarMed();
  if (!erro) erro = await enviarGestaoRecontagens();
  if (!erro) erro = await enviarRecontagens();
  if (!erro && (LS.get('filaTrilho', []) || []).length) await enviarTrilhos();
  if (erro && recusadas && !sessao) await enviarProblemas();
  if (!erro) LS.set('ultimaSync', new Date().toISOString());   // v316: antes do estado do telefone, para o servidor receber a hora desta sincronização
  if (!sessao && (!erro || recusadas)) enviarEstadoTelefone().catch(() => {});   // v302 (passo C)   // o servidor respondeu às recusas: o relatório delas também deve chegar
  if (!erro) { if (alteradas) await recarregarAreas(); if (S.manutMudou) { S.manutMudou = false; await carregarManut().catch(() => {}); } await carregarEstado(); if (Date.now() - _msgEm > 5 * 60000) carregarMensagens().then(() => avisoMensagens(0, true)).catch(() => {}); }
  actSync();
  if (sessao) aviso('A sessão expirou. Feche a app, abra-a de novo e tente outra vez.', 'erro');
  else if (recusadas && !erro) aviso('Alguns registos foram recusados pelo servidor. Toque no botão vermelho do topo para ver quais.', 'erro');
  else if (!silencioso) aviso(erro ? 'Falhou o envio: ' + erro : enviados ? `${enviados} registo(s) enviados.` : 'Tudo sincronizado.', erro ? 'erro' : 'ok');
  if ($('#pe-lista')) ecraPorEnviar();   // ecrã «Registos por enviar» aberto: actualiza
}
function nPorEnviar() {
  return filaRegistos().length + LS.get('filaJ', []).length + LS.get('filaAlt', []).length + LS.get('filaMon', []).length + LS.get('filaChuva', []).length + LS.get('filaQueim', []).length + LS.get('filaAcomp', []).length + LS.get('filaMorb', []).length + LS.get('filaExp', []).length + LS.get('filaEvid', []).length + LS.get('filaRec', []).length + LS.get('filaRecG', []).length + LS.get('filaSug', []).length + LS.get('filaMan', []).length + LS.get('filaCoq', []).length + LS.get('filaMed', []).length + (LS.get('filaAct', []) || []).length + filaPlt().length + filaMudas().length;
}
// v302 (passo C, decisão do Valdo de 10/11/2026: aviso depois de 1 hora, para o técnico e o supervisor): o telefone diz ao servidor
// quantos registos tem por enviar e quais o servidor recusou; no máximo de 30 em 30 min, ou logo que isso muda
async function enviarEstadoTelefone() {
  if (!navigator.onLine || !S.perfil || window.DEMO) return;
  const rec = recusados(), n = nPorEnviar(), desde = rec.map((r) => r.x._recusa?.desde).filter(Boolean).sort()[0] || null;
  const assin = JSON.stringify([n, rec.length, desde]), ult = LS.get('estadoTelEnv', null);
  if (ult && ult.a === assin && Date.now() - ult.t < 30 * 60e3) return;
  const recusas = rec.slice(0, 20).map(({ fila, x }) => ({ fila: NOMES_FILA[fila] || fila, tabela: x._recusa?.tabela || null, codigo: x._recusa?.codigo || null,
    msg: String(x._recusa?.msg || '').slice(0, 200), desde: x._recusa?.desde || null, tentativas: x._recusa?.tentativas || 0, area_id: x.area_id || null,
    produtor: x.produtor || (x.area_id ? (S.areas || []).find((a) => a.id === x.area_id)?.produtor : null) || null }));
  const r = await sb.rpc('gravar_estado_telefone', { p: { versao: versaoApp(), por_enviar: n, recusados: rec.length, recusa_desde: desde, recusas, ultima_sync: LS.get('ultimaSync') || null } });
  if (!r.error) LS.set('estadoTelEnv', { a: assin, t: Date.now() });
}
// lista dos telefones com registos recusados há mais de 1 hora (O meu dia e Gestão › Equipa de campo)
function linhasTelefones(L) {
  return (L || []).map((t) => `<div class="sub tel-rec"><b class="sem-trad">${esc(t.nome || '')}</b>${t.equipa && t.equipa !== t.nome ? ` · <span class="sem-trad">${esc(t.equipa)}</span>` : ''} · <b>${num(t.recusados)}</b> <span>recusados desde</span> ${fmtDataHora(t.desde)}${t.versao ? ` · v${esc(t.versao)}` : ''}
    ${(t.recusas || []).slice(0, 3).map((r) => `<div class="pequeno" style="margin-left:8px">⚠️ <span>${esc(r.fila || '')}</span>${r.produtor ? ` · <span class="sem-trad">${esc(r.produtor)}</span>` : ''}: <span class="sem-trad">${esc(r.msg || '')}</span></div>`).join('')}</div>`).join('');
}
const NOTA_TEL = '<p class="pequeno">O servidor recusou estes registos e eles continuam no telefone (não se perdem). Avise o gestor com o nome e a mensagem: o problema resolve-se no servidor e o telefone volta a enviar sozinho.</p>';
function actSync() {
  const n = nPorEnviar(), b = $('#h-sync'), u = LS.get('ultimaSync');
  const nr = recusados().length;
  b.textContent = n ? (nr ? `${n} por enviar · ${nr} recusado(s)` : `${n} por enviar`) : (u ? 'Sinc. ' + fmtHora(u) : 'Sincronizar');
  b.classList.toggle('pend', n > 0 && !nr); b.classList.toggle('recusa', nr > 0);
}

// v293 (30/11/2026, Guidion e Raul: faltavam comunidades na lista): o servidor devolve no máximo 1000 linhas
// por pedido e desde a v288 há 1900 campos activos; lê-se em páginas de 1000 até vir uma página incompleta.
async function lerPaginas(q, n = 1000) {
  let out = [];
  for (let de = 0; de < 50000; de += n) {
    const r = await q(de, de + n - 1);
    if (r.error) return r;
    const d = Array.isArray(r.data) ? r.data : [];
    out = out.concat(d);
    if (d.length < n) break;
  }
  return { data: out, error: null };
}
function lerAreas() { return lerPaginas((de, ate) => sb.from('areas').select(COLS_AREAS).eq('activa', true).order('comunidade').order('id').range(de, ate)); }

// ---------- dados ----------
// todos os pedidos saem ao mesmo tempo (antes eram uns atrás dos outros)
async function carregarTudo() {
  const [p, ac, ar, zs, est, lc, pc, qm, po, rc, pv, cf] = await Promise.all([
    sb.from('perfis').select('id,nome,papel,activista_id,titulo,gere_acessos,trocar_senha,marca_coqueiros,so_teste,ve_tudo,ve_campos_projecto').eq('id', S.user.id).maybeSingle(),
    sb.from('activistas').select('id,nome,comunidade_principal,tecnico,supervisor,activo,equipa_tamanho,sem_telefone').order('nome'),
    lerAreas(),   // v293: em páginas de 1000 (o servidor só devolve 1000 de cada vez)
    sb.from('zonas').select('comunidade,zona').order('zona'),
    lerPaginas((de, ate) => sb.rpc('estado_ronda3').order('area_id').range(de, ate)),
    sb.rpc('lista_comunidades'),
    lerPaginas((de, ate) => sb.rpc('pontos_comunidades').order('lat').order('lon').range(de, ate)),
    sb.from('queimadas').select('id,area_id,data,observacao,foto_path,registada_por,registada_em,plantas_afectadas,plantas_mortas,recontagem_em,vivas_recontadas,recontagem_obs').eq('removida', false).range(0, 9999),
    sb.from('pocos').select('id,codigo,comunidade,fonte,lat,lon,foto_path,observacao').range(0, 4999),
    sb.rpc('recontagens_lista'),
    sb.from('pluviometros').select('id,nome,comunidade,zona,lat,lon,ultima_leitura_origem').eq('activo', true).order('nome'),
    sb.from('config').select('chave,valor').in('chave', ['rega_activa']),   // v277
  ]);
  if (p.error) throw new Error(p.error.message);
  if (!p.data) throw new Error('Este utilizador não tem perfil na app. Fale com o gestor.');
  if (ac.error || ar.error) throw new Error((ac.error || ar.error).message);
  S.perfil = p.data; S.activistas = ac.data; S.areas = aplicarPendentes(semNulos(ar.data));
  if (!zs.error) { S.zonas = zs.data; LS.set('zonas', S.zonas); }
  if (!lc.error && Array.isArray(lc.data)) { S.comunidades = lc.data; LS.set('comunidades', S.comunidades); }
  if (!po.error && Array.isArray(po.data)) { S.pocos = po.data; LS.set('pocos', S.pocos); }
  if (pv && !pv.error && Array.isArray(pv.data)) { S.pluvs = pv.data; LS.set('pluvs', S.pluvs); }
  if (cf && !cf.error && Array.isArray(cf.data)) { const r = cf.data.find((x) => x.chave === 'rega_activa'); if (r) LS.set('regaActiva', r.valor === true || r.valor === 'true'); }   // v277
  carregarTuks(); carregarTuksHoje();
  if (!qm.error && Array.isArray(qm.data)) { S.queimadas = qm.data; LS.set('queimadas', S.queimadas); }
  if (!rc.error && Array.isArray(rc.data)) { S.recont = rc.data; LS.set('recont', S.recont); _recontEm = Date.now(); }
  if (['me', 'gestor'].includes(p.data.papel)) oficiais().catch(() => {});
  carregarNPlantas().catch(() => {});
  carregarNMorb().catch(() => {});
  carregarCr().catch(() => {});   // v279
  carregarPltCfg().then(carregarPltTot).catch(() => {});   // v300
  carregarSugFeitas().catch(() => {});
  carregarMensagens().catch(() => {});   // v258: mensagens do gestor
  actualizarAvisosPush().catch(() => {});   // v275: avisos das mensagens com a app fechada
  carregarExpansao().catch(() => {});
  carregarEmExp().catch(() => {});   // v338
  carregarProj().catch(() => {});   // v268
  carregarManut().catch(() => {});   // lista dos oficiais no telefone (encaminhar sem rede)
  if (!pc.error && Array.isArray(pc.data)) { S.pontosCom = pc.data.map((x) => [x.comunidade, x.zona, +(+x.lat).toFixed(5), +(+x.lon).toFixed(5)]); LS.set('pontosCom', S.pontosCom); }
  // senha/PIN provisório dado pelo gestor: a pessoa escolhe outro (18/10/2026, Valdo)
  if (S.perfil.trocar_senha && !S.trocaAberta) setTimeout(() => ecraTrocarSenha(true), 400);
  // conta só de testes (28/10/2026, Valdo: Abdala Bernardo, IT da SAN): no servidor só ficam regas, chuva e percursos de teste
  if (S.perfil.so_teste && !S.avisouSoTeste) { S.avisouSoTeste = true; setTimeout(() => aviso('🧪 Conta de testes: só ficam gravadas as regas, a chuva e os percursos de teste. O resto o servidor não grava.', 'info'), 2500); }
  // aviso ao entrar: ao M&E, recontagens por encaminhar e por validar; ao oficial, recontagens para fazer
  if (['me', 'oficial_me'].includes(S.perfil.papel) && !S.avisouRecontagem) {
    S.avisouRecontagem = true;
    const l = recontagens(), n = souOficial() ? recPorFazer().length : l.filter((r) => ['por_encaminhar', 'enviada'].includes(r.estado)).length;
    if (n) setTimeout(() => aviso(souOficial() ? `📋 ${n} ${n === 1 ? 'recontagem para fazer' : 'recontagens para fazer'}: veja no Hoje.` : `📋 ${n} ${n === 1 ? 'recontagem por encaminhar ou validar' : 'recontagens por encaminhar ou validar'}: veja no Hoje › Recontagens das plantas.`, 'info'), 1500);
  }
  S.visiveis = null;
  if (['tecnico', 'supervisor'].includes(S.perfil.papel)) {
    const [v, mc] = await Promise.all([sb.rpc('meus_activistas'), sb.rpc('minhas_comunidades'), carregarMonitoria()]);
    S.visiveis = v.error ? null : v.data; LS.set('visiveis', S.visiveis);
    if (!mc.error) { S.minhasCom = mc.data || []; LS.set('minhasCom', S.minhasCom); }
  }
  LS.set('perfil', S.perfil); LS.set('activistas', S.activistas); LS.set('areas', S.areas);
  await carregarEstado(est);
  setTimeout(() => avisoPlanos(), 1500);              // v250: planos das equipas por aprovar
  setTimeout(() => avisoMensagens(), 1200);           // v258: mensagens do gestor por ver
}
async function carregarEstado(pronto) {
  let { data, error } = pronto || await lerPaginas((de, ate) => sb.rpc('estado_ronda3').order('area_id').range(de, ate));
  if (error) ({ data, error } = await sb.rpc('estado_ronda2'));   // v154: estado_ronda3 = + campos por terminar
  if (error) return;
  S.estado = {}; for (const e of data) S.estado[e.area_id] = { u: e.ultima_rega, ronda: e.ronda_actual, feita: e.regada_na_ronda, n: e.regas_app || 0, pl: e.plantas_app || 0, pt: !!e.por_terminar, plr: e.plantas_ronda || 0, dp: e.data_parcial || null };
  LS.set('estado', S.estado); LS.set('estadoEm', new Date().toISOString());
  // v155: os pedidos seguintes saem ao mesmo tempo (antes eram uns atrás dos outros)
  const papel = S.perfil?.papel, tarefas = [];
  tarefas.push(carregarHorasExtras());                   // horas extras de hoje (15:30)
  carregarTrilhos().catch(() => {});                     // v193: trilhos para a navegação (só o que mudou); v249: sem esperar
  if (!['cliente', 'oficial_me'].includes(papel)) tarefas.push(sb.rpc('planos_lista').then((q) => { if (!q.error && Array.isArray(q.data)) LS.set('planos', q.data); }));
  if (VER_MEMBROS.includes(papel))                       // nomes das pessoas de cada equipa (v135, lista do RH de 23/10/2026)
    tarefas.push(sb.rpc('ausentes_hoje').then((q) => { if (!q.error && Array.isArray(q.data)) LS.set('ausentes', { data: hojeISO(), ids: q.data }); }));   // v171
    tarefas.push(sb.rpc('membros_lista').then((q) => { if (!q.error && Array.isArray(q.data)) { S.membros = q.data; aplicarMembrosPendentes(); LS.set('membros', S.membros); } }));
  if (souActivista() && S.perfil.activista_id) {        // registos da minha equipa (para a ronda funcionar sem rede)
    tarefas.push(sb.from('registos_rega').select('id,area_id,activista_id,apoio_para,data,ronda,plantas_regadas,plantas_20l,pessoas,entrada_em,tuk_chegada,tuk_extra,teste,campo_fechado')
      .or(`activista_id.eq.${S.perfil.activista_id},apoio_para.eq.${S.perfil.activista_id}`).eq('teste', false).gt('plantas_regadas', 0).range(0, 9999)
      .then((r) => { if (!r.error) LS.set('meusRegs', r.data); }));
  } else if (PODE_REGAR.includes(papel) && S.perfil?.id) {   // as minhas regas de teste dos últimos 14 dias
    const desde = new Date(Date.now() - 14 * 864e5).toLocaleDateString('sv-SE');
    tarefas.push(sb.from('registos_rega').select('area_id,data').eq('teste', true).eq('user_id', S.perfil.id).gte('data', desde).range(0, 999)
      .then((r) => { if (!r.error) { const t = {}; for (const x of r.data) if (!t[x.area_id] || x.data > t[x.area_id]) t[x.area_id] = x.data; LS.set('meusTestes', t); } }));
    if (['tecnico', 'supervisor'].includes(papel))     // quantas regas de teste já fez (desde sempre), para o aviso no Hoje (v92)
      tarefas.push(sb.from('registos_rega').select('id', { count: 'exact', head: true }).eq('teste', true).eq('user_id', S.perfil.id)
        .then((c) => { if (!c.error && c.count != null) LS.set('nTestes', c.count); }));
  }
  if (papel === 'activista') carregarMetaPend().catch(() => {});
  if (papel === 'activista') Promise.all(tarefas).then(() => carregarItEstado()).catch(() => {});   // v248: dias do itinerário fechados
  if (PODE_REGAR.includes(papel)) { carregarSemMotivo().catch(() => {}); carregarDiasSemRega().catch(() => {}); tarefas.push(carregarApoios()); }
  if (!['oficial_me'].includes(papel))                // v163: regas de outra equipa feitas antes de o campo passar para esta equipa
    tarefas.push(sb.rpc('regas_outra_equipa').then((q) => { if (!q.error && Array.isArray(q.data)) { S.outras = q.data; LS.set('outras', q.data); } }));
  if (!['cliente', 'oficial_me'].includes(papel)) {       // v204: autorizações do supervisor e campos fechados sem plantas
    tarefas.push(sb.rpc('autorizacoes_rega_lista').then((q) => { if (!q.error && Array.isArray(q.data)) { S.autoriz = q.data; LS.set('autoriz', q.data); } }));
    tarefas.push(sb.rpc('campos_fechados_sem_plantas').then((q) => { if (!q.error && Array.isArray(q.data)) { S.fechSemPl = q.data.map((x) => (typeof x === 'string' ? x : x.campos_fechados_sem_plantas || x.area_id)); LS.set('fechSemPl', S.fechSemPl); } }));
  }
  if (VER_TESTES_EQ.includes(papel))
    tarefas.push(sb.rpc('testes_equipa').then((q) => { if (!q.error && Array.isArray(q.data)) { S.testesEq = Object.fromEntries(q.data.map((x) => [x.area_id, { data: x.data, n: x.n, quem: x.quem }])); LS.set('testesEquipa', S.testesEq); } }));
  await Promise.all(tarefas.map((t) => Promise.resolve(t).catch(() => {})));
  desenharMapa(); desenharLista();
}
function carregarDoTelefone() {
  S.perfil = LS.get('perfil'); S.visiveis = LS.get('visiveis'); S.minhasCom = LS.get('minhasCom', []); S.zonas = LS.get('zonas', []); S.comunidades = LS.get('comunidades', []); S.pontosCom = LS.get('pontosCom', []); S.queimadas = LS.get('queimadas', []); S.nPlantas = LS.get('nPlantas', {}); S.nMorb = LS.get('nMorb', {}); S.testesEq = LS.get('testesEquipa', {}); S.recont = LS.get('recont', []); S.pocos = LS.get('pocos', []); S.pluvs = LS.get('pluvs', []); S.tuks = LS.get('tuks', []); S.activistas = LS.get('activistas', []); S.areas = LS.get('areas', []); S.estado = LS.get('estado', {}); S.mon = LS.get('mon', []); S.avisos = LS.get('avisos', []); S.manut = LS.get('manut', null); S.modo = LS.get('modo', 'rega'); S.membros = LS.get('membros', []); S.outras = LS.get('outras', []); S.autoriz = LS.get('autoriz', []); S.fechSemPl = LS.get('fechSemPl', []); S.expansao = LS.get('expansao', []); S.expPontos = LS.get('expPontos', []);
  return !!(S.perfil && S.areas.length);
}

// ---------- login ----------
// ---------- ecrã de entrada ----------
// C (campo): activista com PIN, técnico/supervisor com senha; B (escritório): restantes funções. O telefone lembra o último usado.
function modoEntrada(m) {
  if (m) { try { localStorage.setItem('rega.entrada', m); } catch {} } else { try { m = localStorage.getItem('rega.entrada'); } catch {} }
  m = ['activista', 'tecnico', 'escritorio'].includes(m) ? m : 'activista';
  S.modoEntrada = m;
  $('#l-campo').style.display = m === 'escritorio' ? 'none' : '';
  $('#l-escr').style.display = m === 'escritorio' ? '' : 'none';
  document.querySelectorAll('.l-seg button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
  $('#l-pinbox').style.display = m === 'activista' ? '' : 'none';
  $('#l-senhabox').style.display = m === 'tecnico' ? '' : 'none';
  $('#l-nota').textContent = m === 'tecnico' ? 'O utilizador e a senha são dados pelo gestor.' : 'O utilizador e o PIN são dados pelo gestor.';
  const h = new Date().getHours();
  $('#l-saud').textContent = h < 12 ? 'Bom dia.' : h < 18 ? 'Boa tarde.' : 'Boa noite.';
  msgEntrada('');
}
function msgEntrada(html) {
  const escr = S.modoEntrada === 'escritorio';
  $('#l-msg').innerHTML = escr ? '' : html; $('#le-msg').innerHTML = escr ? html : '';
}
function pinCaixas() {
  const v = $('#l-pin').value, foco = document.activeElement === $('#l-pin');
  document.querySelectorAll('.l-pin i').forEach((c, i) => { c.textContent = i < v.length ? '•' : ''; c.classList.toggle('cur', foco && i === Math.min(v.length, 5)); });
}
// Entrada sem rede (12/10/2026, Valdo): quem já entrou neste telefone pode voltar a entrar sem rede.
// O telefone guarda só uma impressão da senha/PIN (PBKDF2), nunca a senha. A ligação ao servidor faz-se quando houver rede.
const b64 = (u8) => btoa(String.fromCharCode(...u8)), deB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
async function impressao(segredo, sal) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: 150000 }, k, 256));
}
async function guardarAcessoOff(email, segredo) {
  try { const sal = crypto.getRandomValues(new Uint8Array(16)); LS.set('acessoOff', { email, sal: b64(sal), imp: b64(await impressao(segredo, sal)), perfil: S.perfil }); } catch {}
}
async function entrarSemRede(email, segredo) {
  const a = LS.get('acessoOff');
  if (!a || a.email !== email) return 'Sem rede. A primeira entrada neste telefone precisa de internet. Depois disso, pode entrar sem rede.';
  let ok = false; try { ok = b64(await impressao(segredo, deB64(a.sal))) === a.imp; } catch {}
  if (!ok && /^\d{5}$/.test(segredo)) { try { if (b64(await impressao('0' + segredo, deB64(a.sal))) === a.imp) { ok = true; segredo = '0' + segredo; } } catch {} }
  if (!ok) return S.modoEntrada === 'activista' ? 'Utilizador ou PIN errado.' : 'Utilizador ou senha errados.';
  S.perfil = a.perfil; LS.set('perfil', S.perfil); carregarDoTelefone(); S.perfil = a.perfil;
  S.credPend = { email, segredo };                        // só em memória: serve para ligar ao servidor quando houver rede
  mostrarApp(); aviso('Entrou sem rede. Os registos ficam no telefone e são enviados quando houver rede.', 'info');
  return null;
}
// liga ao servidor depois de uma entrada sem rede
async function autenticarPendente() {
  if (!S.credPend) return true;
  const { data, error } = await sb.auth.signInWithPassword({ email: S.credPend.email, password: S.credPend.segredo });
  if (error && (semRede(error) || /fetch|Failed/i.test(error.message))) return false;          // ainda sem rede (v237: também pedido cortado aos 30 s)
  if (error) { S.credPend = null; LS.del('acessoOff'); aviso('A senha ou o PIN mudou. Entre de novo com rede; os registos continuam guardados no telefone.', 'erro'); setTimeout(() => location.reload(), 4000); return false; }
  S.user = data.user; S.credPend = null;
  carregarTudo().then(() => { if ($('#e-hoje').classList.contains('on')) desenharHoje({ auto: true }); }).catch(() => {});
  return true;
}
// v237 (13/11/2026): desde a v233 um pedido lento é cortado aos 30 s (AbortError) e conta como falta de rede
const semRede = (e) => !navigator.onLine || e?.status === 0 || e?.name === 'AuthRetryableFetchError' || /Failed to fetch|NetworkError|Load failed|network|abort|timeout/i.test(e?.message || '');
async function entrar() {
  const m = S.modoEntrada || 'activista';
  const u = (m === 'escritorio' ? $('#le-user') : $('#l-user')).value.trim().toLowerCase();
  let pin = m === 'escritorio' ? $('#le-senha').value : m === 'tecnico' ? $('#l-senha').value : $('#l-pin').value;
  const email = u.includes('@') ? u : `${u}@${CFG.dominio}`;
  if (!u || !pin) { msgEntrada(`<div class="msg erro">${m === 'activista' ? 'Escreva o utilizador e o PIN.' : 'Escreva o utilizador e a senha.'}</div>`); return; }
  msgEntrada('<div class="msg info">A entrar…</div>');
  if (!navigator.onLine) { const e = await entrarSemRede(email, pin); if (e) msgEntrada(`<div class="msg erro">${esc(e)}</div>`); return; }
  let { data, error } = await sb.auth.signInWithPassword({ email, password: pin });
  // PIN com 5 algarismos (24/10/2026, Guidion): na folha de Excel o 0 do início desapareceu. Tenta também com o 0.
  if (error && !semRede(error) && m === 'activista' && /^\d{5}$/.test(pin)) { const r0 = await sb.auth.signInWithPassword({ email, password: '0' + pin }); if (!r0.error) { ({ data, error } = r0); pin = '0' + pin; } }
  if (error && semRede(error)) { const e = await entrarSemRede(email, pin); if (e) msgEntrada(`<div class="msg erro">${esc(e)}</div>`); return; }
  if (error) { msgEntrada(`<div class="msg erro">${/Invalid login/i.test(error.message) ? (m === 'activista' ? 'Utilizador ou PIN errado.' : 'Utilizador ou senha errados.') : esc(error.message)}</div>`); return; }
  S.user = data.user;
  try { await carregarTudo(); } catch (e) { msgEntrada(`<div class="msg erro">${esc(semRede(e) ? 'A rede caiu durante a entrada. Tente de novo.' : e.message)}</div>`); return; }
  if (S.perfil?.papel !== 'cliente') guardarAcessoOff(email, pin);
  const papel = S.perfil?.papel;                          // da próxima vez abre o ecrã desta função
  try { localStorage.setItem('rega.entrada', papel === 'activista' ? 'activista' : ['tecnico', 'supervisor', 'oficial_me'].includes(papel) ? 'tecnico' : 'escritorio'); } catch {}
  mostrarApp();
}
// v212 (07/11/2026, Valdo, G2): no topo ficam o nome inteiro, o 💡 e o ⚙. A língua, a senha/PIN e o Sair estão no ⚙.
function ecraDefinicoes() {
  const act = souActivista(), L = typeof LINGUAS !== 'undefined' ? LINGUAS : ['pt', 'en', 'sw'], atual = typeof LINGUA !== 'undefined' ? LINGUA : 'pt';
  const nomes = typeof NOMES_LINGUA !== 'undefined' ? NOMES_LINGUA : { pt: 'Português', en: 'English', sw: 'Kiswahili' };
  folha(`<h2>⚙️ <span>Definições</span></h2>
    <p class="pequeno sem-trad">${esc(S.perfil?.nome || '')}</p>
    <label>Língua</label><div class="chips sem-trad">${L.map((l) => `<button class="chip${l === atual ? ' on' : ''}" onclick="escolherLingua('${l}')">${nomes[l]}${l === atual ? ' ✓' : ''}</button>`).join('')}</div>
    ${window.DEMO ? '' : linhaAvisosPush()}
    ${window.DEMO ? '' : `<button class="btn sec" onclick="ecraTrocarSenha(false)">🔑 <span>${act ? 'Mudar o meu PIN' : 'Mudar a minha senha'}</span></button>`}
    <button class="btn sec" style="border-color:#b42318;color:#b42318" onclick="sair()">${window.DEMO ? 'Terminar a simulação' : 'Sair'}</button>
    ${window.DEMO ? '' : `<p class="pequeno">${act ? 'Não é preciso sair no fim do dia: pode só fechar a app.' : 'Para voltar a entrar vai precisar do utilizador e da senha.'}</p>`}
    <p class="pequeno" id="def-versao" style="text-align:center;margin-top:14px">ℹ️ <span>Versão da app</span>: <b class="sem-trad">v${esc(versaoApp() || '?')}</b></p>`);   // v216 (07/11/2026, Valdo)
}
async function sair() {
  if (window.DEMO) return ecraDemo();                     // modo apresentação: "Sair" termina a apresentação
  // v164 (Atoquei, 30/10: regas que não chegaram): uma rega com entrada marcada perdia-se sem aviso ao sair
  const emc = LS.get('emCurso'), eact = actCurso();
  if (eact) { alert(`Tem a cava-roda e o mulching em curso (${eact.produtor || eact.area_id}, início às ${fmtHora(eact.entrada_em)}). Marque primeiro o fim na ficha do campo.`); return abrirFicha(eact.area_id); }
  if (emc) { alert(`Tem uma rega em curso (${emc.produtor || emc.area_id}, entrada às ${fmtHora(emc.entrada_em)}). Se sair agora, esta rega perde-se. Marque primeiro a saída na ficha do campo.`); return abrirFicha(emc.area_id); }
  if (filaRegistos().length && !confirm('Há registos por enviar. Se sair agora, ficam no telefone e são enviados no próximo login deste utilizador. Sair?')) return;
  // v112 (26/10/2026): o Gito carregou em Sair e depois não sabia o PIN. Não é preciso sair no fim do dia.
  if (!filaRegistos().length && !confirm(souActivista() ? 'Para voltar a entrar vai precisar do utilizador e do PIN. Não é preciso sair no fim do dia: pode só fechar a app. Sair mesmo assim?' : 'Para voltar a entrar vai precisar do utilizador e da senha. Sair?')) return;
  try { const dias = LS.get('percDias', {}) || {}; for (const [k, v] of Object.entries(dias)) for (const x of v.lista || []) await FOTOS.apagar(chavePerc(k, x)); } catch {}
  try { await FOTOS.apagar('camposProj'); } catch {} LS.del('projEm');   // v268
  await desligarAvisosPush();   // v275: os avisos das mensagens deixam de vir para este telefone
  try { await sb.auth.signOut(); } catch {} ['perfil', 'emCurso', 'sugestao', 'meusRegs', 'jornada', 'hojeHtml', 'gestaoListar', 'mon', 'avisos', 'visiveis', 'meusTestes', 'chuvaTesteIds', 'chuvaFeita', 'rascChuva', 'rascMon', 'rascMedir', 'rascFotoRega', 'plantas', 'hojeEquipas', 'queimadas', 'rascQueim', 'filaAcomp', 'rascAcomp', 'filaMorb', 'rascMorb', 'recont', 'rascRec', 'oficiais', 'percurso', 'percursoFim', 'percDias', 'nPlantas', 'nMorb', 'testesEquipa', 'nTestes', 'sugFeitas', 'sugVistas', 'manut', 'modo', 'filaSugProx', 'coqueiros', 'filaCoq', 'rascCoq', 'coqLocal', 'medicoes', 'filaMed', 'rascVara', 'planos', 'sugGest', 'semMotivo', 'diasSemRega', 'meuDia', 'membros', 'apoios', 'apoioSug', 'outras', 'autoriz', 'fechSemPl', 'actTot', 'actFeitas', 'pltTot', 'pltHoje', 'pltEnviados', 'mensagens', 'msgVistas', 'msgSom', 'pushNao', 'mdFeito', 'meuDiaHist', 'filaExp', 'rascExp', 'filaEvid', 'rascEvid', 'expPontos'].forEach(LS.del); try { Object.keys(localStorage).filter((k) => k.startsWith('rega.painel.cache.')).forEach((k) => localStorage.removeItem(k)); } catch {}; location.reload();
}

// ---------- a minha senha / o meu PIN (18/10/2026, Valdo) ----------
// O gestor dá uma senha ou PIN provisório; ao entrar, a pessoa escolhe outro e o gestor deixa de o saber.
// No servidor fica só uma impressão cifrada (ninguém a consegue ler); no telefone também só uma impressão.
const PIN_FRACO = (v) => /^(\d)\1{5}$/.test(v) || ['123456', '654321', '012345', '123123'].includes(v);
function ecraTrocarSenha(obrig = false) {
  const pin = S.perfil?.papel === 'activista', o = pin ? 'PIN' : 'senha';
  const campo = (id, rot) => `<label>${rot}<input id="${id}" type="password" autocomplete="new-password" ${pin ? 'inputmode="numeric" maxlength="6"' : ''}></label>`;
  folha(`<h2>${pin ? (obrig ? 'Escolha o seu PIN' : 'Mudar o meu PIN') : (obrig ? 'Escolha a sua senha' : 'Mudar a minha senha')}</h2>
    ${obrig ? `<p>${pin ? 'O PIN que recebeu do gestor é provisório. Escolha agora um PIN só seu: o gestor deixa de o saber.' : 'A senha que recebeu do gestor é provisória. Escolha agora uma senha só sua: o gestor deixa de a saber.'}</p>` : `<p class="pequeno">${pin ? 'Só você vai saber o novo PIN. Se o esquecer, o gestor dá-lhe um provisório.' : 'Só você vai saber a nova senha. Se a esquecer, o gestor dá-lhe uma provisória.'}</p>`}
    <div class="msg info"><b>${pin ? 'Não use o PIN do banco, do telemóvel ou de outras contas.' : 'Não use a senha do banco, do e-mail ou de outras contas.'}</b></div>
    ${obrig ? '' : campo('ts-actual', pin ? 'PIN actual' : 'Senha actual')}
    ${campo('ts-nova', pin ? 'Novo PIN (6 números)' : 'Nova senha (8 ou mais caracteres)')}
    ${campo('ts-rep', pin ? 'Repetir o novo PIN' : 'Repetir a nova senha')}
    <button class="chip" id="ts-ver" type="button">Mostrar</button>
    <div id="ts-msg"></div>
    <button class="btn" id="ts-gravar">Gravar</button>${obrig ? '' : '<button class="btn sec" id="ts-cancelar">Cancelar</button>'}`);
  S.trocaAberta = true; S.trocaObrig = obrig; $('#folha-x').style.display = obrig ? 'none' : '';
  const sai = () => { S.trocaAberta = false; S.trocaObrig = false; $('#folha-x').style.display = ''; fecharFolha(); };
  if (!obrig) $('#ts-cancelar').onclick = sai;
  $('#ts-ver').onclick = () => { const t = $('#ts-nova').type === 'password' ? 'text' : 'password'; document.querySelectorAll('#folha-c input[type="password"], #folha-c input[data-v]').forEach((i) => { i.type = t; i.dataset.v = 1; }); $('#ts-ver').textContent = t === 'password' ? 'Mostrar' : 'Esconder'; };
  const erro = (t) => { $('#ts-msg').innerHTML = `<div class="msg erro">${esc(t)}</div>`; $('#ts-gravar').disabled = false; };
  $('#ts-gravar').onclick = async () => {
    const actual = obrig ? null : $('#ts-actual').value, nova = $('#ts-nova').value, rep = $('#ts-rep').value;
    if (pin ? !/^\d{6}$/.test(nova) : nova.length < 8) return erro(pin ? 'O PIN tem de ter 6 números.' : 'A senha tem de ter pelo menos 8 caracteres.');
    if (pin && PIN_FRACO(nova)) return erro('Esse PIN é fácil de adivinhar. Escolha outro.');
    if (nova !== rep) return erro(pin ? 'Os dois PIN não são iguais.' : 'As duas senhas não são iguais.');
    if (!obrig && !actual) return erro(pin ? 'Escreva o PIN actual.' : 'Escreva a senha actual.');
    if (!obrig && actual === nova) return erro(pin ? 'O novo PIN é igual ao actual.' : 'A nova senha é igual à actual.');
    if (!navigator.onLine) return erro(`Precisa de rede para mudar ${pin ? 'o PIN' : 'a senha'}.`);
    $('#ts-gravar').disabled = true; $('#ts-msg').innerHTML = '<div class="msg info">A gravar…</div>';
    try {
      const { data: u } = await sb.auth.getUser(); const email = u?.user?.email;
      if (!email) return erro('Sem sessão. Saia e entre de novo.');
      if (!obrig) {                                        // confirma o actual (e renova a sessão)
        const r = await sb.auth.signInWithPassword({ email, password: actual });
        if (r.error) return erro(semRede(r.error) ? 'Sem rede. Tente de novo.' : (pin ? 'O PIN actual está errado.' : 'A senha actual está errada.'));
      }
      const { error } = await sb.auth.updateUser({ password: nova });
      if (error) return erro(/different|same/i.test(error.message) ? (pin ? 'O novo PIN tem de ser diferente do anterior.' : 'A nova senha tem de ser diferente da anterior.') : semRede(error) ? 'Sem rede. Tente de novo.' : error.message);
      await sb.rpc('senha_trocada');
      S.perfil.trocar_senha = false; LS.set('perfil', S.perfil);
      if (S.perfil.papel !== 'cliente') await guardarAcessoOff(email, nova);   // a entrada sem rede passa a usar o novo
      sai(); aviso(pin ? 'PIN mudado. Só você o sabe.' : 'Senha mudada. Só você a sabe.', 'ok');
    } catch (e) { erro(semRede(e) ? 'Sem rede. Tente de novo.' : e.message); }
  };
}

// ---------- mapa ----------
let mapa, camada, rotulos, eu;
let expPts;                                   // v267: pontos cinzentos dos campos fora do plano dentro das áreas de expansão
const ZOOM_EXP_PTS = 15;                      // só aparecem com o mapa aproximado (26/11/2026, Valdo: "Manter só com zoom perto")
function zoomExpPts() { if (!mapa || !expPts) return; const ver = mapa.getZoom() >= ZOOM_EXP_PTS; if (ver && !mapa.hasLayer(expPts)) expPts.addTo(mapa); else if (!ver && mapa.hasLayer(expPts)) mapa.removeLayer(expPts); }
function iniciarMapa() {
  // rotate: o mapa pode rodar com a direcção (leaflet-rotate; sem o complemento fica como antes, norte em cima)
  mapa = L.map('mapa', { zoomControl: true, preferCanvas: true, rotate: true, rotateControl: false, touchRotate: false, compassBearing: false }).setView([-10.75, 40.45], 11);
  mapa.on('dragstart', () => { S.seguirCentro = false; S.euVisivel = false; });
  // v312 (01/12/2026, sugestão do Valdo: escolhida a área de Mbuize, o mapa voltava para onde ele estava): depois de o mapa ir para outro sítio
  // (área de expansão, campo, percurso…), o ponto azul fica fora e a leitura seguinte do GPS já não puxa o mapa de volta
  mapa.on('moveend', () => { if (S.pos && !S.seguir) S.euVisivel = mapa.getBounds().pad(-0.08).contains(S.pos); });
  // fundo do mapa: ruas (OpenStreetMap) ou satélite (Esri World Imagery) — v102, 23/10/2026, Valdo; a escolha fica no telefone
  const fundos = {
    mapa: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }),
    satelite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, maxNativeZoom: 18, crossOrigin: true, attribution: 'Imagens © Esri, Maxar, Earthstar Geographics' }),
  };
  let fundo = LS.get('fundo') === 'satelite' ? 'satelite' : 'mapa';
  fundos[fundo].addTo(mapa);
  const BotaoFundo = L.Control.extend({ options: { position: 'topleft' }, onAdd() {
    const b = L.DomUtil.create('button', 'b-fundo'); b.type = 'button'; b.id = 'b-fundo';
    const txt = () => { b.innerHTML = fundo === 'satelite' ? '🗺 <span>Mapa</span>' : '🛰 <span>Satélite</span>'; b.title = fundo === 'satelite' ? 'Ver o mapa de ruas' : 'Ver a imagem de satélite'; const s = $('#b-sat'); if (s) { s.innerHTML = b.innerHTML; s.classList.toggle('on', fundo === 'satelite'); } };
    txt(); L.DomEvent.disableClickPropagation(b);
    b.onclick = () => { mapa.removeLayer(fundos[fundo]); fundo = fundo === 'satelite' ? 'mapa' : 'satelite'; fundos[fundo].addTo(mapa); fundos[fundo].bringToBack(); LS.set('fundo', fundo); txt(); };
    return b; } });
  new BotaoFundo().addTo(mapa);
  camada = L.layerGroup().addTo(mapa);
  rotulos = L.layerGroup().addTo(mapa);
  expPts = L.layerGroup();
  mapa.on('zoomend moveend', desenharRotulos);
  mapa.on('zoomend', zoomExpPts);
  mapa.on('click', (e) => { if (S.regua) pontoRegua([e.latlng.lat, e.latlng.lng]); });
  if (navigator.geolocation) navigator.geolocation.watchPosition((p) => {
    S.pos = [p.coords.latitude, p.coords.longitude]; S.fix = { coords: p.coords, t: Date.now() };
    if ($('#gps-neg')) $('#gps-neg').style.display = 'none';
    pontoPercurso(p.coords);
    if (S.coq) coqLeitura(p.coords);
    if (!eu) eu = L.circleMarker(S.pos, { radius: 9, color: '#fff', weight: 3, fillColor: '#1565c0', fillOpacity: 1 }).addTo(mapa);
    else eu.setLatLng(S.pos);
    if (S.rasto) pontoRasto(p.coords);
    if (S.nav) actualizarNav(false);
    // o ponto saiu do ecrã (a andar ou de carro): o mapa acompanha (16/10/2026, Dalmar). Se a pessoa arrastou o mapa
    // para outro lado (o ponto já estava fora), não puxa de volta.
    if (!S.seguir && $('#e-mapa').classList.contains('on')) {
      const dentro = mapa.getBounds().pad(-0.08).contains(S.pos);
      if (!dentro && S.euVisivel) mapa.panTo(S.pos, { animate: true });
      else S.euVisivel = dentro;
    }
    if (S.seguir) {
      if (S.seguirCentro) mapa.panTo(S.pos, { animate: true });
      // sem bússola (ou parada há 3 s): roda com a direcção do GPS quando a pessoa anda
      const h = p.coords.heading;
      if (Date.now() - (S.bussolaEm || 0) > 3000 && h != null && !isNaN(h) && (p.coords.speed || 0) > 0.5) rodarPara(h);
    }
  }, (e) => { if (e && e.code === 1) { problemaApp('gps', 'GPS falhou (código 1)', { msg: e.message }); ajudaGps(); } }, { enableHighAccuracy: true, maximumAge: 10000 });
}
// ---------- mapa a rodar com a direcção, como no Google Maps (16/10/2026, Dalmar "M3" via Valdo) ----------
// Liga no botão 🧭: o mapa segue a pessoa e roda com a bússola do telefone (a direcção para onde aponta fica para cima).
// No iPhone a bússola precisa de autorização (pedida no toque). Sem bússola usa a direcção do GPS quando a pessoa anda.
const EV_ORI = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
const podeRodar = () => !!(mapa && typeof mapa.setBearing === 'function');
function rodarPara(h) {
  if (!podeRodar() || h == null || isNaN(h)) return;
  const b = (360 - h) % 360, d = Math.abs(((b - (S.rumoMapa ?? 0)) + 540) % 360 - 180);
  if (d < 2) return;                                   // evita tremer com variações pequenas
  S.rumoMapa = b; mapa.setBearing(b);
}
function aoOrientar(e) {
  let h = null;
  if (e.webkitCompassHeading != null && !isNaN(e.webkitCompassHeading)) h = e.webkitCompassHeading;   // iPhone: graus a partir do norte, sentido horário
  else if (e.absolute && e.alpha != null) h = 360 - e.alpha;                                          // Android: alpha é anti-horário
  if (h == null) return;
  const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  const t = Date.now(); if (t - (S.oriEm || 0) < 100) return; S.oriEm = t;
  S.bussolaEm = t; rodarPara((h + ang + 360) % 360);
}
async function alternarRodar() {
  if (!podeRodar()) { aviso('Este telefone não deixa rodar o mapa.', 'erro'); return; }
  if (S.seguir) {
    S.seguir = false; window.removeEventListener(EV_ORI, aoOrientar); S.rumoMapa = 0; mapa.setBearing(0); botaoRodar(); return;
  }
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    try { if ((await DeviceOrientationEvent.requestPermission()) !== 'granted') aviso('Sem autorização para a bússola: o mapa roda com a direcção do GPS quando andar.', 'info'); }
    catch { aviso('Sem autorização para a bússola: o mapa roda com a direcção do GPS quando andar.', 'info'); }
  }
  S.seguir = true; S.seguirCentro = true; window.addEventListener(EV_ORI, aoOrientar);
  if (S.pos) mapa.setView(S.pos, Math.max(mapa.getZoom(), 16)); else lerGPS().then(() => mapa.setView(S.pos, 16)).catch((e) => aviso(e.message, 'erro'));
  botaoRodar();
}
// v215 (07/11/2026, Valdo, proposta de visual M1–M3): à direita do mapa só «◎ Eu», «As minhas» e «Ferramentas»; Rodar, Medir,
// Percursos, Trilho, Satélite e Coqueiros ficam no menu (os botões são os mesmos, com os mesmos id). O menu fecha ao escolher
// ou ao tocar fora; «Ferramentas» tem um ponto amarelo quando alguma ferramenta está ligada.
function ligarFerramentas() {
  const b = $('#b-ferr'), m = $('#ferr-menu'); if (!b || !m) return;
  const fechar = () => { m.hidden = true; b.setAttribute('aria-expanded', 'false'); };
  b.onclick = (e) => { e.stopPropagation(); m.hidden = !m.hidden; b.setAttribute('aria-expanded', String(!m.hidden)); };
  m.addEventListener('click', () => setTimeout(fechar, 0));
  document.addEventListener('click', (e) => { if (!m.hidden && !m.contains(e.target) && !b.contains(e.target)) fechar(); }, true);
  $('#b-sat').onclick = () => $('#b-fundo')?.click();
  const marca = () => b.classList.toggle('on', [...m.querySelectorAll('button')].some((x) => x.id !== 'b-sat' && x.classList.contains('on')));
  new MutationObserver(marca).observe(m, { subtree: true, attributes: true, attributeFilter: ['class'] }); marca();
}
function botaoRodar() { const b = $('#b-rodar'); if (!b) return; b.textContent = S.seguir ? '🧭 Norte' : '🧭 Rodar'; b.classList.toggle('on', !!S.seguir); }
// Etiquetas dos campos (nome do produtor, código e plantas vivas). Desde 14/11/2026 (Valdo) não aparecem sempre: por defeito o mapa
// mostra só os limites e os pontos. 1.º toque num campo mostra a etiqueta desse campo; 2.º toque no mesmo campo (com a etiqueta
// aberta) abre a ficha. Podem ficar várias abertas; tocar na etiqueta fecha-a; «Esconder etiquetas» fecha todas. Antes (16/10, Dalmar;
// 18/10, Valdo) todas as etiquetas à vista apareciam com zoom ≥ 15.
S.etiq = new Set();
// v336: área do campo em hectares (medida, senão a do limite)
const haCampo = (a) => { const m = +a.area_m2 || (temPoligono(a) ? areaPontos(a.poligono) : 0); return m > 0 ? `${(m / 10000).toLocaleString(LOC, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ha` : ''; };
const centroCampo = (a) => {
  if (a.latitude != null) return [a.latitude, a.longitude];
  const p = temPoligono(a) ? a.poligono : Array.isArray(a.poligono_proposto) && a.poligono_proposto.length >= 3 ? a.poligono_proposto : null;
  return p ? [p.reduce((t, q) => t + q[1], 0) / p.length, p.reduce((t, q) => t + q[0], 0) / p.length] : null;
};
function desenharRotulos() {
  if (!rotulos) return;
  // o Leaflet apaga as etiquetas com 200 ms de atraso (desvanecer); entretanto a antiga, invisível, ainda apanhava toques: sai já
  rotulos.eachLayer((t) => { const e = t.getElement && t.getElement(); if (e) e.remove(); }); rotulos.clearLayers();
  const man = modoManut(), fa = $('#f-act')?.value;
  const L2 = (man ? camposManut() : visiveis()).filter((a) => S.etiq.has(a.id) && centroCampo(a) && (man || !(fa && (fa === '__sem' ? a.activista_id : a.activista_id !== fa))) && (man || !S.soMorb || infoMorb(a.id)) && (man || !S.planoIds || S.planoIds.has(a.id)));
  for (const a of L2) {
    const nome = String(a.produtor || '').trim() || '—';   // nome completo e código do campo (18/10/2026, Valdo)
    const p27 = !man && campoPlantio(a);   // v336: campo de plantio 2027 com etiqueta própria
    const pl = man ? `CR ${pctMan(a.cavaroda, a.plantas)}% · M ${pctMan(a.mulching, a.plantas)}%` : p27 ? '🌳 Plantio 2027' : a.vivas > 0 ? `${num(a.vivas)} vivas` : `${num(a.instaladas || 0)} mudas`;
    const ha = haCampo(a);   // v336: área do campo em hectares
    const t = L.tooltip({ permanent: true, direction: 'top', offset: [0, -6], className: 'rot-campo' + (p27 ? ' rot-27' : ''), interactive: true })
      .setLatLng(centroCampo(a)).setContent(`${esc(nome)}<br><span class="rot-id">${esc(a.id)}</span> · <span>${pl}</span>${ha ? ` · <span class="sem-trad">${ha}</span>` : ''}`).addTo(rotulos);
    const el = t.getElement();
    if (el) { el.dataset.id = a.id; el.title = 'Tocar para fechar a etiqueta'; L.DomEvent.on(el, 'click', (e) => { L.DomEvent.stop(e); S.etiq.delete(a.id); desenharRotulos(); }); }
  }
  botaoEtiquetas();
}
function botaoEtiquetas() {
  const b = $('#b-etiq'); if (!b) return;
  const n = rotulos ? rotulos.getLayers().length : 0;
  b.style.display = n ? '' : 'none'; b.innerHTML = `🏷 <span>Esconder etiquetas</span> (${n})`;
}
function esconderEtiquetas() { S.etiq.clear(); desenharRotulos(); }
// 1.º toque: mostra a etiqueta; 2.º toque no mesmo campo (etiqueta aberta): abre a ficha
function tocarCampo(a, abrir) {
  if (S.etiq.has(a.id)) return abrir(a.id);
  S.etiq.add(a.id); desenharRotulos();
}
// ---------- percurso do dia (19/10/2026, pedido do Dalmar; decisões do Valdo) ----------
// Grava por onde anda o telefone do activista só no trabalho: desde que regista as pessoas
// de hoje ou a 1.ª entrada até tocar em "Terminar o dia" ou às 18:00. Sem gasto extra de bateria (Valdo): usa as leituras
// do GPS que a app já faz para o ponto azul do mapa; não liga outro GPS nem mantém o ecrã ligado. O activista não vê
// a linha do percurso no Hoje (Valdo, 19/10/2026: "não precisam saber"); pára às 18:00. Por isso só grava com a
// app aberta e o ecrã ligado; o resto aparece como "sem registo". Técnico, supervisor e gestor gravam em teste quando
// fazem regas de teste. Vêem: técnico e supervisor (dos seus activistas), gestor, director e cliente/administração.
const PERC = { precisao: 50, passo: 20, intervalo: 300, max: 300, fimHora: 18, buraco: 600 };
const horaMaputo = () => +new Date().toLocaleString('en-GB', { timeZone: 'Africa/Maputo', hour: '2-digit', hour12: false });
const diaLocal = (t) => (t ? new Date(t).toLocaleDateString('sv-SE') : null);
function trabalhoHoje() {
  const h = hojeISO(), ec = LS.get('emCurso');
  if (ec && diaLocal(ec.entrada_em) === h) return true;
  if (filaRegistos().some((r) => r.data === h) || (LS.get('meusRegs', []) || []).some((r) => r.data === h)) return true;
  return souActivista() && !!jornadaHoje();
}
function percursoActivo() {
  if (!PODE_REGAR.includes(S.perfil?.papel)) return false;
  if (LS.get('percursoFim') === hojeISO() || horaMaputo() >= PERC.fimHora) return false;
  return trabalhoHoje();
}
const pontosPercursoHoje = () => (LS.get('percurso', []) || []).filter((b) => b.data === hojeISO()).reduce((t, b) => t + b.pontos.length, 0);
const percursoPorEnviar = () => (LS.get('percurso', []) || []).some((b) => (b.env || 0) < b.pontos.length);
function pontoPercurso(c) {
  if (!c || c.accuracy > PERC.precisao || !percursoActivo()) return;
  const h = hojeISO(), t = Math.round(Date.now() / 1000), pt = [+c.longitude.toFixed(6), +c.latitude.toFixed(6), t, Math.round(c.accuracy)];
  const B = LS.get('percurso', []) || [];
  let b = B.filter((x) => x.data === h).pop();
  const u = b && b.pontos[b.pontos.length - 1];
  if (u && metros([u[1], u[0]], [pt[1], pt[0]]) < PERC.passo && t - u[2] < PERC.intervalo) return;   // parado: 1 ponto a cada 5 min
  if (!b || b.pontos.length >= PERC.max) { b = { id: crypto.randomUUID(), data: h, teste: !souActivista(), pontos: [], env: 0 }; B.push(b); }
  b.pontos.push(pt); LS.set('percurso', B);
  const el = $('#perc-n'); if (el) el.textContent = num(pontosPercursoHoje());
}
async function enviarPercurso() {
  for (const b of LS.get('percurso', []) || []) {
    if ((b.env || 0) >= b.pontos.length) continue;
    const n = b.pontos.length;
    const r = await sb.rpc('gravar_percurso', { p_id: b.id, p_data: b.data, p_pontos: b.pontos, p_teste: !!b.teste });
    if (r.error && erroPassageiro(r.error)) return r.error.message;                       // sem rede: fica no telefone
    const B = LS.get('percurso', []) || [], x = B.find((y) => y.id === b.id); if (x) x.env = n;
    // blocos cheios ou de outros dias, já enviados, saem do telefone
    LS.set('percurso', B.filter((y) => !((y.env || 0) >= y.pontos.length && (y.pontos.length >= PERC.max || y.data !== hojeISO()))));
  }
  return null;
}
function linhaPercurso() {
  const n = pontosPercursoHoje(), h = hojeISO();
  let est, bot = '';
  if (LS.get('percursoFim') === h) { est = 'Terminado'; bot = `<button class="chip" onclick="terminarDia(false)">Continuar a gravar</button>`; }
  else if (horaMaputo() >= PERC.fimHora) est = 'Parou às 18:00';
  else if (percursoActivo()) { est = '📍 A gravar'; bot = `<button class="chip" onclick="terminarDia(true)">Terminar o dia</button>`; }
  else est = souActivista() ? 'Começa ao registar as pessoas de hoje ou a 1.ª entrada' : 'Começa na 1.ª rega de teste';
  return `<div class="lin"><span>Percurso do dia${souActivista() ? '' : ' · teste'}</span><b><span>${est}</span> · <span id="perc-n">${num(n)}</span> <span>pontos</span> ${bot}</b></div>
    ${percursoActivo() ? '<p class="pequeno" style="margin:0 0 6px">Só grava com a app aberta e o ecrã ligado.</p>' : ''}`;
}
function terminarDia(sim) {
  if (sim && !confirm('Terminar o dia? A app deixa de gravar o percurso de hoje.')) return;
  if (sim) LS.set('percursoFim', hojeISO()); else LS.del('percursoFim');
  sincronizar(true); desenharHoje();
}
// ver o percurso no mapa
let percCamada = null;
// o percurso fica por cima dos campos (v114): painel próprio do mapa entre os campos (400) e os marcadores (600)
const PP = { pane: 'perc' };
function camadaPerc() { if (!mapa.getPane('perc')) mapa.createPane('perc').style.zIndex = 450; if (!percCamada) percCamada = L.layerGroup().addTo(mapa); }
// cor pela hora (v114, 26/10/2026, Valdo: "ver a ordem do caminho, de onde começou até onde terminou, com gradiente de cor e
// numeração"): verde no início, amarelo a meio, vermelho no fim
const corGrad = (f) => `hsl(${Math.round(120 - 120 * Math.max(0, Math.min(1, f)))},80%,38%)`;
const podeVerPercursos = () => ['tecnico', 'supervisor', 'gestor', 'director', 'cliente'].includes(S.perfil?.papel);
// Ver sem rede (19/10/2026, Valdo: "precisa de rede apenas para actualizar"): a lista de cada dia fica em rega.percDias e
// cada percurso no IndexedDB (perc-<dia>-<pessoa>). Ao abrir a lista com rede, descarrega todos os percursos desse dia;
// a sincronização actualiza os de hoje a cada 15 min. Guarda os últimos 14 dias.
const chavePerc = (d, x) => `perc-${d}-${x.activista_id || x.user_id}`;
async function actualizarPercursos(d) {
  const r = await sb.rpc('percursos_dia', { p_data: d });
  if (r.error) throw r.error;
  const l = r.data || [], dias = LS.get('percDias', {}) || {};
  dias[d] = { em: new Date().toISOString(), lista: l };
  for (const k of Object.keys(dias).sort().slice(0, -14)) {        // só os últimos 14 dias
    for (const x of dias[k].lista || []) { try { await FOTOS.apagar(chavePerc(k, x)); } catch {} }
    delete dias[k];
  }
  LS.set('percDias', dias);
  for (const x of l) {
    const q = await sb.rpc('percurso_dia', { p_data: d, p_activista: x.activista_id, p_user: x.user_id });
    if (!q.error) { try { await FOTOS.guardar(chavePerc(d, x), { em: new Date().toISOString(), dados: q.data || {} }); } catch {} }
  }
  return l;
}
function listaPercursos(d, l, nota) {
  S.percLista = l; S.percDia = d;
  $('#pc-lista').innerHTML = (nota || '') + (l.length > 1 ? `<button class="btn sec" onclick="verTodasEquipas('${d}')">🗺 Ver todas as equipas no mapa</button>` : '') + (l.length ? l.map((x, i) => `<div class="item" onclick="verPercurso(${i}, '${d}')"><div><div class="nome">${esc(x.nome)}${x.teste ? ' <span class="pequeno">(teste)</span>' : ''}</div>
      <div class="sub">${fmtHora(x.primeiro)}–${fmtHora(x.ultimo)} · <span>${num(x.n)}</span> <span>pontos</span></div></div></div>`).join('')
    : '<p>Sem percursos neste dia.</p>');
}
async function ecraPercursos(data) {
  const d = typeof data === 'string' ? data : hojeISO();
  folha(`<h2>👣 Percursos do dia</h2>
    <label>Dia<input id="pc-dia" type="date" value="${d}" max="${hojeISO()}"></label>
    <div id="pc-lista"><p class="pequeno">A carregar…</p></div>
    <p class="pequeno">O percurso é o do telefone do activista, gravado só no trabalho e só com a app aberta. As partes a cinzento tracejado não têm registo (app fechada ou ecrã desligado).</p>`);
  $('#pc-dia').onchange = () => ecraPercursos($('#pc-dia').value);
  const g = (LS.get('percDias', {}) || {})[d];
  const notaG = g ? `<div class="msg info">Guardado no telefone às ${fmtHora(g.em)} de ${fmtData(diaLocal(g.em))}.</div>` : '';
  if (g) listaPercursos(d, g.lista || [], navigator.onLine ? '<p class="pequeno">A actualizar…</p>' : notaG);
  if (!navigator.onLine) { if (!g) $('#pc-lista').innerHTML = '<div class="msg info">Sem rede e sem percursos deste dia no telefone. Abra-os uma vez com rede.</div>'; return; }
  try { const l = await actualizarPercursos(d); if (S.percDia === d || !g) listaPercursos(d, l); }
  catch (e) { if (g) listaPercursos(d, g.lista || [], notaG); else $('#pc-lista').innerHTML = `<div class="msg erro">${esc(e.message || 'Sem rede.')}</div>`; }
}
async function verPercurso(i, d) {
  const x = (S.percLista || [])[i]; if (!x) return;
  let dados = null, nota = '';
  if (navigator.onLine) {
    const r = await sb.rpc('percurso_dia', { p_data: d, p_activista: x.activista_id, p_user: x.user_id });
    if (!r.error) { dados = r.data || {}; try { await FOTOS.guardar(chavePerc(d, x), { em: new Date().toISOString(), dados }); } catch {} }
  }
  if (!dados) {
    let g = null; try { g = await FOTOS.ler(chavePerc(d, x)); } catch {}
    if (!g) return aviso('Este percurso ainda não está no telefone. Abra-o uma vez com rede.', 'erro');
    dados = g.dados || {}; nota = g.em;
  }
  fecharFolha(); mudar('mapa'); if (S.regua) fecharRegua();
  desenharPercurso(x, d, dados, nota);
}
// Ver o percurso (v81, 19/10/2026, Valdo: "está confuso, não consigo ver qual foi o percurso"): enquanto se vê um percurso,
// o mapa esconde os outros campos e as etiquetas; mostra só o caminho (com pontos e horas), o início, o fim e os campos
// onde a equipa regou, numerados pela ordem; o painel de baixo dá a sequência do dia (tocar numa linha centra o mapa).
const fmtH = (t) => fmtHora(new Date(t * 1000).toISOString());
const durTxt = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`);
function modoPercurso(on) {
  const mudou = !!S.modoPerc !== !!on; S.modoPerc = on;
  // os campos ficam visíveis, esbatidos (v114, Valdo: "os campos devem estar visíveis no mapa do percurso também"); só as etiquetas saem
  if (rotulos) { if (on && mapa.hasLayer(rotulos)) mapa.removeLayer(rotulos); if (!on && !mapa.hasLayer(rotulos)) rotulos.addTo(mapa); }
  if (camada && !mapa.hasLayer(camada)) camada.addTo(mapa);
  if (mudou && on) desenharMapa();
  if (eu) eu.setStyle({ opacity: on ? .5 : 1, fillOpacity: on ? .5 : 1 });
  $('.legenda').style.display = on ? 'none' : ''; $('#b-perc').classList.toggle('on', on);
  mostrarSugFixa();
}
function enquadrarPercurso(lim) {
  if (!lim.length) return;
  const painel = $('#percurso').offsetHeight || 200;
  mapa.fitBounds(lim, { paddingTopLeft: [30, 30], paddingBottomRight: [30, painel + 30], maxZoom: 18 });
}
function campoRega(a, k, cor) {   // campo onde a equipa regou: limite + número
  if (temPoligono(a)) L.polygon(a.poligono.map(([x, y]) => [y, x]), { ...PP, color: cor, weight: 2, fillColor: cor, fillOpacity: .12, interactive: false }).addTo(percCamada);
  L.marker([a.latitude, a.longitude], { icon: L.divIcon({ className: 'ic-rega-n', html: `<b style="display:block;width:26px;height:26px;line-height:22px;border-radius:13px;background:${cor};color:#fff;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4);text-align:center;font-size:13px">${k}</b>`, iconSize: [26, 26], iconAnchor: [13, 13] }) })
    .on('click', () => abrirFicha(a.id)).addTo(percCamada);
}
function desenharPercurso(x, d, dados, guardadoEm) {
  camadaPerc();
  percCamada.clearLayers(); modoPercurso(true);
  const P = pontosPerc(dados), regas = dados.regas || [], COR = '#6a1b9a';
  regas.forEach((g, k) => { const a = S.areas.find((y) => y.id === g.area_id); if (a && a.latitude != null) campoRega(a, k + 1, '#1565c0'); });
  const t0 = P.length ? P[0].t : 0, dur = P.length > 1 ? P[P.length - 1].t - t0 : 0, fr = (p) => (dur ? (p.t - t0) / dur : 0);
  const { dist, semReg } = tracarPercurso(P, COR, '#555', fr, regas);
  P.forEach((p, k) => { if (k && k < P.length - 1) L.circleMarker(p.ll, { ...PP, radius: 4, color: corGrad(fr(p)), weight: 2, fillColor: '#fff', fillOpacity: 1 }).bindTooltip(fmtH(p.t), { direction: 'top' }).addTo(percCamada); });
  // v160 (31/10/2026, Valdo): sem os quadrados 1–9 (confundiam-se com os números das regas); a ordem vê-se pela cor e pelas horas
  const marca = (ll, txt, cor) => L.circleMarker(ll, { ...PP, radius: 9, color: '#fff', weight: 3, fillColor: cor, fillOpacity: 1 }).bindTooltip(txt, { permanent: true, direction: 'top', offset: [0, -9], className: 'rot-regua' }).addTo(percCamada);
  if (P.length) { marca(P[0].ll, `Início ${fmtH(P[0].t)}`, '#2e7d32'); if (P.length > 1) marca(P[P.length - 1].ll, `Fim ${fmtH(P[P.length - 1].t)}`, '#c62828'); }
  // sequência do dia pela hora: início, cada rega, fim
  const linhas = [];
  if (P.length) linhas.push([P[0].t, `<div class="pc-l"><i style="background:#2e7d32"></i><b>${fmtH(P[0].t)}</b> <span>Início do percurso</span></div>`]);
  regas.forEach((g, k) => { const a = S.areas.find((y) => y.id === g.area_id) || {};
    linhas.push([Date.parse(g.entrada_em) / 1000, `<div class="pc-l" style="cursor:pointer" onclick="${a.latitude != null ? `mapa.setView([${a.latitude},${a.longitude}],18)` : ''}"><i style="background:#1565c0;color:#fff">${k + 1}</i><b>${fmtHora(g.entrada_em)}–${fmtHora(g.saida_em)}</b> ${esc(a.produtor || g.area_id)} <span class="pequeno">${esc(g.area_id)} · ${num(g.plantas)} plantas</span></div>`]); });
  if (P.length > 1) linhas.push([P[P.length - 1].t + 0.5, `<div class="pc-l"><i style="background:#c62828"></i><b>${fmtH(P[P.length - 1].t)}</b> <span>Fim do percurso</span></div>`]);
  linhas.sort((u, v) => u[0] - v[0]);
  $('#pc-total').innerHTML = `<b>${esc(x.nome)}</b>${x.teste ? ' <b>(teste)</b>' : ''} · <b>${fmtData(d)}</b>`;
  $('#pc-info').innerHTML = (P.length
    ? `<div><span>${fmtDist(dist)}</span> <span>percorridos</span> · <span>${regas.length}</span> <span>${regas.length === 1 ? 'rega' : 'regas'}</span>${semReg ? ` · <span>sem registo:</span> <span>${durTxt(semReg)}</span>` : ''}</div>`
      + (dist < 50 && P.length ? '<div class="msg info" style="margin:6px 0">O telefone quase não se deslocou: o percurso é muito curto.</div>' : '')
    : '<div><span>Sem pontos neste dia.</span></div>') + linhas.map((l) => l[1]).join('')
    + (guardadoEm ? `<div class="pequeno"><span>Sem rede: guardado no telefone às</span> <span>${fmtHora(guardadoEm)}</span></div>` : '');
  $('#pc-info').style.cssText = 'max-height:32vh;overflow:auto';
  $('#pc-leg').innerHTML = `<span>Caminho: verde no início, amarelo a meio, vermelho no fim (toque num ponto = hora) · números azuis: campos regados, pela ordem · tracejado: sem registo (app fechada), passando pelos campos regados nesse tempo.</span><div style="height:6px;border-radius:3px;margin:4px 0;background:linear-gradient(90deg,${corGrad(0)},${corGrad(.5)},${corGrad(1)})"></div>`;
  verCartaoPerc(true);
  enquadrarPercurso([...P.map((p) => p.ll), ...regas.map((g) => { const a = S.areas.find((y) => y.id === g.area_id); return a && a.latitude != null ? [a.latitude, a.longitude] : null; }).filter(Boolean)]);
}
const pontosPerc = (dados) => (dados.pontos || []).map((p) => ({ ll: [p[1], p[0]], t: p[2] }));
// desenha um percurso: partes seguidas a cheio; buracos de mais de 10 min a tracejado (sem registo). v160 (31/10/2026, Valdo):
// o tracejado passa pelos campos onde a equipa regou nesse tempo (antes ia em linha recta e um campo a 2,6 km ficava fora do caminho)
function tracarPercurso(P, cor, corBuraco, fr = null, regas = []) {
  const partes = []; let cur = [], dist = 0, semReg = 0;
  const campoEm = (t1, t2) => regas.filter((g) => { const t = Date.parse(g.entrada_em) / 1000; return t > t1 && t < t2; })
    .map((g) => S.areas.find((y) => y.id === g.area_id)).filter((a) => a && a.latitude != null).map((a) => [a.latitude, a.longitude]);
  const tracejado = (lls) => { if (lls.length < 2) return;
    L.polyline(lls, { ...PP, color: '#fff', weight: 6, opacity: .85, interactive: false }).addTo(percCamada);
    L.polyline(lls, { ...PP, color: corBuraco, weight: 3, dashArray: '6 7', opacity: 1, interactive: false }).addTo(percCamada); };
  if (P.length) { tracejado([...campoEm(0, P[0].t), P[0].ll]); tracejado([P[P.length - 1].ll, ...campoEm(P[P.length - 1].t, 4e9)]); }
  P.forEach((p, k) => {
    if (k && p.t - P[k - 1].t > PERC.buraco) { if (cur.length) partes.push(cur); semReg += p.t - P[k - 1].t;
      tracejado([P[k - 1].ll, ...campoEm(P[k - 1].t, p.t), p.ll]); cur = []; }
    else if (k) dist += metros(P[k - 1].ll, p.ll);
    cur.push(p);
  });
  if (cur.length) partes.push(cur);
  for (const pt of partes) if (pt.length > 1) {
    L.polyline(pt.map((p) => p.ll), { ...PP, color: '#fff', weight: 9, opacity: .9, interactive: false }).addTo(percCamada);
    if (fr) for (let k = 1; k < pt.length; k++) L.polyline([pt[k - 1].ll, pt[k].ll], { ...PP, color: corGrad(fr(pt[k])), weight: 5, opacity: 1, interactive: false }).addTo(percCamada);
    else L.polyline(pt.map((p) => p.ll), { ...PP, color: cor, weight: 5, opacity: 1, interactive: false }).addTo(percCamada);
  }
  return { dist, semReg };
}
// todas as equipas do dia no mesmo mapa, uma cor por equipa (19/10/2026, Valdo); funciona sem rede com o que está no telefone
const CORES_EQ = ['#6a1b9a', '#1565c0', '#2e7d32', '#c62828', '#ef6c00', '#00838f', '#ad1457', '#4e342e', '#283593', '#827717', '#d81b60', '#37474f'];
async function verTodasEquipas(d) {
  const l = S.percLista || []; if (!l.length) return;
  const res = [];
  for (const x of l) {
    let dados = null;
    try { const g = await FOTOS.ler(chavePerc(d, x)); if (g) dados = g.dados; } catch {}
    if (!dados && navigator.onLine) { const r = await sb.rpc('percurso_dia', { p_data: d, p_activista: x.activista_id, p_user: x.user_id });
      if (!r.error) { dados = r.data || {}; try { await FOTOS.guardar(chavePerc(d, x), { em: new Date().toISOString(), dados }); } catch {} } }
    res.push({ x, dados });
  }
  fecharFolha(); mudar('mapa'); if (S.regua) fecharRegua();
  camadaPerc();
  percCamada.clearLayers(); modoPercurso(true);
  const lim = [], linhas = [];
  res.forEach(({ x, dados }, i) => {
    const cor = CORES_EQ[i % CORES_EQ.length];
    if (!dados) { linhas.push(`<div class="pequeno"><i style="display:inline-block;width:12px;height:12px;border-radius:6px;background:${cor}"></i> <b>${esc(x.nome)}</b> · <span>não está no telefone</span></div>`); return; }
    const P = pontosPerc(dados), regas = dados.regas || [];
    regas.forEach((g, k) => { const a = S.areas.find((y) => y.id === g.area_id); if (a && a.latitude != null) { campoRega(a, k + 1, cor); lim.push([a.latitude, a.longitude]); } });
    const { dist } = tracarPercurso(P, cor, cor, null, regas);
    if (P.length) { const u = P[P.length - 1];
      L.circleMarker(u.ll, { ...PP, radius: 7, color: '#fff', weight: 2, fillColor: cor, fillOpacity: 1 })
        .bindTooltip(esc(x.nome.split(' ').slice(0, 2).join(' ')), { permanent: true, direction: 'top', offset: [0, -7], className: 'rot-regua' }).addTo(percCamada);
      lim.push(...P.map((p) => p.ll)); }
    linhas.push(`<div class="pequeno" style="padding:5px 0;cursor:pointer;border-bottom:1px solid #eee" onclick="verPercurso(${i}, '${d}')"><i style="display:inline-block;width:12px;height:12px;border-radius:6px;background:${cor}"></i> <b>${esc(x.nome)}</b>${x.teste ? ' <span>(teste)</span>' : ''} · <span>${fmtDist(dist)}</span> · <span>${regas.length}</span> <span>${regas.length === 1 ? 'rega' : 'regas'}</span></div>`);
  });
  $('#pc-total').innerHTML = `<b>Todas as equipas</b> · <b>${fmtData(d)}</b>`;
  $('#pc-info').innerHTML = linhas.join('');
  $('#pc-info').style.cssText = 'max-height:30vh;overflow:auto';
  $('#pc-leg').innerHTML = '<span>Cada cor é uma equipa · números: campos regados, pela ordem · tracejado: sem registo · toque numa equipa para ver só essa.</span>';
  verCartaoPerc(true);
  enquadrarPercurso(lim);
}
function fecharPercurso() {
  if (percCamada) percCamada.clearLayers();
  $('#percurso').style.display = 'none'; $('#pc-mostrar').style.display = 'none'; modoPercurso(false); desenharMapa();
}
// v160 (31/10/2026, Valdo): o cartão do percurso tapa o mapa ao aproximar: esconde-se e volta com um botão
function verCartaoPerc(on) {
  $('#percurso').style.display = on ? '' : 'none'; $('#pc-mostrar').style.display = on ? 'none' : '';
}
// medir a distância entre campos, como no Google Maps (18/10/2026, Valdo): linha recta, funciona sem rede
let regua;
const fmtDist = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString(LOC, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km`);
function alternarRegua() {
  if (S.regua) return fecharRegua();
  if (S.coq) fecharCoq();
  S.regua = []; if (!regua) regua = L.layerGroup().addTo(mapa);
  $('#b-regua').classList.add('on'); $('#regua').style.display = ''; $('.legenda').style.display = 'none';
  desenharRegua();
  mostrarSugFixa();
}
function fecharRegua() {
  S.regua = null; if (regua) regua.clearLayers();
  $('#b-regua').classList.remove('on'); $('#regua').style.display = 'none'; $('.legenda').style.display = '';
  mostrarSugFixa();
}
function pontoRegua(ll, nome = '') { if (!S.regua) return false; S.regua.push({ ll, nome }); desenharRegua(); return true; }
function clicarCampo(e, a) {
  if (S.regua) { L.DomEvent.stopPropagation(e); pontoRegua(a.latitude != null ? [a.latitude, a.longitude] : [e.latlng.lat, e.latlng.lng], a.id); return; }
  L.DomEvent.stopPropagation(e); tocarCampo(a, abrirFicha);
}
function desenharRegua() {
  if (!regua || !S.regua) return;
  regua.clearLayers(); const P = S.regua; let tot = 0;
  if (P.length > 1) L.polyline(P.map((p) => p.ll), { color: '#111', weight: 3, dashArray: '6 6', interactive: false }).addTo(regua);
  P.forEach((p, i) => {
    if (i) tot += metros(P[i - 1].ll, p.ll);
    L.circleMarker(p.ll, { radius: 6, color: '#111', weight: 2, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(regua);
    if (i) L.tooltip({ permanent: true, direction: 'right', offset: [8, 0], className: 'rot-regua', interactive: false }).setLatLng(p.ll).setContent(fmtDist(tot)).addTo(regua);
  });
  $('#rg-total').innerHTML = P.length < 2 ? `<b>${P.length ? 'Marque o segundo ponto' : 'Marque o primeiro ponto'}</b>`
    : `<b>Distância total</b> <b style="font-size:20px">${fmtDist(tot)}</b>`;
  $('#rg-pontos').textContent = P.some((p) => p.nome) ? P.map((p) => p.nome || '•').join(' → ') : '';
  $('#rg-desf').disabled = !P.length; $('#rg-limpar').disabled = !P.length;
}
function desenharMapa(enquadrar = false) {
  if (!camada) return;
  camada.clearLayers();
  if (modoManut()) { mostrarSugFixa(); return desenharMapaManut(enquadrar); }   // manutenção: só os campos de Quiwia e Farol, cores próprias (v96)
  const pts = [];
  const fa = $('#f-act')?.value;
  const pvm = verProj() ? S.projVer : 'rega';   // v268: retirados / fora do plano: só esses; todos: os da rega e os outros
  const baseMapa = pvm === 'ret' || pvm === 'fora' ? [] : soExpMapa() ? visiveis().filter((x) => naExp(x.id)) : !regaOn() && verAct() === 'plt' ? (pltVistaTeste() ? [] : visiveis().filter(campoPlantio)) : visiveis();
  const contaLeg = {}; let totLeg = 0, scLeg = 0;   // v319: nº e % de cada cor na legenda
  for (const a of baseMapa) {   // v295 (Valdo, 30/11): vista «Áreas de expansão» = as áreas e só os campos que caem dentro delas
    // v139 (29/10/2026, Valdo): a área medida pelo activista aparece a tracejado enquanto não é aprovada (também nos campos sem coordenada)
    const prop = Array.isArray(a.poligono_proposto) && a.poligono_proposto.length >= 3 ? a.poligono_proposto : null;
    if (S.planoIds && !S.planoIds.has(a.id)) continue;   // v222: mapa do plano
    if (S.soMorb && !infoMorb(a.id)) continue;           // v253: só os campos com inventário de plantas mórbidas
    if (fa && (fa === '__sem' ? a.activista_id : a.activista_id !== fa)) continue;
    const s = situacao(a);
    contaLeg[s.cod] = (contaLeg[s.cod] || 0) + 1; totLeg++;   // v319: conta também os campos sem coordenada (só na lista)
    if (a.latitude == null && !prop) { scLeg++; continue; }
    const borda = !regaOn() ? COR[s.cod] : bordaAzul(a, s) ? BORDA.regado : BORDA.nunca;   // v279: sem rega, a borda é a cor da cava-roda
    const esb = !!S.modoPerc;                                // percurso aberto: campos esbatidos
    if (prop) {
      const ll = prop.map(([x, y]) => [y, x]), c = [ll.reduce((t, p) => t + p[0], 0) / ll.length, ll.reduce((t, p) => t + p[1], 0) / ll.length];
      L.polygon(ll, { color: '#0b6e8a', weight: 2, dashArray: '6 6', opacity: esb ? .5 : 1, fillColor: '#0b6e8a', fillOpacity: esb ? .04 : .08 })
        .on('click', (e) => clicarCampo(e, a)).addTo(camada);
      L.marker(c, { icon: L.divIcon({ className: '', html: '<span class="ic-prop">📐 <span>por aprovar</span></span>', iconSize: null, iconAnchor: [40, -6] }) })
        .on('click', (e) => clicarCampo(e, a)).addTo(camada);
      if (a.latitude == null) { pts.push(c); continue; }
    }
    if (temPoligono(a)) L.polygon(a.poligono.map(([x, y]) => [y, x]), { color: borda, weight: esb ? 2 : 3, opacity: esb ? .5 : 1, fillColor: COR[s.cod], fillOpacity: esb ? .1 : .25 })
      .on('click', (e) => clicarCampo(e, a)).addTo(camada);
    L.circleMarker([a.latitude, a.longitude], { radius: temPoligono(a) ? 5 : 8, color: temPoligono(a) ? '#fff' : borda, weight: temPoligono(a) ? 2 : 3, opacity: esb ? .5 : 1, fillColor: COR[s.cod], fillOpacity: esb ? .45 : .95 })
      .on('click', (e) => clicarCampo(e, a)).addTo(camada);
    if (queimadaDe(a.id)) L.marker([a.latitude, a.longitude], { icon: L.divIcon({ className: 'ic-fogo', html: '🔥', iconSize: [22, 22], iconAnchor: [11, 26] }) })
      .on('click', (e) => clicarCampo(e, a)).addTo(camada);
    // v217 (07/11/2026, Valdo): 🚱 = nunca recebeu água (nem na app nem no WhatsApp); a cor e a borda só falam da ronda actual
    if (regaOn() && a.activista_id && nuncaAgua(a)) L.marker([a.latitude, a.longitude], { icon: L.divIcon({ className: 'ic-fogo', html: '🚱', iconSize: [22, 22], iconAnchor: [26, 26] }) })
      .on('click', (e) => clicarCampo(e, a)).addTo(camada);
    // v252: 🩺 = campo com inventário de plantas mórbidas (por baixo do ponto)
    if (infoMorb(a.id) && verMorbMapa()) L.marker([a.latitude, a.longitude], { icon: L.divIcon({ className: 'ic-fogo', html: '🩺', iconSize: [22, 22], iconAnchor: [11, -4] }) })
      .on('click', (e) => clicarCampo(e, a)).addTo(camada);
    pts.push([a.latitude, a.longitude]);
  }
  legendaContagem(contaLeg, totLeg, scLeg);

  if (pvm !== 'rega' && !S.planoIds) desenharProj(pvm, fa, pts);
  // poços de água (18/10/2026, Valdo): em princípio estão em campos de produtores que regam sozinhos (fora do plano)
  for (const q of S.planoIds || !regaOn() ? [] : S.pocos || []) {   // v285: os poços eram da rega
    L.marker([q.lat, q.lon], { icon: L.divIcon({ className: 'ic-poco', html: '💧', iconSize: [20, 20], iconAnchor: [10, 10] }) })
      .bindPopup(`<b>Poço ${esc(q.codigo)}</b><br>${esc(q.comunidade || '')}${q.fonte ? ' · ' + esc(q.fonte) : ''}${q.observacao ? '<br>' + esc(q.observacao) : ''}`)
      .on('click', () => { if (pontoRegua([q.lat, q.lon], q.codigo)) setTimeout(() => mapa.closePopup(), 0); }).addTo(camada);
  }
  // pluviómetros (v219, 08/11/2026, Valdo): os 20 do sistema de chuva da JFS; a chuva regista-se junto deles
  for (const q of S.planoIds || soExpMapa() ? [] : S.pluvs || []) {
    L.marker([q.lat, q.lon], { icon: L.divIcon({ className: 'ic-poco', html: '🌧', iconSize: [20, 20], iconAnchor: [10, 10] }) })
      .bindPopup(`<b><span>Pluviómetro</span> <span class="sem-trad">${esc(q.nome)}</span></b><br><span class="sem-trad">${esc(nomeLocal(q.comunidade, q.zona))}</span>${q.ultima_leitura_origem ? `<br><span class="pequeno"><span>Última leitura no sistema de chuva:</span> ${fmtData(q.ultima_leitura_origem)}</span>` : ''}`)
      .on('click', () => { if (pontoRegua([q.lat, q.lon], q.nome)) setTimeout(() => mapa.closePopup(), 0); }).addTo(camada);
  }
  if (!S.planoIds) desenharExpansao();
  if (enquadrar && soExpMapa()) (expSel() ? [expSel()] : S.expansao || []).forEach((e) => (e.poligono || []).forEach(([x, y]) => pts.push([y, x])));
  if (enquadrar && pts.length) mapa.fitBounds(pts, { padding: [30, 30], maxZoom: 15 });
  marcasItinerario();
  desenharRotulos();
  $('#b-filtro').textContent = S.filtro === 'meus' ? 'As minhas' : 'Todas';
  $('#b-filtro').style.display = listaPropria() ? '' : 'none';
  $('#b-perc').style.display = podeVerPercursos() ? '' : 'none';
  $('#b-trilho').style.display = S.perfil && S.perfil.papel !== 'cliente' ? '' : 'none';
  { const b = $('#b-morb'); if (b) { b.style.display = verMorb() ? '' : 'none'; b.classList.toggle('on', !!S.soMorb); } }
  { const b = $('#b-proj'); if (b) { b.style.display = verProj() ? '' : 'none'; b.classList.toggle('on', pvm !== 'rega'); } }
  { const l = $('#leg-proj'); if (l) l.style.display = pvm !== 'rega' ? '' : 'none'; }
  document.querySelectorAll('.leg-so-rega').forEach((e) => { e.style.display = regaOn() ? '' : 'none'; }); document.querySelectorAll('.leg-cr').forEach((e) => { e.style.display = regaOn() ? 'none' : ''; });   // v279
  mostrarVerAct();   // v289
  $('#b-coq').style.display = temCoq() && !LS.get('escondeCoq', false) ? '' : 'none';
  { const l = $('#leg-coq'); if (l) l.style.display = temCoq() && LS.get('escondeCoq', false) ? '' : 'none'; }
  const ri = $('#ronda-info');
  if (souActivista() && S.perfil.activista_id && regaOn()) { ri.style.display = ''; ri.innerHTML = textoRonda(); }
  else if (pvm !== 'rega') { ri.style.display = ''; ri.innerHTML = `🗂 <span>${PROJ_TXT[pvm]}</span> (${num(projLista(pvm).length)}) · <button class="chip" onclick="setProj('rega')">${PROJ_TXT.rega}</button>`; }
  else if (S.soMorb) { ri.style.display = ''; ri.innerHTML = `🩺 <span>Só os campos com inventário de plantas mórbidas</span> (${num(visiveis().filter((a) => infoMorb(a.id)).length)}) · <button class="chip" onclick="alternarMorb(false)">Mostrar todos</button>`; }
  else if (!regaOn() && verAct() === 'plt' && pltVistaTeste()) { ri.style.display = ''; ri.innerHTML = '🧪 <span>Ainda não há campos da campanha de 2027. Para testar: ficha de um campo › «🌳 Plantio (teste)».</span>'; }   // v327
  // O filtro do activista escolhido na lista também vale no mapa. Mostra-o (v112, 26/10/2026: o Manuel e o Nuro não viam
  // o polígono de um campo de Olumbe; com um activista escolhido na lista, os campos dos outros não aparecem no mapa).
  else if (fa) { ri.style.display = ''; ri.innerHTML = `🔎 <span>Só os campos de</span> <b class="sem-trad">${esc(fa === '__sem' ? '—' : nomeAct(fa))}</b>${fa === '__sem' ? ' <span>(sem activista)</span>' : ''} · <button class="chip" onclick="limparFiltroAct()">Mostrar todos</button>`; }
  else ri.style.display = 'none';
  mostrarSugFixa();
}
// v253 (21/11/2026, Valdo: "Sim"): Mapa › Ferramentas › «🩺 Só os campos com inventário»: esconde os outros campos e enquadra estes.
function alternarMorb(v = !S.soMorb) {
  if (v && !visiveis().some((a) => infoMorb(a.id))) { S.soMorb = false; desenharMapa(); return aviso('Ainda não há campos com inventário de plantas mórbidas.', 'info'); }
  S.soMorb = !!v; desenharMapa(S.soMorb);
}
// ---------- Campos fora da rega, só para o gestor principal (v268, 27/11/2026, Valdo: "Sim. E coloca todos os campos que existem no
// projecto, mas só visíveis para mim"; 10:04: "Deixa visível também para o Paulo e para Luciano e para o Dalmar") ----------
// Campos › Filtros › «Campos do projecto» e Mapa › Ferramentas › «🗂 Campos fora da rega»: Retirados da rega (já estiveram na rega),
// Fora do plano de rega (nunca entraram: importados com REGA=NÃO) ou Todos os campos do projecto. Só para ver: a ficha mostra o motivo
// e a data da retirada, as plantas, a área, as regas e as fotografias; não se regista nada nestes campos. O servidor (RPC campos_projecto)
// só os dá a quem tem perfis.ve_campos_projecto (Valdo, Dalmar, Paulo e Luciano; o gestor principal muda-o por SQL). Ficam no telefone (IndexedDB «camposProj») e actualizam-se no máximo de 30 em 30 min.
const verProj = () => !!S.perfil?.ve_campos_projecto && !window.DEMO;
S.projVer = 'rega';
const PROJ_TXT_REGA = { rega: 'Só os campos na rega', ret: 'Retirados da rega', fora: 'Fora do plano de rega', proj: 'Todos os campos do projecto' };
const PROJ_TXT_SEM = { rega: 'Só os campos activos', ret: 'Retirados do projecto', fora: 'Fora da lista activa', proj: 'Todos os campos do projecto' };   // v285: rega desligada
const PROJ_TXT = new Proxy({}, { get: (_, k) => (regaOn() ? PROJ_TXT_REGA : PROJ_TXT_SEM)[k] });
const projCampo = (id) => (verProj() && (S.proj || []).find((x) => x.id === id)) || null;
const campoQualquer = (id) => S.areas.find((x) => x.id === id) || projCampo(id);
function projLista(v = S.projVer) {
  if (!verProj()) return [];
  const P = S.proj || [];
  return v === 'ret' ? P.filter((x) => x._proj === 'ret') : v === 'fora' ? P.filter((x) => x._proj === 'fora') : v === 'proj' ? P : [];
}
async function carregarProj(forcar = false) {
  if (!verProj()) { S.proj = []; return; }
  if (!S.proj) { try { S.proj = (await FOTOS.ler('camposProj')) || []; } catch { S.proj = []; } }
  if (!navigator.onLine || (!forcar && S.proj.length && Date.now() - (+LS.get('projEm', 0) || 0) < 30 * 60e3)) return;
  const r = await sb.rpc('campos_projecto');
  if (r.error || !Array.isArray(r.data)) return;
  S.proj = r.data.map((x) => ({ ...x, _proj: x.situacao === 'retirado' ? 'ret' : 'fora' }));
  LS.set('projEm', Date.now()); try { await FOTOS.guardar('camposProj', S.proj); } catch {}
  if (S.projVer !== 'rega') { desenharLista(); desenharMapa(); }
}
async function setProj(v) {
  if (!verProj()) v = 'rega';
  if (v !== 'rega' && !(S.proj || []).length) { aviso('A carregar os campos fora da rega…', 'info'); await carregarProj(true); }
  if (v !== 'rega' && !(S.proj || []).length) { aviso('Os campos fora da rega ainda não estão no telefone. Abra a app uma vez com rede.', 'erro'); v = 'rega'; }
  S.projVer = v; if ($('#f-proj')) $('#f-proj').value = v;
  desenharLista(); desenharMapa(v !== 'rega');
}
function ecraProjVer() {
  if (!verProj()) return;
  const n = { rega: S.areas.length, ret: projLista('ret').length, fora: projLista('fora').length, proj: S.areas.length + projLista('proj').length };
  const em = +LS.get('projEm', 0) || 0;
  folha(`<h2>🗂 Campos do projecto</h2><p class="pequeno">${regaOn() ? 'Os campos fora da rega são só para ver: não se regista nada neles.' : 'Os campos fora da lista activa são só para ver: não se regista nada neles.'}</p>
    ${['rega', 'ret', 'fora', 'proj'].map((k) => `<button class="btn ${S.projVer === k ? '' : 'sec'}" id="pj-${k}" onclick="fecharFolha();setProj('${k}')"><span>${PROJ_TXT[k]}</span> (${num(n[k])})</button>`).join('')}
    <p class="pequeno">${em ? `<span>Actualizado a</span> ${fmtData(new Date(em).toISOString().slice(0, 10))} ${fmtHora(new Date(em).toISOString())}` : '<span>Ainda não carregado.</span>'}</p>
    <button class="btn sec" onclick="fecharFolha();carregarProj(true).then(()=>{ecraProjVer();})">🔄 Actualizar a lista</button>
    <button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
}
function avisoProj(pv) {
  const n = pv === 'proj' ? S.areas.length + projLista('proj').length : projLista(pv).length;
  return `<div class="msg info" id="proj-msg">🗂 <b>${PROJ_TXT[pv]}</b> · ${num(n)} <span>campos</span> · <span>só para ver</span><br><button class="chip" onclick="setProj('rega')">${PROJ_TXT.rega}</button></div>`;
}
function tagProj(a) {
  if (a._proj === 'ret') return `<span class="tag t-outra">🗑 <span>Retirado a</span> ${a.retirado_em ? fmtData(String(a.retirado_em).slice(0, 10)) : '—'}${a.retirado_por ? ` · <span class="sem-trad">${esc(a.retirado_por)}</span>` : ''}</span>${a.nao_existe ? '<span class="tag t-outra">❓ <span>Não existe</span></span>' : ''}`;
  const o = a.activista || a.activista_origem; return o ? `<span class="tag t-outra sem-trad">${esc(o)}</span>` : '';
}
function desenharProj(pv, fa, pts) {
  for (const a of projLista(pv)) {
    if (fa && (fa === '__sem' ? a.activista_id : a.activista_id !== fa)) continue;
    const c = centroCampo(a); if (!c) continue;
    const cor = COR[a._proj], clique = (e) => { L.DomEvent.stopPropagation(e); if (S.regua) return pontoRegua(c, a.id); abrirFicha(a.id); };
    if (temPoligono(a)) L.polygon(a.poligono.map(([x, y]) => [y, x]), { color: cor, weight: 2, dashArray: '4 4', fillColor: cor, fillOpacity: .15 }).on('click', clique).addTo(camada);
    L.circleMarker(c, { radius: temPoligono(a) ? 4 : 6, color: '#fff', weight: 2, fillColor: cor, fillOpacity: .95 }).on('click', clique).addTo(camada);
    pts.push(c);
  }
}
const AGUA_ORIGEM = { COM: 'COM (com fonte de água)', SEM: 'SEM (sem fonte de água)', SEM_GEO: 'SEM_GEO (sem georeferenciamento)' };
function fichaCampoProj(id) {
  const a = projCampo(id); if (!a) return;
  S.fichaAberta = id;
  const s = situacao(a), c = centroCampo(a), ret = a._proj === 'ret';
  const mot = String(a.retirado_texto || '').replace(/^Retirado da rega na app:\s*/, '');
  const lin = (t, v) => `<div class="lin"><span>${t}</span><b>${v}</b></div>`;
  folha(`<h2 style="margin-top:0">${esc(a.produtor)}</h2>
    <p class="pequeno"><span class="sem-trad">${esc(a.id)}</span> · <span class="sem-trad">${esc(a.comunidade || '')}${a.zona ? ' › ' + esc(a.zona) : ''}</span></p>
    <div class="it-tags"><span class="tag t-${s.cod}" id="fp-sit">${s.txt}</span>${a.nao_existe ? '<span class="tag t-outra">❓ <span>Não existe</span></span>' : ''}</div>
    <div class="msg info">🗂 <span>Campo fora da rega: só para ver.</span></div>
    <div class="cartao">
      ${ret ? lin('Retirado da rega', `${a.retirado_em ? fmtData(String(a.retirado_em).slice(0, 10)) : '—'}${a.retirado_por ? ` · <span class="sem-trad">${esc(a.retirado_por)}</span>` : ''}`) + (mot ? `<div class="lin" id="fp-motivo"><span>Motivo</span><b class="sem-trad">${esc(mot)}</b></div>` : '')
        : lin('Situação', '<span>Nunca entrou na rega (fora do plano de 09/10)</span>')}
      ${lin('Activista', `<span class="sem-trad">${esc(a.activista || a.activista_origem || '—')}</span>${!a.activista && a.activista_origem ? ' <span>(da lista de 09/10)</span>' : ''}`)}
      ${lin('Plantas vivas', `${num(a.vivas)} <span>de</span> ${num(a.instaladas)}`)}
      ${lin('Área', a.area_m2 != null ? `${num(a.area_m2)} m² (${haTxt(a.area_m2)} ha) · <span>${a.area_medida ? 'medida na app' : 'do limite do mapa'}</span>` : '—')}
      ${lin('Regas na app', a.regas_app ? `${num(a.regas_app)} · <span>última</span> ${fmtData(a.ultima_app)} · ${num(a.plantas_app)} <span>plantas</span>` : '0')}
      ${lin('Registo do WhatsApp', a.wa_n ? `${num(a.wa_n)} · <span>última</span> ${fmtData(a.wa_ultima)}${a.wa_por_pr ? ' · <span>só por produtor</span>' : ''}` : '0')}
      ${a.n_regas_origem ? lin('Regas antes da app', `${num(a.n_regas_origem)}${a.ultima_rega_origem ? ' · <span>última</span> ' + fmtData(a.ultima_rega_origem) : ''}${a.regas_origem_por_pr ? ' · <span>só por produtor</span>' : ''}`) : ''}
      ${a.agua_origem ? lin('Água (lista de 09/10)', `<span>${AGUA_ORIGEM[a.agua_origem] || esc(a.agua_origem)}</span>`) : ''}
      ${a.data_plantio ? lin('Plantio', fmtData(a.data_plantio)) : ''}
    </div>
    ${c ? `<div class="fi-par"><button class="btn sec" onclick="verNoMapaCampo('${esc(a.id)}')">📍 Ver no mapa</button><button class="btn sec" onclick="navegarPonto(${c[0]},${c[1]},'${esc(String(a.produtor || '').replace(/'/g, ' '))}','${esc(a.id)}')">🧭 Navegar até ao campo</button></div>` : '<p class="pequeno">Sem coordenada nem limite.</p>'}
    <p class="pequeno">${regaOn() ? 'Para o pôr de volta na rega: Campos › ⋯ › «➕ Voltar a pôr um campo na rega».' : 'Para o pôr de volta: Campos › ⋯ › «➕ Voltar a pôr um campo no projecto».'}</p>
    <div id="f-regas"></div>
    <button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
  if (navigator.onLine) regasDoCampo(id).catch(() => {});
}
function limparFiltroAct() { $('#f-act').value = ''; desenharLista(); desenharMapa(); }
function textoRonda() {
  const r = rondaInfo(S.perfil.activista_id);
  return `<b>Ronda ${r.n}</b> · ${r.feitas.size} de ${r.total} campos${r.total - r.feitas.size ? ` · faltam ${r.total - r.feitas.size}` : ''}`;
}

// ---------- coqueiros fora de campo (v101, 23/10/2026, Valdo: opção B; o Dalmar marca) ----------
// Coqueiros que não estão num campo da base (p. ex. no acampamento ACE, em Palma): cada um é um ponto com GPS, fotografia e
// estado, à parte da rega (não entra nas contas). Mapa › "🥥 Coqueiros": o gestor marca; o director só vê. GPS como no Mapa das
// plantas (leituras ≤ ±10 m dos últimos 3 s, espera no máximo 4 s). Sem rede: fila "filaCoq", fotografia no telefone (coq-<id>).
// v111 (24/10/2026, áudios do Dalmar): "retirado" = o coqueiro já não existe; o ponto fica guardado (a posição é boa), a vermelho
// e vazio, e não conta nos coqueiros existentes. Até 3 fotografias, "precisa de tratamento", "tem cachos", "tem cocos".
// Círculo de 2,5 m (RAIO_COQ) à volta de cada coqueiro: ao entrar nele o telefone vibra e avisa que já está marcado.
const COR_COQ = { viva: '#2e7d32', seca: '#ef8f00', morta: '#c62828', retirado: '#c62828' }, TXT_COQ = { viva: 'Vivo', seca: 'Seco', morta: 'Morto', retirado: 'Retirado' };
const EST_COQ = ['viva', 'seca', 'morta', 'retirado'], RAIO_COQ = 2.5, MAX_FOTOS_COQ = 3;
// v103 (23/10/2026, Valdo): no ACE só marcam ele e o Dalmar (gestores); v111: e quem tiver perfis.marca_coqueiros (Bafana)
// v288 (29/11/2026, Valdo: «Isto deve sair também»): os coqueiros fora de campo saem da app (o que estiver por enviar continua a ser enviado)
const COQ_APP = false;
const temCoq = () => COQ_APP && (['gestor', 'director'].includes(S.perfil?.papel) || !!S.perfil?.marca_coqueiros), escreveCoq = () => S.perfil?.papel === 'gestor' || !!S.perfil?.marca_coqueiros;
const mexeCoq = (c) => escreveCoq() && (S.perfil?.papel === 'gestor' || c.meu || c.porEnviar);
let camadaCoq = null;
const filaCoq = () => LS.get('filaCoq', []);
function coqLista() {                                    // o que veio do servidor + o que está na fila do telefone
  let l = LS.get('coqueiros', []) || [];
  for (const x of filaCoq()) {
    if (x.op === 'gravar') l = l.some((y) => y.id === x.c.id) ? l.map((y) => (y.id === x.c.id ? { ...y, ...x.c, porEnviar: true, porEnviarExtras: (y.porEnviarExtras || 0) + (x.extras || []).length } : y)) : [...l, { ...x.c, porEnviar: true, porEnviarExtras: (x.extras || []).length }];
    if (x.op === 'remover') l = l.filter((y) => y.id !== x.id);
  }
  return l;
}
async function carregarCoq() {
  if (!temCoq() || !navigator.onLine) return;
  const r = await sb.rpc('coqueiros_lista');
  if (!r.error && Array.isArray(r.data)) { LS.set('coqueiros', r.data); if (S.coq) desenharCoq(); }
}
function abrirCoq() {
  if (S.coq) return fecharCoq();
  if (S.regua) fecharRegua();
  S.coq = { hist: [], lendo: false };
  if (S.fix && Date.now() - S.fix.t < 20000) coqLeitura(S.fix.coords);
  if (!camadaCoq) camadaCoq = L.layerGroup(); camadaCoq.addTo(mapa);
  $('#b-coq').classList.add('on'); verCartaoCoq(true); $('.legenda').style.display = 'none';
  $('#cq-marcar').style.display = escreveCoq() ? '' : 'none';
  desenharCoq(); mostrarSugFixa(); mapa.on('click', cliqueCoqPerto);
  carregarCoq();
  const l = coqLista(); if (l.length && !S.pos) mapa.fitBounds(l.map((c) => [c.lat, c.lon]), { padding: [40, 40], maxZoom: 18 });
}
// v183 (01/11/2026, Valdo: "o georreferenciamento dos coqueiros… está em teste… tem que estar com um botão para esconder"):
// esconde o botão 🥥 neste aparelho; volta pela legenda do mapa («Mostrar»)
// v187 (01/11/2026, Valdo: "Quero poder esconder essa legenda"): o cartão dos coqueiros esconde-se e as palmeiras ficam no mapa
function verCartaoCoq(on) {
  if (!S.coq) return;
  $('#coq').style.display = on ? '' : 'none'; $('#cq-mostrar').style.display = on ? 'none' : '';
}
function esconderCoq(sim) {
  LS.set('escondeCoq', !!sim);
  if (sim && S.coq) fecharCoq();
  desenharMapa();
  if (sim) aviso('Botão dos coqueiros escondido. Para o voltar a mostrar: ℹ️ Legenda do mapa › «Mostrar».');
}
function fecharCoq() {
  if (S.nav && S.nav.tipo === 'coq') pararNav(true);
  S.coq = null; mapa.off('click', cliqueCoqPerto); if (camadaCoq) { camadaCoq.clearLayers(); mapa.removeLayer(camadaCoq); }
  $('#b-coq').classList.remove('on'); $('#coq').style.display = 'none'; $('#cq-mostrar').style.display = 'none'; $('.legenda').style.display = '';
  mostrarSugFixa();
}
function cliqueCoqPerto(e) {                             // clique no mapa ao lado do ponto: abre o coqueiro a menos de 16 px
  if (!S.coq || S.regua) return;
  let m = null, dm = 16;
  for (const c of coqLista()) { const d = mapa.latLngToContainerPoint([c.lat, c.lon]).distanceTo(e.containerPoint); if (d < dm) { dm = d; m = c; } }
  if (m) verCoq(m.id);
}
function coqLeitura(c) {                                 // leituras do GPS do mapa (sem ligar outro GPS)
  const P = S.coq; if (!P) return;
  P.pos = { lat: c.latitude, lon: c.longitude, prec: Math.round(c.accuracy), t: Date.now() };
  P.hist = [...P.hist.filter((x) => Date.now() - x.t < 10000), P.pos];
  const el = $('#cq-gps'); if (el) { el.textContent = `GPS ±${P.pos.prec} m${P.pos.prec > PL_PREC ? ' (fraco)' : ''}`; el.style.color = P.pos.prec <= CFG.precisaoIdeal ? '#1b5e20' : P.pos.prec <= PL_PREC ? '#ef8f00' : '#c62828'; }
  let perto = null, dp = Infinity; for (const x of coqLista()) { const d = metros([P.pos.lat, P.pos.lon], [x.lat, x.lon]); if (d < dp) { dp = d; perto = x; } }
  const av = $('#cq-perto'), dentro = perto && dp <= RAIO_COQ;
  if (av) { av.style.display = dentro ? '' : 'none'; if (dentro) av.textContent = `⚠️ ${perto.n ? 'Coqueiro nº ' + perto.n : 'Coqueiro'} já marcado aqui (a ${dp.toFixed(1)} m).`; }
  if (dentro && P.dentro !== perto.id) { try { navigator.vibrate?.([200, 100, 200]); } catch {} }
  P.dentro = dentro ? perto.id : null;
}
function svgPalmeira(cor, retirado) {                // ícone dos coqueiros no mapa (base do tronco = posição); retirado = cinzento com ✕ vermelho
  const f = retirado ? '#bdbdbd' : cor;
  const folhas = ['M12 8.5Q5 2.5 0.4 8.8Q5.5 9.6 12 8.5Z', 'M12 8.5Q19 2.5 23.6 8.8Q18.5 9.6 12 8.5Z', 'M12 8.5Q10 0.4 3.6 0.8Q7.6 6 12 8.5Z',
    'M12 8.5Q14 0.4 20.4 0.8Q16.4 6 12 8.5Z', 'M12 8.5Q5.6 8.6 3 15.4Q8.6 13.4 12 8.5Z', 'M12 8.5Q18.4 8.6 21 15.4Q15.4 13.4 12 8.5Z'];
  return `<svg width="20" height="20" viewBox="0 0 24 24" style="display:block;cursor:pointer;overflow:visible${retirado ? ';opacity:.85' : ''}">` +
    `<path d="M12 9Q13.8 16 11.4 23" fill="none" stroke="#fff" stroke-width="4.4" stroke-linecap="round"/>` +
    `<path d="M12 9Q13.8 16 11.4 23" fill="none" stroke="${retirado ? '#9e9e9e' : '#7a5232'}" stroke-width="2.6" stroke-linecap="round"/>` +
    folhas.map((d) => `<path d="${d}" fill="${f}" stroke="#fff" stroke-width="1.2" stroke-linejoin="round" paint-order="stroke"/>`).join('') +
    (retirado ? `<path d="M7 5L17 15M17 5L7 15" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M7 5L17 15M17 5L7 15" stroke="#c62828" stroke-width="2.2" stroke-linecap="round"/>`
      : `<circle cx="10.8" cy="10" r="1.5" fill="#6d4c2f" stroke="#fff" stroke-width=".6"/><circle cx="13.3" cy="10.2" r="1.5" fill="#6d4c2f" stroke="#fff" stroke-width=".6"/>`) +
    `</svg>`;
}
function desenharCoq() {
  if (!S.coq || !camadaCoq) return;
  camadaCoq.clearLayers();
  const l = coqLista(), v = { viva: 0, seca: 0, morta: 0, retirado: 0 };
  for (const c of l) {
    v[c.estado] = (v[c.estado] || 0) + 1;
    L.circle([c.lat, c.lon], { radius: RAIO_COQ, color: '#c62828', weight: 1, fillColor: '#c62828', fillOpacity: 0.12, interactive: false }).addTo(camadaCoq);
    const ret = c.estado === 'retirado';
    // v143 (29/10/2026, Valdo: no computador (Safari) tocar no ponto não abria a ficha; no telemóvel abria): o ponto é um elemento
    // da página (divIcon) em vez de um desenho no canvas, para o clique funcionar em todos os navegadores.
    // v185 (01/11/2026, Valdo: o ponto confundia-se com o ponto de um campo): palmeira com a cor do estado nas folhas; retirado = cinzento com ✕.
    L.marker([c.lat, c.lon], { icon: L.divIcon({ className: 'coq-pt', iconSize: [20, 20], iconAnchor: [10, 19],
      html: svgPalmeira(COR_COQ[c.estado] || '#777', ret) }), keyboard: false })
      .on('click', (e) => { L.DomEvent.stop(e); verCoq(c.id); }).addTo(camadaCoq);
  }
  const exist = l.filter((c) => c.estado !== 'retirado'), trat = exist.filter((c) => c.tratamento).length, prod = exist.filter((c) => c.cachos || c.cocos).length;
  // v186: legenda das palmeiras; v188 (01/11/2026, Valdo): cada item abre a lista desses coqueiros, com «Ver no mapa»
  { const lg = $('#cq-leg'); if (lg) lg.innerHTML = ['viva', 'seca', 'morta', 'retirado'].map((e) => `<button class="cq-lb" onclick="listaCoq('${e}')">${svgPalmeira(COR_COQ[e], e === 'retirado')}<span>${TXT_COQ[e]}</span> <span class="sem-trad">(${num(v[e] || 0)})</span></button>`).join(''); }
  { const bm = $('#cq-mostrar'); if (bm) bm.innerHTML = `▴ 🥥 <span>Coqueiros</span> (${num(l.filter((c) => c.estado !== 'retirado').length)})`; }
  $('#cq-total').innerHTML = `🥥 <span>Coqueiros fora de campo:</span> <b>${num(exist.length)}</b> <span class="pequeno">(${num(v.viva)} <span>vivos</span> · ${num(v.seca)} <span>secos</span> · ${num(v.morta)} <span>mortos</span>)</span>` +
    (trat || prod || v.retirado ? `<div class="pequeno">${prod ? `<button class="cq-lnk" onclick="listaCoq('prod')">🥥 <span>${prod}</span> <span>com cachos ou cocos</span></button> · ` : ''}${trat ? `<button class="cq-lnk" onclick="listaCoq('trat')">🩺 <span>${trat}</span> <span>precisam de tratamento</span></button> · ` : ''}${v.retirado ? `<button class="cq-lnk" onclick="listaCoq('retirado')">⭕ <span>${v.retirado}</span> <span>retirados</span></button>` : ''}</div>` : '');
  const u = escreveCoq() ? l.filter((c) => c.meu || c.porEnviar).reduce((m, c) => (!m || c.marcado_em > m.marcado_em ? c : m), null) : null;
  const bd = $('#cq-desf'); bd.style.display = u ? '' : 'none'; if (u) bd.textContent = u.n ? `↶ Apagar o último (nº ${u.n})` : '↶ Apagar o último';
  $('#cq-csv').style.display = l.length ? '' : 'none';
}
async function marcarCoq() {
  const P = S.coq; if (!P || P.lendo || !escreveCoq()) return;
  if (!P.pos) return aviso('Ainda sem posição do GPS. Espere uns segundos.', 'erro');
  const boasAgora = () => P.hist.filter((x) => Date.now() - x.t <= PL_JANELA_MS && x.prec <= PL_PREC);
  let boas = boasAgora();
  if (!boas.length) {
    P.lendo = true; const b = $('#cq-marcar'); b.disabled = true; b.textContent = 'A melhorar o GPS… fique parado';
    const fim = Date.now() + PL_ESPERA_MS;
    while (Date.now() < fim && !(boas = boasAgora()).length) await new Promise((ok) => setTimeout(ok, 250));
    P.lendo = false; b.disabled = false; b.textContent = '📍 Marcar coqueiro aqui';
  }
  let fraco = false;
  if (!boas.length) { const rec = P.hist.filter((x) => Date.now() - x.t <= 5000); boas = [(rec.length ? rec : [P.pos]).reduce((u, w) => (w.prec < u.prec ? w : u))]; fraco = true; }
  let sw = 0, la = 0, lo = 0; for (const x of boas) { const wgt = 1 / Math.max(1, x.prec) ** 2; sw += wgt; la += x.lat * wgt; lo += x.lon * wgt; }
  const pos = { lat: la / sw, lon: lo / sw, prec: Math.min(...boas.map((x) => x.prec)), fraco };
  // perto de um coqueiro já marcado: conta a média e a última leitura (a pessoa pode ter acabado de chegar)
  let perto = null, dp = Infinity; for (const c of coqLista()) { const d = Math.min(metros([pos.lat, pos.lon], [c.lat, c.lon]), metros([P.pos.lat, P.pos.lon], [c.lat, c.lon])); if (d < dp) { dp = d; perto = c; } }
  if (perto && dp <= RAIO_COQ && !confirm(`Este coqueiro já está marcado (a ${dp.toFixed(1)} m). Marcar outro aqui?`)) return verCoq(perto.id);
  ecraCoq({ id: crypto.randomUUID(), lat: pos.lat, lon: pos.lon, precisao_m: pos.prec, fraco, perfil: S.perfil.id });
}
const SIMNAO_COQ = [['tratamento', 'Precisa de tratamento'], ['cachos', 'Tem cachos'], ['cocos', 'Tem cocos']];
const chipsCoq = (id, c) => `<div class="chips" id="${id}">${SIMNAO_COQ.map(([k, t]) => `<button class="chip${c?.[k] ? ' on' : ''}" data-k="${k}">${t}</button>`).join('')}</div>`;
function miniFotosCoq() {
  const el = $('#cq-mais-prev'); if (!el) return;
  el.innerHTML = (S.coqExtras || []).map((b) => `<img src="${URL.createObjectURL(b)}" alt="" style="width:72px;height:72px;object-fit:cover;border-radius:8px">`).join('');
  const lim = (S.coqExtras || []).length >= MAX_FOTOS_COQ - 1; document.querySelectorAll('#cq-mais-box .foto-esc').forEach((x) => { x.style.display = lim ? 'none' : 'flex'; });
}
function ecraCoq(r) {                                    // formulário do coqueiro novo (r = rascunho: posição e o que já escreveu)
  S.coqFoto = null; S.coqExtras = []; rascGuardar('rascCoq', { ...r, camara: false });
  folha(`<h2>🥥 <span>Coqueiro novo</span></h2>${r.camara ? AVISO_CAMARA : ''}
    <p class="pequeno">GPS ±${r.precisao_m} m${r.fraco ? ' (fraco)' : ''}</p>
    <label>Estado</label><div class="chips" id="cq-est">${EST_COQ.map((e) => `<button class="chip${(r.estado || 'viva') === e ? ' on' : ''}" data-v="${e}">${TXT_COQ[e]}</button>`).join('')}</div>
    <label>Marque o que se aplica</label>${chipsCoq('cq-sn', r)}
    <label>Local<input id="cq-local" maxlength="100" placeholder="Ex.: Acampamento ACE"></label>
    <textarea id="cq-obs" rows="2" placeholder="Observação (opcional)"></textarea>
    ${campoFoto('cq-foto', 'Fotografia do coqueiro (obrigatória)')}
    <img id="cq-prev" alt="" style="display:none;width:100%;max-height:180px;object-fit:cover;border-radius:10px;margin-top:8px">
    <div id="cq-mais-box">${campoFoto('cq-mais', 'Mais fotografias (opcional, até 2): cachos, cocos…')}<div id="cq-mais-prev" style="display:flex;gap:6px;margin-top:6px"></div></div>
    <button class="btn" onclick="gravarCoq()">Gravar</button><button class="btn sec" onclick="LS.del('rascCoq');fecharFolha()">Cancelar</button>`);
  $('#cq-local').value = r.local ?? LS.get('coqLocal', ''); $('#cq-obs').value = r.obs || '';
  const sn = () => Object.fromEntries(SIMNAO_COQ.map(([k]) => [k, !!$(`#cq-sn .chip[data-k="${k}"]`)?.classList.contains('on')]));
  const guardar = () => rascGuardar('rascCoq', { local: $('#cq-local').value, obs: $('#cq-obs').value, estado: $('#cq-est .chip.on')?.dataset.v || 'viva', ...sn() });
  document.querySelectorAll('#cq-est .chip').forEach((b) => b.onclick = () => { document.querySelectorAll('#cq-est .chip').forEach((c) => c.classList.toggle('on', c === b)); guardar(); });
  document.querySelectorAll('#cq-sn .chip').forEach((b) => b.onclick = () => { b.classList.toggle('on'); guardar(); });
  ligarFoto('cq-mais', null, (foto) => { if (foto && (S.coqExtras || []).length < MAX_FOTOS_COQ - 1) S.coqExtras = [...(S.coqExtras || []), foto]; miniFotosCoq(); });
  ['#cq-local', '#cq-obs'].forEach((q) => $(q).addEventListener('input', guardar));
  ligarFoto('cq-foto', 'rascCoq', (foto) => { S.coqFoto = foto; const img = $('#cq-prev'); if (foto) { img.src = URL.createObjectURL(foto); img.style.display = ''; } else img.style.display = 'none'; });
}
async function gravarCoq() {
  const r = LS.get('rascCoq'); if (!r) return fecharFolha();
  if (!S.coqFoto) { alert('Tire a fotografia do coqueiro.'); return; }
  const c = { id: r.id, lat: r.lat, lon: r.lon, precisao_m: r.precisao_m, estado: $('#cq-est .chip.on')?.dataset.v || 'viva',
    local: $('#cq-local').value.trim() || null, observacao: $('#cq-obs').value.trim() || null, marcado_em: new Date().toISOString(),
    ...Object.fromEntries(SIMNAO_COQ.map(([k]) => [k, !!$(`#cq-sn .chip[data-k="${k}"]`)?.classList.contains('on')])) };
  try { await FOTOS.guardar('coq-' + c.id, S.coqFoto); } catch { S.fotosMem = { ...(S.fotosMem || {}), ['coq-' + c.id]: S.coqFoto }; }
  const extras = await guardarExtrasCoq(c.id, S.coqExtras); S.coqExtras = [];
  LS.set('filaCoq', [...filaCoq(), { fid: crypto.randomUUID(), op: 'gravar', c, foto: true, extras }]); LS.del('rascCoq'); if (c.local) LS.set('coqLocal', c.local);
  S.coqFoto = null; fecharFolha(); actSync(); desenharCoq();
  aviso(r.fraco ? `Coqueiro marcado com GPS fraco (±${c.precisao_m} m).` : `Coqueiro marcado (±${c.precisao_m} m).`, r.fraco ? 'info' : 'ok');
  sincronizar(true);
}
// v188 (01/11/2026, Valdo: "clicando nessa lista, ia me levar na localização… do coqueiro, com os dados do coqueiro"):
// lista dos coqueiros de um estado (ou com cachos/cocos, ou que precisam de tratamento), cada um com «Ver no mapa» e «Abrir a ficha»
const LISTAS_COQ = { viva: 'Coqueiros vivos', seca: 'Coqueiros secos', morta: 'Coqueiros mortos', retirado: 'Coqueiros retirados',
  prod: 'Coqueiros com cachos ou cocos', trat: 'Coqueiros que precisam de tratamento' };
function listaCoq(f) {
  const l = coqLista().filter((c) => (f === 'prod' ? c.estado !== 'retirado' && (c.cachos || c.cocos) : f === 'trat' ? c.estado !== 'retirado' && c.tratamento : c.estado === f))
    .sort((a, b) => (a.n || 1e9) - (b.n || 1e9) || (a.marcado_em < b.marcado_em ? -1 : 1));
  const linha = (c) => {
    const d = S.pos ? metros(S.pos, [c.lat, c.lon]) : null;
    const marcas = [c.tratamento ? '🩺 <span>Precisa de tratamento</span>' : '', c.cachos ? '🥥 <span>Tem cachos</span>' : '', c.cocos ? '🥥 <span>Tem cocos</span>' : ''].filter(Boolean).join(' · ');
    return `<div class="cartao cq-item"><div class="cq-cab">${svgPalmeira(COR_COQ[c.estado] || '#777', c.estado === 'retirado')}<b>${c.n ? 'Coqueiro nº ' + c.n : 'Coqueiro'}</b> <span>${TXT_COQ[c.estado] || esc(c.estado)}</span></div>
      <div class="pequeno">${c.local ? `<span class="sem-trad">${esc(c.local)}</span> · ` : ''}${fmtData(c.marcado_em.slice(0, 10))}${c.marcado_por_nome ? ` · <span class="sem-trad">${esc(c.marcado_por_nome)}</span>` : ''}${d != null ? ` · <span class="sem-trad">📏 ${Math.round(d)} m</span>` : ''}</div>
      ${marcas ? `<div class="pequeno">${marcas}</div>` : ''}${c.observacao ? `<div class="pequeno sem-trad">${esc(c.observacao)}</div>` : ''}
      <div class="chips"><button class="chip" onclick="irCoq('${esc(c.id)}')">📍 <span>Ver no mapa</span></button><button class="chip" onclick="verCoq('${esc(c.id)}')"><span>Abrir a ficha do coqueiro</span></button><button class="chip" onclick="navegarCoq('${esc(c.id)}')">🧭 <span>Navegar até ao coqueiro</span></button></div></div>`;
  };
  folha(`<h2>🥥 <span>${LISTAS_COQ[f]}</span> <span class="sem-trad">(${num(l.length)})</span></h2>
    ${l.length ? `<p class="pequeno">Toque em «Ver no mapa» para ir até ao coqueiro.</p>${l.map(linha).join('')}` : '<p>Sem coqueiros nesta lista.</p>'}
    <button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
}
let marcaIrCoq;
function irCoq(id) {
  const c = coqLista().find((x) => x.id === id); if (!c) return;
  fecharFolha();
  mapa.setView([c.lat, c.lon], 19, { animate: false });
  const cart = $('#coq'); if (cart && cart.style.display !== 'none') mapa.panBy([0, Math.round(cart.offsetHeight / 2)], { animate: false });
  if (marcaIrCoq) mapa.removeLayer(marcaIrCoq);
  marcaIrCoq = L.circleMarker([c.lat, c.lon], { radius: 18, color: '#1e5bd8', weight: 3, fill: false, interactive: false }).addTo(mapa);
  setTimeout(() => { if (marcaIrCoq) { mapa.removeLayer(marcaIrCoq); marcaIrCoq = null; } }, 8000);
  aviso(c.n ? `Coqueiro nº ${c.n}` : 'Coqueiro');
}
// ---------- Navegação até um coqueiro ou um campo, dentro da app ----------
// v191 (02/11/2026, Valdo: "navegar dentro do próprio aplicativo… cada vez que eu ando, aproximar-me e ele reduzir a distância").
// v193 (02/11/2026, Valdo: "não concordo é colocar a seta… a distância… não é uma linha recta"; escolheu "uma mistura do 3 e 4"
// — estradas e trilhos do OpenStreetMap com rede + trilhos das equipas sem rede, e o rasto de quem anda — "e deve ir
// actualizando os trilhos à medida que forem a aparecer novos trilhos"; também para os campos).
// O caminho é procurado numa rede feita com: os percursos GPS das equipas (RPC trilhos, sem nomes nem horas), os rastos de
// quem já navegou (gravar_trilho) e, com rede, o caminho a pé do OpenStreetMap (routing.openstreetmap.de, guardado no telefone
// e também usado depois sem rede). Onde não há trilho conhecido, o troço é em linha recta e aparece tracejado a laranja.
// O troço em linha recta custa NAV.fRecta vezes a distância na escolha do caminho: nas 7 deslocações com GPS completo
// (24/10–01/11) o caminho real foi 1,07–1,78 vezes a linha recta (mediana 1,15).
const NAV = { celula: 10, liga: 300, fRecta: 1.4, fora: 40, osmCada: 60000, rastoPasso: 10, rastoPrec: 30, maxOsm: 100 };
let trilhosMem = null, grafoNav = null, camadaNav = null;
async function lerTrilhos() {
  if (!trilhosMem) { try { trilhosMem = (await FOTOS.ler('trilhos2')) || {}; } catch { trilhosMem = {}; } }
  return trilhosMem;
}
async function guardarTrilhos() { grafoNav = null; try { await FOTOS.guardar('trilhos2', trilhosMem); } catch {} }
async function carregarTrilhos(forcar) {                  // com rede: só o que mudou desde a última vez
  if (!navigator.onLine || !sb) return;
  if (!LS.get('trilhosEm2')) { LS.del('trilhosEm'); LS.set('trilhosPedido', 0); try { FOTOS.apagar('trilhos'); } catch {} }
  const ped = LS.get('trilhosPedido') || 0;
  if (Date.now() - ped < (forcar ? 5 : 30) * 60000) return;
  LS.set('trilhosPedido', Date.now());
  const r = await sb.rpc('trilhos', { p_desde: LS.get('trilhosEm2') || null });
  if (r.error || !r.data || !r.data.fontes) return;
  const T = await lerTrilhos();
  for (const [k, v] of Object.entries(r.data.fontes)) { if (Array.isArray(v) && v.length) T[k] = v; else delete T[k]; }
  for (const k of Object.keys(T)) if (k[0] === 'l' && T['t' + k.slice(1)]) delete T[k];   // o meu rasto já chegou ao servidor
  LS.set('trilhosEm2', r.data.agora); await guardarTrilhos();
  if (S.nav) recalcularNav(false);
}
function grafo() {
  if (grafoNav) return grafoNav;
  const T = trilhosMem || {}, nos = new Map(), kx = 111320 * Math.cos(10.8 * Math.PI / 180), ky = 110540, c = NAV.celula;
  const no = (lon, lat) => {
    const k = Math.round(lon * kx / c) + ',' + Math.round(lat * ky / c);
    let n = nos.get(k); if (!n) { n = { k, slat: 0, slon: 0, m: 0, viz: new Map() }; nos.set(k, n); }
    n.slat += lat; n.slon += lon; n.m++; return n;
  };
  for (const [sid, linhas] of Object.entries(T)) for (const l of linhas || []) {
    let ant = null;
    for (const [lon, lat] of l) { const n = no(lon, lat); if (ant && ant !== n) { ant.viz.set(n.k, sid[0]); n.viz.set(ant.k, sid[0]); } ant = n; }
  }
  for (const n of nos.values()) { n.lat = n.slat / n.m; n.lon = n.slon / n.m; }
  for (const n of nos.values()) {                         // trilhos lado a lado (erro do GPS) ficam ligados
    const [x, y] = n.k.split(',').map(Number);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue; const m = nos.get((x + dx) + ',' + (y + dy));
      if (m && !n.viz.has(m.k)) { n.viz.set(m.k, 'j'); m.viz.set(n.k, 'j'); }
    }
  }
  grafoNav = { nos }; return grafoNav;
}
// caminho mais curto de «de» até «para» ([lat, lon]): troços por trilho/estrada e troços em linha recta
function rotaNav(de, para) {
  const G = grafo(), perto = (p) => { const r = []; for (const n of G.nos.values()) { const d = metros(p, [n.lat, n.lon]); if (d <= NAV.liga) r.push([n, d]); } return r; };
  const A = perto(de), B = new Map(perto(para).map(([n, d]) => [n.k, d]));
  const dist = new Map(), ant = new Map(), feito = new Set(), heap = [];
  const push = (k, d) => { heap.push([d, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const t = heap[0], u = heap.pop(); if (heap.length) { heap[0] = u; let i = 0; for (;;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return t; };
  const recta = metros(de, para) * NAV.fRecta;
  dist.set('B', recta); ant.set('B', 'A');
  for (const [n, d] of A) { const c = d * NAV.fRecta; if (c < (dist.get(n.k) ?? Infinity)) { dist.set(n.k, c); ant.set(n.k, 'A'); push(n.k, c); } }
  while (heap.length) {
    const [d, k] = pop(); if (feito.has(k)) continue; feito.add(k);
    if (d >= (dist.get('B') ?? Infinity)) break;
    const n = G.nos.get(k);
    if (B.has(k)) { const c = d + B.get(k) * NAV.fRecta; if (c < dist.get('B')) { dist.set('B', c); ant.set('B', k); } }
    for (const m of n.viz.keys()) {
      const v = G.nos.get(m), c = d + metros([n.lat, n.lon], [v.lat, v.lon]);
      if (c < (dist.get(m) ?? Infinity)) { dist.set(m, c); ant.set(m, k); push(m, c); }
    }
  }
  const ks = []; for (let k = 'B'; k !== 'A'; k = ant.get(k)) ks.unshift(k);
  const pts = [{ p: de, recta: false }];
  for (const k of ks) {
    const p = k === 'B' ? para : [G.nos.get(k).lat, G.nos.get(k).lon];
    const prev = pts[pts.length - 1].k;
    pts.push({ p, k, recta: prev === undefined || k === 'B' });   // de «de» ao 1.º nó e do último nó a «para»: linha recta
  }
  return linhaRota(pts);
}
function linhaRota(pts) {                                 // distâncias acumuladas ao longo do caminho
  let cum = 0, conhecido = 0, recta = 0;
  const L = pts.map((x, i) => { if (i) { const d = metros(pts[i - 1].p, x.p); cum += d; if (x.recta) recta += d; else conhecido += d; } return { p: x.p, recta: x.recta, c: cum }; });
  return { pts: L, total: cum, conhecido, recta };
}
// ponto do caminho mais perto de «p»: distância ao caminho e quanto falta a partir daí
function projectarRota(R, p) {
  const kx = 111320 * Math.cos(p[0] * Math.PI / 180), ky = 110540;
  let melhor = { d: Infinity, falta: R.total, i: 1, q: R.pts[0].p };
  for (let i = 1; i < R.pts.length; i++) {
    const a = R.pts[i - 1], b = R.pts[i];
    const ax = (a.p[1] - p[1]) * kx, ay = (a.p[0] - p[0]) * ky, bx = (b.p[1] - p[1]) * kx, by = (b.p[0] - p[0]) * ky;
    const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
    const t = l2 ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / l2)) : 0;
    const qx = ax + t * vx, qy = ay + t * vy, d = Math.hypot(qx, qy);
    if (d < melhor.d) melhor = { d, i, t, falta: R.total - (a.c + t * (b.c - a.c)), q: [p[0] + qy / ky, p[1] + qx / kx] };
  }
  return melhor;
}
async function caminhoOSM(de, para) {                     // caminho a pé do OpenStreetMap; fica guardado como trilho
  if (!navigator.onLine || window.DEMO) return false;
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
    const u = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${de[1].toFixed(6)},${de[0].toFixed(6)};${para[1].toFixed(6)},${para[0].toFixed(6)}?overview=full&geometries=geojson`;
    const j = await (await fetch(u, { signal: ctl.signal })).json(); clearTimeout(t);
    const g = j && j.code === 'Ok' && j.routes && j.routes[0] && j.routes[0].geometry && j.routes[0].geometry.coordinates;
    if (!g || g.length < 2) return false;
    const T = await lerTrilhos(), k = 'o' + Date.now().toString(36);
    T[k] = [g.map(([lo, la]) => [+lo.toFixed(6), +la.toFixed(6)])];
    const os = Object.keys(T).filter((x) => x[0] === 'o'); while (os.length > NAV.maxOsm) delete T[os.shift()];
    await guardarTrilhos(); return true;
  } catch { return false; }
}
const ROTULO_NAV = { coq: 'Coqueiro', campo: 'Campo' };
function alvoNav() {                                      // posição do destino agora (o campo pode ter mudado)
  const N = S.nav; if (!N) return null;
  if (N.tipo === 'coq') { const c = coqLista().find((x) => x.id === N.id); return c ? { alvo: [c.lat, c.lon], nome: c.n ? 'Coqueiro nº ' + c.n : 'Coqueiro' } : null; }
  if (N.tipo === 'ponto') return N.pt ? { alvo: [N.pt.lat, N.pt.lon], nome: N.pt.nome } : null;   // v211: campo fora do plano ou área de expansão
  const a = S.areas.find((x) => x.id === N.id); if (!a) return null;
  let alvo = a.latitude != null ? [a.latitude, a.longitude] : null;
  if (temPoligono(a) && S.pos) {                         // com limite: o canto do campo mais perto de quem vai
    let m = Infinity; for (const [lo, la] of a.poligono) { const d = metros(S.pos, [la, lo]); if (d < m) { m = d; alvo = [la, lo]; } }
  } else if (!alvo && temPoligono(a)) alvo = [a.poligono[0][1], a.poligono[0][0]];
  return alvo ? { alvo, nome: a.produtor || a.id, a } : null;
}
async function navegar(tipo, id) {
  fecharFolha();
  if (S.nav) await pararNav(true);
  if (S.regua) fecharRegua();
  if (S.modoPerc) fecharPercurso();
  if (S.rasto && S.rasto.origem === 'gravado') await pararGravarTrilho();
  S.nav = { tipo, id, andou: 0, chegou: false, arrastou: 0, osmEm: 0, osm: false, pt: tipo === 'ponto' ? S.navPt : null };
  iniciarRasto('nav');
  if (S.fix && Date.now() - S.fix.t < 20000) pontoRasto(S.fix.coords);
  const x = alvoNav(); if (!x) { S.nav = null; return; }
  if (tipo === 'coq') { $('#coq').style.display = 'none'; $('#cq-mostrar').style.display = 'none'; }
  $('#nav-cx').style.display = ''; mostrarSugFixa();
  $('#nv-tit').innerHTML = `🧭 <span>A caminho de</span> <span class="${tipo !== 'coq' ? 'sem-trad' : ''}">${esc(x.nome)}</span>${tipo === 'campo' ? ` <span class="pequeno sem-trad">${esc(x.a.id)}</span>` : tipo === 'ponto' && S.nav.pt?.cod ? ` <span class="pequeno sem-trad">${esc(S.nav.pt.cod)}</span>` : ''}`;
  $('#nv-ficha').onclick = () => (tipo === 'coq' ? verCoq(id) : tipo === 'ponto' ? fichaExpansao(S.nav?.pt?.exp) : abrirFicha(id));
  $('#nv-ficha').textContent = tipo === 'coq' ? 'Abrir a ficha do coqueiro' : tipo === 'ponto' ? 'Abrir a área de expansão' : 'Abrir a ficha do campo';
  if (!camadaNav) camadaNav = L.layerGroup(); camadaNav.addTo(mapa);
  mapa.on('dragstart', navArrastou);
  await lerTrilhos();
  recalcularNav(true);
  carregarTrilhos(true);
  if (S.pos) pedirOSM();
}
function navegarCoq(id) { navegar('coq', id); }
// v211 (07/11/2026, Valdo): navegar até um ponto que não é um campo da lista (campo fora do plano, área de expansão)
function navegarPonto(lat, lon, nome, cod, exp) {
  S.navPt = { lat: +lat, lon: +lon, nome, cod, exp }; fecharFolha(); mudar('mapa');
  setTimeout(() => { mapa.invalidateSize(); navegar('ponto', 'pt-' + lat + ',' + lon); }, 80);
}
// ---------- Áreas de expansão (v211, 07/11/2026, Valdo) ----------
// "É a área de expansão para 2027, vamos procurar engajar produtores dentro da área para termos uma espécie de bloco."
// Só técnico, supervisor, gestor e director (o servidor devolve [] aos outros). Mostra o limite, os hectares, a nota e os campos da base dentro.
// v265 (26/11/2026, Valdo: "Todos, menos os activistas"): as áreas de expansão vêem-se em todos os papéis menos o activista
const veExpansao = () => !!(S.perfil?.papel && S.perfil.papel !== 'activista');
async function carregarExpansao() {
  if (!veExpansao()) { S.expansao = []; LS.set('expansao', []); return; }
  const r = await sb.rpc('areas_expansao_lista'); if (r.error || !Array.isArray(r.data)) return;
  S.expansao = r.data; LS.set('expansao', S.expansao);
  try { const p = await sb.rpc('expansao_pontos'); if (!p.error && Array.isArray(p.data)) { S.expPontos = p.data; LS.set('expPontos', S.expPontos); } } catch {}   // v329
  if (typeof desenharMapa === 'function' && camada) desenharMapa();
}
const verExpansao = () => veExpansao() && !!(S.expansao || []).length;
const centroPol = (P) => { const ll = P.map(([x, y]) => [y, x]); return [ll.reduce((t, p) => t + p[0], 0) / ll.length, ll.reduce((t, p) => t + p[1], 0) / ll.length]; };
const haExp = (e) => ((+e.area_m2 || areaPontos(e.poligono)) / 10000).toLocaleString(LOC, { maximumFractionDigits: 1 });
function desenharExpansao() {
  const vx = () => verExpansao() && (regaOn() || ['campos', 'exp'].includes(verAct()));   // v289/v294 (Valdo, 30/11: «O "campos" é o geral, deve permitir ver tudo incluindo as areas de expansao»): sem rega, nas vistas «Campos» e «Áreas de expansão»
  const l = $('#leg-exp'); if (l) l.style.display = vx() ? '' : 'none';
  const lev = $('#leg-ev'); if (lev) lev.style.display = vx() && pontosExp().length ? '' : 'none';   // v329
  const l2 = $('#leg-exp2'); if (l2) l2.style.display = vx() && S.expansao.some((e) => (e.campos || []).some((c) => !c.activa && c.lat != null)) ? '' : 'none';
  if (expPts) expPts.clearLayers();
  if (!vx() || modoManut()) return;
  for (const e of soExpMapa() && expSel() ? [expSel()] : S.expansao) {   // v309: só a área escolhida
    if (!Array.isArray(e.poligono) || e.poligono.length < 3) continue;
    const clique = (ev) => { if (S.regua) { L.DomEvent.stopPropagation(ev); pontoRegua([ev.latlng.lat, ev.latlng.lng], e.nome); return; } fichaExpansao(e.id); };
    // v266 (26/11/2026, Valdo: "Quero poder clicar nos campos dentro do poligono de expansao… sem me abrir a area grande"): o limite não
    // responde ao toque (o toque vai para o campo que está por baixo); a ficha da área abre-se pela etiqueta
    // v295: também na vista «Áreas de expansão» há campos por baixo (os que caem dentro): o limite não responde ao toque
    const est = estExp(e), cor = EST_EXP[est].cor, desc = est === 'descartada';   // v311: cor pelo estado; descartada fica apagada
    // v312 (01/12/2026, Valdo: «o verde… fica perdido na vegetação» no satélite): prioritária a amarelo, com um contorno escuro por baixo
    if (est === 'prioritaria') L.polygon(e.poligono.map(([x, y]) => [y, x]), { color: '#212121', weight: 6, opacity: S.modoPerc ? .4 : .75, fill: false, interactive: false }).addTo(camada);
    L.polygon(e.poligono.map(([x, y]) => [y, x]), { color: cor, weight: desc ? 2 : est === 'prioritaria' ? 3.5 : 3, dashArray: '10 6', opacity: S.modoPerc || desc ? .5 : .95, fillColor: cor, fillOpacity: desc ? .03 : soExpMapa() ? .12 : .05, interactive: false }).addTo(camada);
    const u = e.ultimo || {};                               // v311: limites medidos na última avaliação (parte limpa a verde, área total a tracejado)
    if (Array.isArray(u.poligono_total) && u.poligono_total.length > 2) L.polygon(u.poligono_total.map(([x, y]) => [y, x]), { color: '#4a148c', weight: 2, dashArray: '4 4', fill: false, opacity: .9, interactive: false }).addTo(camada);
    if (Array.isArray(u.poligono_limpo) && u.poligono_limpo.length > 2) L.polygon(u.poligono_limpo.map(([x, y]) => [y, x]), { color: '#1b5e20', weight: 2, fillColor: '#43a047', fillOpacity: .3, opacity: .95, interactive: false }).addTo(camada);
    // os campos dentro da área que não estão no mapa (fora do plano de rega, ou de outra lista) ficam como pontos cinzentos que abrem uma ficha curta;
    // v267: só com o mapa aproximado (zoom ≥ ZOOM_EXP_PTS), para não encher a área de pontos
    for (const c of e.campos || []) {
      if (c.lat == null || S.areas.some((a) => a.id === c.id)) continue;
      L.circleMarker([+c.lat, +c.lon], { radius: 6, color: '#fff', weight: 1.5, fillColor: c.nao_existe ? '#bdbdbd' : '#757575', fillOpacity: .9 })
        .on('click', (ev) => { if (S.regua) { L.DomEvent.stopPropagation(ev); pontoRegua([+c.lat, +c.lon], c.produtor || c.id); return; } L.DomEvent.stopPropagation(ev); fichaCampoExp(e.id, c.id); }).addTo(expPts);
    }
    desenharPontosExp(e);                                    // v329: trabalho registado e avaliações (pontos com GPS)
    L.marker(centroPol(e.poligono), { icon: L.divIcon({ className: '', html: `<span class="ic-exp ic-${estExp(e)}">${estExp(e) !== 'avaliacao' ? EST_EXP[estExp(e)].ic + ' ' : ''}<span>${esc(e.nome)}</span> · ${haExp(e)} ha</span>`, iconSize: null, iconAnchor: [0, 0] }) })
      .on('click', clique).addTo(camada);
  }
  zoomExpPts();
}
function verExpNoMapa(id) {
  const e = (S.expansao || []).find((x) => x.id === id); if (!e) return;
  fecharFolha(); mudar('mapa'); setTimeout(() => { mapa.invalidateSize(); mapa.fitBounds(e.poligono.map(([x, y]) => [y, x]), { padding: [40, 40] }); }, 80);
}
// v337: enquadra o ponto registado fora e a borda da área onde devia estar (a linha tracejada liga os dois)
function verDistPontoExp(id) {
  const p = pontosExp().find((x) => x.id === id), e = p && (S.expansao || []).find((x) => x.id === p.area_id); if (!e) return;
  const bd = bordaMaisPerto(+p.lat, +p.lon, e.poligono); if (!bd) return;
  fecharFolha(); mudar('mapa');
  setTimeout(() => { mapa.invalidateSize(); mapa.fitBounds(L.latLngBounds([[+p.lat, +p.lon], bd]).pad(0.25), { maxZoom: 18 }); }, 80);
}
function verPontoNoMapa(lat, lon) { fecharFolha(); mudar('mapa'); setTimeout(() => { mapa.invalidateSize(); mapa.setView([+lat, +lon], 18); }, 80); }
function navegarExpansao(id) {
  const e = (S.expansao || []).find((x) => x.id === id); if (!e) return;
  let alvo = centroPol(e.poligono);                           // o canto da área mais perto de quem vai (como nos campos)
  if (S.pos) { let m = Infinity; for (const [lo, la] of e.poligono) { const d = metros(S.pos, [la, lo]); if (d < m) { m = d; alvo = [la, lo]; } } }
  navegarPonto(alvo[0], alvo[1], e.nome, null, e.id);
}
const haTxt = (m2) => (m2 / 1e4).toLocaleString(LOC, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
function linhaCampoExp(e, c) {
    const noTel = S.areas.some((a) => a.id === c.id), cod = c.pr ? `${c.pr}-${c.area_n}` : c.id;
    return `<div class="item" style="display:block"><div class="nome sem-trad">${esc(c.produtor || '')}</div>${tagEstavaRega(c) ? `<div class="it-tags" style="margin:2px 0 0">${tagEstavaRega(c)}</div>` : ''}
      <div class="sub"><span class="sem-trad">${esc(cod)}</span> · ${num(c.vivas || 0)} <span>vivas de</span> ${num(c.instaladas || 0)} <span>plantadas</span>${c.area_m2 != null ? ` · ${haTxt(c.area_m2)} ha` : ' · <span>sem área medida</span>'}${regaOn() ? (c.activa ? ` · <span>activista</span> <span class="sem-trad">${esc(c.activista || '—')}</span>` : c.nao_existe ? ' · <span>retirado: o campo não existe</span>' : ' · <span>fora do plano de rega</span>')
        : (c.nao_existe ? ' · <span>retirado: o campo não existe</span>' : c.activista ? ` · <span>activista</span> <span class="sem-trad">${esc(c.activista)}</span>` : ' · <span>sem activista</span>')}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${noTel ? `<button class="chip" onclick="abrirFicha('${esc(c.id)}')">Abrir a ficha</button>` : ''}
      <button class="chip" onclick="verPontoNoMapa(${+c.lat}, ${+c.lon})">📍 Ver no mapa</button>
      <button class="chip" onclick="navegarPonto(${+c.lat}, ${+c.lon}, '${esc(String(c.produtor || '').replace(/'/g, ''))}', '${esc(cod)}', '${esc(e.id)}')">🧭 Navegar</button></div></div>`;
}
// v266 (Valdo: "coloca tambem a area, nao apenas o numero de campos"): área de cada grupo de campos (só os que têm área)
function areaGrupo(L) {
  if (!L.length) return '';
  const m = L.filter((c) => c.area_m2 != null), sem = L.length - m.length;
  return ` · ${haTxt(m.reduce((t, c) => t + (+c.area_m2 || 0), 0))} ha${sem ? ` <span class="pequeno" style="font-weight:400">(${sem} <span>sem área medida</span>)</span>` : ''}`;
}
// v297 (30/11/2026, Valdo: "na ficha de campo coloca uma designacao para se saber quais estavam e quais nao estavam" na rega):
// com a rega desligada, etiqueta na ficha pela coluna areas.na_rega (campos na rega a 29/11)
function tagEstavaRega(a) {
  if (regaOn() || !a || a.na_rega == null) return '';
  return a.na_rega ? '<span class="tag t-estava">💧 <span>Estava na rega</span></span>' : '<span class="tag t-naoestava"><span>Não estava na rega</span></span>';
}
function fichaCampoExp(eid, cid) {
  const e = (S.expansao || []).find((x) => x.id === eid), c = e && (e.campos || []).find((x) => x.id === cid); if (!c) return;
  folha(`<h2>📍 <span>Campo dentro da</span> <span>${esc(e.nome)}</span></h2>${linhaCampoExp(e, c)}
    <div class="chips"><button class="chip" onclick="fichaExpansao('${esc(e.id)}')"><span>Ver a área de expansão</span></button></div>
    <button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
}
// v266 (Valdo: "descontar a area dos campos que estao dentro do poligono de expansao para termos a area que ainda nao foi plantada"):
// área dos campos com área (medida na app, senão a do limite do campo), sem os campos que não existem; por plantar = área − essa soma
function areaPorPlantar(e) {
  const C = (e.campos || []).filter((c) => !c.nao_existe), med = C.filter((c) => c.area_m2 != null), soma = med.reduce((t, c) => t + (+c.area_m2 || 0), 0);
  return { n: C.length, med: med.length, sem: C.length - med.length, soma, resta: Math.max(0, (+e.area_m2 || areaPontos(e.poligono) || 0) - soma) };
}
function fichaExpansao(id) {
  const e = (S.expansao || []).find((x) => x.id === id); if (!e) return;
  // v296 (30/11/2026, Valdo: "Não se pode dizer na rega quando a rega já está desligada. Dizer que estavam na rega, sim."):
  // com a rega desligada todos os campos estão activos; separam-se pelos que estavam na rega (areas.na_rega, 29/11) e os outros
  const C = e.campos || [], rg = regaOn(), estava = (c) => (rg || c.na_rega == null ? c.activa : c.na_rega),
    naRega = C.filter(estava), fora = C.filter((c) => !estava(c)), linha = (c) => linhaCampoExp(e, c), ap = areaPorPlantar(e);
  folha(`<h2><span>${esc(e.nome)}</span></h2>
    ${cartaoEstadoExp(e)}${cartaoAvalExp(e)}${cartaoEvidExp(e)}
    <div class="cartao"><div class="lin"><span>Comunidade</span><b class="sem-trad">${esc(e.comunidade || '—')}</b></div>
    <div class="lin"><span>Área</span><b>${haExp(e)} ha</b></div>
    <div class="lin"><span>Campos da base dentro da área</span><b>${C.length}</b></div>
    <div class="lin" id="exp-plantada"><span>Área dos campos com área conhecida</span><b>${haTxt(ap.soma)} ha (${ap.med} <span>de</span> ${ap.n} <span>campos</span>)</b></div>
    <div class="lin" id="exp-resta"><span>Área ainda por plantar</span><b>${ap.sem ? '<span>no máximo</span> ' : ''}${haTxt(ap.resta)} ha</b></div>
    ${ap.sem ? `<p class="pequeno" style="margin:4px 0 0">${ap.sem} <span>${rg ? 'campos dentro da área ainda não têm a área medida: a área por plantar é menor do que esta. Os que estão na rega podem ser medidos na ficha do campo («📐 Medir a área»).' : 'campos dentro da área ainda não têm a área medida: a área por plantar é menor do que esta. Podem ser medidos na ficha do campo («📐 Medir a área»).'}</span></p>` : ''}
    ${e.nota ? `<p class="pequeno sem-trad" style="margin:8px 0 0">${esc(e.nota)}</p>` : ''}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><button class="btn sec" style="margin:0;flex:1" onclick="verExpNoMapa('${esc(e.id)}')">📍 Ver a área no mapa</button>
    <button class="btn sec" style="margin:0;flex:1" onclick="navegarExpansao('${esc(e.id)}')">🧭 Navegar até à área</button></div>
    <h3 style="font-size:15px;margin:12px 0 4px" id="exp-h-rega"><span>${rg ? 'Na rega' : 'Estavam na rega'}</span> (${naRega.length})${areaGrupo(naRega)}</h3>${naRega.length ? naRega.map(linha).join('') : '<p class="pequeno">Nenhum.</p>'}
    <h3 style="font-size:15px;margin:12px 0 4px" id="exp-h-fora"><span>${rg ? 'Fora do plano de rega' : 'Não estavam na rega'}</span> (${fora.length})${areaGrupo(fora.filter((c) => !c.nao_existe))}</h3>${fora.length ? fora.map(linha).join('') : '<p class="pequeno">Nenhum.</p>'}
    <p class="pequeno">Só entram os campos da base com coordenada dentro do limite. Os produtores sem campo na base não aparecem.</p>
    ${souGestorPrincipal() ? `<button class="btn aviso" id="exp-ret" onclick="ecraRetirarExp('${esc(e.id)}')">🗑 Retirar esta área de expansão</button>` : ''}
    <button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
  registosExpFicha(e.id);
}
// v310 (01/12/2026, Valdo: «coloca um botao para eu retirar as areas de expansao que eu quiser retirar»): só o gestor principal;
// a área sai para todos (não se apaga: fica com quem, quando e porquê) e pode voltar com «Repor». Precisa de rede.
async function ecraRetirarExp(pre) {
  if (!souGestorPrincipal()) return;
  const L = [...(S.expansao || [])].sort((a, b) => nomeCurtoExp(a).localeCompare(nomeCurtoExp(b), 'pt', { sensitivity: 'base' }));
  folha(`<h2>Retirar áreas de expansão</h2>
    <p class="pequeno">Escolha as áreas que quer retirar. Saem do mapa e das listas para todos. Não se apagam: podem voltar em «Áreas retiradas», mais abaixo.</p>
    <div class="cartao" id="rx-lista">${L.length ? L.map((e) => `<label class="rx-i" style="display:flex;gap:10px;align-items:flex-start;margin:6px 0"><input type="checkbox" value="${esc(e.id)}"${e.id === pre ? ' checked' : ''} style="width:auto;margin-top:3px">
      <span><b><span class="sem-trad">${esc(nomeCurtoExp(e))}</span></b><br><small><span class="sem-trad">${esc(e.comunidade || '')}</span>${e.comunidade ? ' · ' : ''}${haExp(e)} ha · ${(e.campos || []).length} <span>campos dentro</span></small></span></label>`).join('') : '<p class="pequeno">Não há áreas de expansão no mapa.</p>'}</div>
    <label>Motivo (obrigatório)<textarea id="rx-mot" rows="2" placeholder="Ex.: área repetida; área que já não vai ser avaliada"></textarea></label>
    <div id="rx-msg"></div>
    <button class="btn aviso" id="rx-ok">🗑 Retirar as áreas escolhidas</button>
    <h3 style="font-size:15px;margin:14px 0 4px">Áreas retiradas</h3><div id="rx-ret"><p class="pequeno">A carregar…</p></div>
    <button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
  $('#rx-ok').onclick = async () => {
    const ids = [...document.querySelectorAll('#rx-lista input:checked')].map((i) => i.value), mot = $('#rx-mot').value.trim(), m = $('#rx-msg');
    if (!ids.length) return (m.innerHTML = '<div class="msg erro">Escolha pelo menos uma área.</div>');
    if (mot.length < 3) return (m.innerHTML = '<div class="msg erro">Escreva o motivo.</div>');
    if (!navigator.onLine) return (m.innerHTML = '<div class="msg erro">Sem rede. Tente de novo quando tiver rede.</div>');
    if (!confirm(ids.length === 1 ? 'Retirar esta área de expansão?' : `Retirar ${ids.length} áreas de expansão?`)) return;
    const b = $('#rx-ok'); b.disabled = true;
    const r = await sb.rpc('retirar_areas_expansao', { p_ids: ids, p_motivo: mot });
    b.disabled = false;
    if (r.error) return (m.innerHTML = `<div class="msg erro">${semRede(r.error) ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : esc(r.error.message)}</div>`);
    const fora = new Set(ids);
    S.expansao = (S.expansao || []).filter((e) => !fora.has(e.id)); LS.set('expansao', S.expansao);
    if (fora.has(S.expSel ?? LS.get('expSel', ''))) { S.expSel = ''; LS.set('expSel', ''); }
    desenharMapa(); desenharLista();
    aviso(ids.length === 1 ? 'Área de expansão retirada.' : `${ids.length} áreas de expansão retiradas.`);
    ecraRetirarExp();
  };
  const r = await sb.rpc('areas_expansao_retiradas'), d = $('#rx-ret'); if (!d) return;
  if (r.error || !Array.isArray(r.data)) return (d.innerHTML = '<p class="pequeno">Sem rede: as áreas retiradas aparecem quando houver rede.</p>');
  d.innerHTML = r.data.length ? r.data.map((e) => `<div class="cartao" style="margin:6px 0"><b><span class="sem-trad">${esc(nomeCurtoExp(e))}</span></b>
    <div class="pequeno"><span>Retirada a</span> ${fmtData(e.removida_em)} · <span class="sem-trad">${esc(e.por || '—')}</span></div>
    <div class="pequeno"><span>Motivo:</span> <span class="sem-trad">${esc(e.motivo || '—')}</span></div>
    <button class="btn sec rx-rep" style="margin:6px 0 0" data-id="${esc(e.id)}">↩️ Repor</button></div>`).join('') : '<p class="pequeno">Nenhuma área retirada.</p>';
  d.querySelectorAll('.rx-rep').forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    const x = await sb.rpc('repor_area_expansao', { p_id: b.dataset.id });
    if (x.error) { b.disabled = false; return aviso(semRede(x.error) ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : x.error.message, 'erro'); }
    await carregarExpansao(); desenharLista();
    aviso('Área de expansão reposta.');
    ecraRetirarExp();
  }));
}
// ---------- v311 (01/12/2026, Valdo, depois da reunião «Revisão das áreas de expansão de plantio») ----------
// 1) Estado de cada área: Em avaliação / Prioritária / Em espera (condição) / Descartada. Só o gestor muda (com rede). As descartadas
//    ficam a cinzento no mapa («Coloca só apagada»): não se perdem e podem voltar.
// 2) Avaliação no campo («criar uns botões… a meter-lhes informação direta, em vez de… escrever no WhatsApp»): limpeza, água, dono,
//    o que falta e prazo, outras informações, até 4 fotografias pequenas (1024 px, JPEG 60 %). Valdo (18:16): «se uma parte está limpa e a
//    outra não, é importante medir as duas… Não fica apenas discurso»: mede-se a parte limpa e a área total andando pela borda (como a
//    medição dos campos). Técnico, supervisor e gestor; funciona sem rede (fila filaExp; fotografias no telefone exp-<id>-<n>).
const EST_EXP = { avaliacao: { ic: '🔎', t: 'Em avaliação', cor: '#ad1457' }, prioritaria: { ic: '⭐', t: 'Prioritária', cor: '#ffd600' },
  espera: { ic: '⏳', t: 'Em espera', cor: '#ef8f00' }, descartada: { ic: '✕', t: 'Descartada', cor: '#9e9e9e' } };
const estExp = (e) => (EST_EXP[e?.estado] ? e.estado : 'avaliacao');
const podeEstadoExp = () => S.perfil?.papel === 'gestor' && !S.perfil?.so_teste;
const podeRegExp = () => ['tecnico', 'supervisor', 'gestor'].includes(S.perfil?.papel) && !S.perfil?.so_teste;
const MAX_FOTOS_EXP = 4;
const LIMPEZA_EXP = [['limpa', 'Está limpa'], ['parcial', 'Só uma parte está limpa'], ['por_limpar', 'Está por limpar']];
const GARANTE_EXP = [['sim', 'Sim'], ['nao', 'Não'], ['nao_sabe', 'Não sabe']];
const AGUA_EXP = [['furo', 'Furo'], ['poco', 'Poço'], ['linha_agua', 'Linha de água / baixa'], ['tanque', 'Tanque'], ['nenhuma', 'Não há água'], ['outra', 'Outra']];
const AGUA_QUEM_EXP = [['dono', 'O dono da área'], ['projecto', 'O projecto'], ['por_decidir', 'Ainda não se sabe']];   // v312 (Valdo: a pergunta «Quem faz ou paga a água?» não tinha nexo)
const DONO_EXP = [['engajado', 'Engajado'], ['interessado', 'Interessado'], ['por_contactar', 'Por contactar'], ['nao_interessado', 'Não interessado'], ['sem_dono', 'Sem dono ou dono desconhecido'], ['varios', 'Vários produtores dentro da área']];   // v330
const txtOp = (L, v) => (L.find((x) => x[0] === v) || [null, v || '—'])[1];
const haM2 = (m2) => (m2 / 1e4).toLocaleString(LOC, { maximumFractionDigits: 2 });
function cartaoEstadoExp(e) {
  const k = estExp(e), x = EST_EXP[k];
  return `<div class="cartao" id="exp-estado" style="border-left:5px solid ${x.cor}"><div class="lin"><span>Estado</span><b>${x.ic} <span>${x.t}</span></b></div>
    ${e.estado_condicao ? `<p class="pequeno" style="margin:4px 0 0"><span>${k === 'espera' ? 'Condição:' : k === 'descartada' ? 'Motivo:' : 'Nota:'}</span> <span class="sem-trad">${esc(e.estado_condicao)}</span></p>` : ''}
    ${e.estado_em ? `<p class="pequeno" style="margin:2px 0 0">${fmtData(e.estado_em)}${e.estado_por ? ` · <span class="sem-trad">${esc(e.estado_por)}</span>` : ''}</p>` : ''}
    ${podeEstadoExp() ? `<button class="chip" id="exp-mudar-estado" style="margin-top:6px" onclick="ecraEstadoExp('${esc(e.id)}')">Mudar o estado</button>` : ''}</div>`;
}
function resumoRegExp(r) {
  const L = [];
  L.push(`<div class="lin"><span>Limpeza</span><b><span>${txtOp(LIMPEZA_EXP, r.limpeza)}</span>${r.limpeza !== 'limpa' && r.limpeza_garantida ? ` · <span>o dono garante limpar:</span> <span>${txtOp(GARANTE_EXP, r.limpeza_garantida)}</span>` : ''}</b></div>`);
  if (r.area_limpa_m2 != null || r.ha_limpos != null) L.push(`<div class="lin"><span>Parte limpa</span><b>${r.area_limpa_m2 != null ? `${haM2(r.area_limpa_m2)} ha <span>(medida)</span>` : `${num(r.ha_limpos)} ha <span>(estimativa)</span>`}</b></div>`);
  if (r.area_total_m2 != null || r.ha_possiveis != null) L.push(`<div class="lin"><span>Área total</span><b>${r.area_total_m2 != null ? `${haM2(r.area_total_m2)} ha <span>(medida)</span>` : `${num(r.ha_possiveis)} ha <span>(estimativa)</span>`}</b></div>`);
  L.push(`<div class="lin"><span>Água</span><b><span>${txtOp(AGUA_EXP, r.agua)}</span>${r.agua_quem ? ` · <span>furo ou poço a cargo de:</span> <span>${txtOp(AGUA_QUEM_EXP, r.agua_quem)}</span>` : ''}${r.agua_prazo ? ` · <span>pronto até</span> ${fmtData(r.agua_prazo)}` : ''}</b></div>`);
  if (r.agua_obs) L.push(`<p class="pequeno sem-trad" style="margin:2px 0">${esc(r.agua_obs)}</p>`);
  if (r.dono || r.dono_situacao) L.push(`<div class="lin"><span>Dono</span><b><span class="sem-trad">${esc(r.dono || '—')}</span>${r.dono_situacao ? ` · <span>${txtOp(DONO_EXP, r.dono_situacao)}</span>` : ''}</b></div>`);
  if (r.falta || r.prazo) L.push(`<div class="lin"><span>O que falta fazer</span><b><span class="sem-trad">${esc(r.falta || '—')}</span>${r.prazo ? ` · <span>até</span> ${fmtData(r.prazo)}` : ''}</b></div>`);
  if (r.notas) L.push(`<p class="pequeno" style="margin:4px 0 0"><span>Outras informações:</span> <span class="sem-trad">${esc(r.notas)}</span></p>`);
  const F = (r.fotos || []).filter((c) => fotoVisivel(c));
  if (F.length) L.push(`<div class="chips" style="margin-top:4px">${F.map((c, i) => `<button class="chip" onclick="verFoto('rega-fotos','${esc(c)}','📷 ${i + 1}')">📷 ${i + 1}</button>`).join('')}</div>`);
  return L.join('');
}
function cartaoAvalExp(e) {
  const u = e.ultimo, n = +e.n_registos || 0, loc = LS.get('filaExp', []).filter((x) => x.area_id === e.id);
  return `<div class="cartao" id="exp-aval"><h3 style="font-size:15px;margin:0 0 4px">📋 Avaliação no campo</h3>
    ${u ? `<p class="pequeno" style="margin:0 0 4px"><span>Última:</span> ${fmtData(u.feito_em)} · <span class="sem-trad">${esc(u.quem || '—')}</span>${n > 1 ? ` · ${n} <span>avaliações</span>` : ''}</p>${resumoRegExp(u)}`
      : '<p class="pequeno" style="margin:0">Ainda sem avaliação registada na app.</p>'}
    ${loc.length ? `<p class="pequeno" style="margin:6px 0 0">📱 ${loc.length} <span>avaliação(ões) no telefone, por enviar.</span></p>` : ''}
    ${podeRegExp() ? `<button class="btn" id="exp-reg" style="margin:8px 0 0" onclick="ecraRegExp('${esc(e.id)}')">➕ Registar a avaliação</button>` : ''}
    <div id="exp-regs"></div></div>`;
}
// histórico (avaliações anteriores) carregado depois de abrir a ficha
async function registosExpFicha(eid) {
  if (!navigator.onLine) return;
  let L = []; try { const r = await sb.rpc('registos_expansao', { p_area: eid }); if (!r.error && Array.isArray(r.data)) L = r.data; } catch {}
  const d = $('#exp-regs'); if (!d || L.length < 1) return;
  d.innerHTML = `<details style="margin-top:8px"><summary class="pequeno"><span>Ver todas as avaliações</span> (${L.length})</summary>${L.map((r) => `<div style="border-top:1px solid var(--linha,#e5e5e5);padding:6px 0">
    <p class="pequeno" style="margin:0 0 2px"><b>${fmtData(r.feito_em)}</b> · <span class="sem-trad">${esc(r.quem || '—')}</span></p>${resumoRegExp(r)}
    ${r.meu || podeEstadoExp() ? `<button class="chip exp-rem" data-id="${esc(r.id)}" style="margin-top:4px">Remover (engano)</button>` : ''}</div>`).join('')}</details>`;
  d.querySelectorAll('.exp-rem').forEach((b) => (b.onclick = async () => {
    if (!confirm('Remover esta avaliação (registo feito por engano)?')) return;
    const x = await sb.rpc('remover_registo_expansao', { p_id: b.dataset.id });
    if (x.error) return aviso(semRede(x.error) ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : x.error.message, 'erro');
    aviso('Avaliação removida.', 'ok'); await carregarExpansao(); fichaExpansao(eid);
  }));
}
function ecraEstadoExp(eid) {
  const e = (S.expansao || []).find((x) => x.id === eid); if (!e || !podeEstadoExp()) return;
  let est = estExp(e);
  folha(`<h2>Estado da área de expansão</h2><p class="pequeno sem-trad">${esc(e.nome)}</p>
    ${escolha('ex-est', Object.entries(EST_EXP).map(([k, x]) => [k, `${x.ic} ${x.t}`]))}
    <label id="ex-cond-l">Nota (opcional)</label><textarea id="ex-cond" rows="2"></textarea>
    <p class="pequeno">As áreas descartadas ficam a cinzento no mapa e no fim da lista. Podem voltar a qualquer estado.</p>
    <div id="ex-msg"></div>
    <button class="btn" id="ex-ok">Gravar</button><button class="btn sec" onclick="fichaExpansao('${esc(eid)}')">Cancelar</button>`);
  if (e.estado_condicao) $('#ex-cond').value = e.estado_condicao;
  const rot = () => { $('#ex-cond-l').textContent = est === 'espera' ? 'Condição (obrigatória)' : est === 'descartada' ? 'Motivo (obrigatório)' : 'Nota (opcional)';
    $('#ex-cond').placeholder = est === 'espera' ? 'Ex.: entra se a área estiver limpa até Janeiro' : est === 'descartada' ? 'Ex.: o dono não tem condições de limpar' : ''; };
  document.querySelectorAll('#ex-est .chip').forEach((b) => { b.classList.toggle('on', b.dataset.v === est); b.onclick = () => {
    est = b.dataset.v; document.querySelectorAll('#ex-est .chip').forEach((x) => x.classList.toggle('on', x === b)); rot(); }; });
  rot();
  $('#ex-ok').onclick = async () => {
    const c = $('#ex-cond').value.trim(), m = $('#ex-msg');
    if ((est === 'espera' || est === 'descartada') && c.length < 3) return (m.innerHTML = `<div class="msg erro">${est === 'espera' ? 'Escreva a condição.' : 'Escreva o motivo.'}</div>`);
    if (!navigator.onLine) return (m.innerHTML = '<div class="msg erro">Sem rede. Tente de novo quando tiver rede.</div>');
    const b = $('#ex-ok'); b.disabled = true;
    const r = await sb.rpc('definir_estado_expansao', { p_id: eid, p_estado: est, p_condicao: c || null });
    b.disabled = false;
    if (r.error) return (m.innerHTML = `<div class="msg erro">${semRede(r.error) ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : esc(r.error.message)}</div>`);
    Object.assign(e, { estado: est, estado_condicao: c || null, estado_em: new Date().toISOString(), estado_por: S.perfil?.nome });
    LS.set('expansao', S.expansao); desenharMapa(); desenharLista();
    aviso('Estado da área gravado.', 'ok'); fichaExpansao(eid);
  };
}
// formulário da avaliação; o rascunho fica no telefone (rascExp) para voltar depois de medir ou se o Android fechar o Chrome na câmara
function areaMedirExp(id) {
  const [, eid, parte] = id.split(':'), e = (S.expansao || []).find((x) => x.id === eid); if (!e) return null;
  return { id, exp: true, produtor: `${parte === 'limpa' ? 'parte limpa' : 'área total'} · ${nomeCurtoExp(e)}` };
}
function medirExp(eid, parte) {
  guardarRascExp(eid);
  if (rascLer('rascMedir')?.area_id !== `expm:${eid}:${parte}`) LS.del('rascMedir');
  ecraMedir(`expm:${eid}:${parte}`);
}
// v338 (05/12/2026, Valdo: «Sim, faz as 2»): a medição da avaliação cai em cima de campos já carregados? (amostra de pontos dentro da medição)
function camposSobMedicao(P) {
  const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), N = 24, pts = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = x0 + ((i + 0.5) * (x1 - x0)) / N, y = y0 + ((j + 0.5) * (y1 - y0)) / N; if (dentroPoligono(y, x, P)) pts.push([x, y]); }
  if (!pts.length) return { pct: 0, campos: [] };
  const cob = new Array(pts.length).fill(false), campos = [];
  for (const a of S.areas || []) {
    if (!temPoligono(a)) continue;
    const ax = a.poligono.map((p) => p[0]), ay = a.poligono.map((p) => p[1]);
    if (Math.max(...ax) < x0 || Math.min(...ax) > x1 || Math.max(...ay) < y0 || Math.min(...ay) > y1) continue;
    let k = 0; pts.forEach(([x, y], i) => { if (dentroPoligono(y, x, a.poligono)) { k++; cob[i] = true; } });
    if (k / pts.length >= 0.1) campos.push({ a, pct: k / pts.length });
  }
  return { pct: cob.filter(Boolean).length / pts.length, campos: campos.sort((u, v) => v.pct - u.pct) };
}
function gravarMedicaoExp(M, P, forcar) {
  const [, eid, parte] = M.id.split(':'), r = rascLer('rascExp') || { perfil: S.perfil?.id, eid };
  if (!forcar) { const sob = camposSobMedicao(P);
    if (sob.pct >= 0.5 && sob.campos.length) {
      S._medExp = { M, P };
      folha(`<h2>⚠️ Este terreno já é um campo</h2>
        <div class="msg erro" id="mx-sob"><span>Esta medição cai em cima de campos que já estão na app, com o limite medido no NAVUNA ou trazido de lá.</span> <span>A área dos campos dos produtores mede-se no NAVUNA: na avaliação da área de expansão só se mede o terreno que ainda não é campo.</span></div>
        <div class="cartao">${sob.campos.slice(0, 5).map((c) => `<div class="lin"><span class="sem-trad">${esc(c.a.produtor || '')} · ${esc(c.a.id)}</span><b>${Math.round(c.pct * 100)} %</b></div>`).join('')}
        <p class="pequeno" style="margin:4px 0 0">Percentagem da medição que fica dentro de cada campo.</p></div>
        <button class="btn" id="mx-nao">Não gravar esta medição</button><button class="btn sec" id="mx-sim">Gravar mesmo assim</button>`);
      $('#mx-nao').onclick = () => { LS.del('rascMedir'); S.medir = null; S._medExp = null; ecraRegExp(eid, rascLer('rascExp') || r); $('#rx2-msg').innerHTML = '<div class="msg info">A medição não foi gravada.</div>'; };
      $('#mx-sim').onclick = () => { const x = S._medExp; S._medExp = null; if (x) gravarMedicaoExp(x.M, x.P, true); };
      return;
    } }
  const med = { ...(r.med || {}), [parte]: { pts: P, m2: Math.round(areaPontos(P) * 10) / 10, prec: M.melhor || null } };
  rascGuardar('rascExp', { perfil: S.perfil?.id, eid, med });
  LS.del('rascMedir'); S.medir = null;
  ecraRegExp(eid, rascLer('rascExp'));
  $('#rx2-msg').innerHTML = `<div class="msg ok">${parte === 'limpa' ? 'Parte limpa medida' : 'Área total medida'}: ${textoArea(med[parte].m2)}.</div>`;
}
const vEsc = (id) => document.querySelector(`#${id} .chip.on`)?.dataset.v || '';
function guardarRascExp(eid) {
  if (!$('#rx2-falta')) return;
  rascGuardar('rascExp', { perfil: S.perfil?.id, eid, limpeza: vEsc('rx2-limp'), garante: vEsc('rx2-gar'), agua: vEsc('rx2-agua'), aguaQuem: vEsc('rx2-aquem'),
    donoSit: vEsc('rx2-dsit'), haL: $('#rx2-hal').value, haT: $('#rx2-hat').value, aguaPrazo: $('#rx2-apz').value, aguaObs: $('#rx2-aobs').value,
    dono: $('#rx2-dono').value, falta: $('#rx2-falta').value, prazo: $('#rx2-prazo').value, notas: $('#rx2-notas').value, nfotos: (S.expFotos || []).length });
}
function ecraRegExp(eid, r) {
  const e = (S.expansao || []).find((x) => x.id === eid); if (!e || !podeRegExp()) return;
  if (!r) { LS.del('rascExp'); LS.del('rascMedir'); S.expFotos = []; S.expMeta = []; for (let i = 0; i < MAX_FOTOS_EXP; i++) FOTOS.apagar('expr-' + i).catch(() => {}); }
  const med = r?.med || {};
  const linhaMed = (parte, t) => `<div class="lin"><span>${t}</span><b>${med[parte] ? `${textoArea(med[parte].m2)} ✓` : '<span>Por medir</span>'}</b></div>
    <button class="chip" id="rx2-m-${parte}" onclick="medirExp('${esc(eid)}','${parte}')">📐 ${med[parte] ? '<span>Medir de novo</span>' : `<span>${parte === 'limpa' ? 'Medir a parte limpa' : 'Medir a área total'}</span>`}</button>`;
  folha(`<h2>📋 Avaliação da área de expansão</h2>${r?.camara ? AVISO_CAMARA : ''}<p class="pequeno sem-trad">${esc(e.nome)}</p>
    <div id="rx2-pos"></div>
    <label>Limpeza da área (obrigatório)</label>${escolha('rx2-limp', LIMPEZA_EXP)}
    <div id="rx2-gar-b"><label>O dono garante que limpa a área? (opcional)</label>${escolha('rx2-gar', GARANTE_EXP)}</div>
    <div class="cartao" id="rx2-med" style="margin-top:8px"><h3 style="font-size:14px;margin:0 0 4px">📐 Medir no campo</h3>
      <p class="pequeno" style="margin:0 0 6px">Opcional. Se conseguir, ande pela borda com o telefone, como na medição dos campos: a parte limpa e a área total.</p>
      <p class="pequeno" style="margin:0 0 6px">Se a área for grande demais para andar à volta, escreva uma estimativa ou deixe em branco: a avaliação grava na mesma.</p>
      ${linhaMed('limpa', 'Parte limpa')}${linhaMed('total', 'Área total')}
      <details style="margin-top:6px"><summary class="pequeno">Não consegue medir? Escreva uma estimativa (opcional)</summary>
      <label>Hectares limpos (estimativa)<input id="rx2-hal" type="number" inputmode="decimal" min="0" step="0.1"></label>
      <label>Hectares totais (estimativa)<input id="rx2-hat" type="number" inputmode="decimal" min="0" step="0.1"></label></details></div>
    <label>Água (obrigatório)</label>${escolha('rx2-agua', AGUA_EXP)}
    <label>Se for preciso abrir um furo ou poço, quem fica responsável?</label>${escolha('rx2-aquem', AGUA_QUEM_EXP)}
    <label>Até quando fica pronto o furo ou poço?<input id="rx2-apz" type="date"></label>
    <textarea id="rx2-aobs" rows="2" placeholder="Água: observação (ex.: furo prometido pelo dono, 2 furos)"></textarea>
    <label>Dono da área (opcional)<input id="rx2-dono" autocomplete="off" placeholder="Nome do dono, se se souber"></label>
    <label>Situação do dono (opcional)</label>${escolha('rx2-dsit', DONO_EXP)}
    <label>O que falta fazer<textarea id="rx2-falta" rows="2" placeholder="Ex.: limpar mais 6 ha; abrir o furo; engajar os vizinhos"></textarea></label>
    <label>Prazo<input id="rx2-prazo" type="date"></label>
    <label>Outras informações<textarea id="rx2-notas" rows="3" placeholder="Tudo o que for importante e não está acima"></textarea></label>
    ${campoFoto('rx2-f', `Fotografias (opcional, até ${MAX_FOTOS_EXP})`)}<div id="rx2-fotos" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"></div>
    <div id="rx2-msg"></div>
    <button class="btn" id="rx2-ok">Gravar</button><button class="btn sec" onclick="LS.del('rascExp');LS.del('rascMedir');fichaExpansao('${esc(eid)}')">Cancelar</button>`);
  const marca = (id, v) => document.querySelectorAll(`#${id} .chip`).forEach((b) => b.classList.toggle('on', !!v && b.dataset.v === v));
  const garVis = () => { $('#rx2-gar-b').hidden = vEsc('rx2-limp') === 'limpa'; };
  for (const id of ['rx2-limp', 'rx2-gar', 'rx2-agua', 'rx2-aquem', 'rx2-dsit'])
    document.querySelectorAll(`#${id} .chip`).forEach((b) => (b.onclick = () => { const on = b.classList.contains('on'); marca(id, on && id !== 'rx2-limp' && id !== 'rx2-agua' ? '' : b.dataset.v); garVis(); guardarRascExp(eid); }));
  if (r) { marca('rx2-limp', r.limpeza); marca('rx2-gar', r.garante); marca('rx2-agua', r.agua); marca('rx2-aquem', r.aguaQuem); marca('rx2-dsit', r.donoSit);
    for (const [k, id] of [['haL', 'rx2-hal'], ['haT', 'rx2-hat'], ['aguaPrazo', 'rx2-apz'], ['aguaObs', 'rx2-aobs'], ['dono', 'rx2-dono'], ['falta', 'rx2-falta'], ['prazo', 'rx2-prazo'], ['notas', 'rx2-notas']]) if (r[k]) $('#' + id).value = r[k]; }
  garVis();
  document.querySelectorAll('#folha input, #folha textarea').forEach((i) => i.id?.startsWith('rx2-') && i.type !== 'file' && i.addEventListener('input', () => guardarRascExp(eid)));
  const mostrarFotos = () => {
    const d = $('#rx2-fotos'); if (!d) return; const F = S.expFotos || [];
    d.innerHTML = F.map((f, i) => `<span style="position:relative;display:inline-block"><img src="${URL.createObjectURL(f)}" alt="" style="width:72px;height:72px;object-fit:cover;border-radius:8px">
      <button class="chip rx2-x" data-i="${i}" style="position:absolute;top:-6px;right:-6px;padding:0 6px;min-height:0">✕</button></span>`).join('');
    d.querySelectorAll('.rx2-x').forEach((b) => (b.onclick = async () => { S.expFotos.splice(+b.dataset.i, 1); (S.expMeta || []).splice(+b.dataset.i, 1); await gravarFotosRascExp(); mostrarFotos(); guardarRascExp(eid); }));
    document.querySelectorAll('#folha .foto-esc .chip').forEach((b) => { b.style.opacity = F.length >= MAX_FOTOS_EXP ? .4 : ''; b.style.pointerEvents = F.length >= MAX_FOTOS_EXP ? 'none' : ''; });
  };
  ligarFoto('rx2-f', 'rascExp', async (foto, meta) => {
    if (!foto) return; S.expFotos = S.expFotos || [];
    if (S.expFotos.length >= MAX_FOTOS_EXP) return aviso(`No máximo ${MAX_FOTOS_EXP} fotografias.`, 'erro');
    try { foto = await carimbarFoto(foto, meta, rascLer('rascExp')?.pos); } catch {}   // v329: data, hora e coordenada na fotografia
    S.expFotos.push(foto); S.expMeta = [...(S.expMeta || []).slice(0, S.expFotos.length - 1), meta || null]; await gravarFotosRascExp(); mostrarFotos(); guardarRascExp(eid);
  });
  if (r?.nfotos && !(S.expFotos || []).length) (async () => { const F = []; for (let i = 0; i < r.nfotos; i++) { try { const f = await FOTOS.ler('expr-' + i); if (f) F.push(f); } catch {} } S.expFotos = F; mostrarFotos(); })();
  else mostrarFotos();
  $('#rx2-ok').onclick = () => gravarRegExp(eid);
  guardarRascExp(eid);
  const p0 = rascLer('rascExp')?.pos;                       // v329: a posição lê-se ao abrir (e de novo ao gravar, se tiver mais de 10 min)
  if (p0 && Date.now() - p0.t < 30 * 60000) mostrarPosRegExp(eid, p0); else lerPosRegExp(eid);
}
// v329 (04/12/2026, Valdo: as avaliações «passam a exigir também o GPS no momento e aparecer como ponto no mapa, porque assim eu vejo
// onde é que a pessoa esteve»): a avaliação guarda a posição onde foi feita; fora da área regista na mesma, com aviso
function mostrarPosRegExp(eid, p) {
  const d = $('#rx2-pos'), e = (S.expansao || []).find((x) => x.id === eid); if (!d || !e) return;
  d.innerHTML = p ? `${avisoPosExp(distPoligono(p.lat, p.lon, e.poligono), p.prec, eid, p)}<button class="chip" id="rx2-gps" style="margin-top:6px">📍 Ler de novo a posição</button>`
    : '<div class="msg info">📍 <span>A ler o GPS para marcar onde está…</span> <span class="sem-trad" id="gps-prec"></span></div>';
  const b = $('#rx2-gps'); if (b) b.onclick = () => lerPosRegExp(eid);
  const m = $('#pos-mudar'); if (m) m.onclick = () => { guardarRascExp(eid); rascGuardar('rascExp', { eid: m.dataset.exp }); ecraRegExp(m.dataset.exp, rascLer('rascExp')); };   // v339
}
async function lerPosRegExp(eid) {
  mostrarPosRegExp(eid, null);
  try {
    const c = await lerGPSBom(25, 20000), p = { lat: c.latitude, lon: c.longitude, prec: Math.round(c.accuracy || 0), t: Date.now() };
    if (!$('#rx2-pos')) return null;
    rascGuardar('rascExp', { pos: p }); mostrarPosRegExp(eid, p); return p;
  } catch (err) {
    const d = $('#rx2-pos'); if (d) d.innerHTML = `<div class="msg erro">${esc(err.message)}</div><button class="chip" id="rx2-gps" style="margin-top:6px">📍 Ler de novo a posição</button>`;
    const b = $('#rx2-gps'); if (b) b.onclick = () => lerPosRegExp(eid);
    return null;
  }
}
async function gravarFotosRascExp() {
  const F = S.expFotos || [];
  for (let i = 0; i < MAX_FOTOS_EXP; i++) { try { if (F[i]) await FOTOS.guardar('expr-' + i, F[i]); else await FOTOS.apagar('expr-' + i); } catch {} }
}
async function gravarRegExp(eid) {
  const msg = (t) => { $('#rx2-msg').innerHTML = `<div class="msg erro">${t}</div>`; };
  guardarRascExp(eid);
  const r = rascLer('rascExp') || {}, med = r.med || {};
  if (!r.limpeza) return msg('Diga se a área está limpa.');
  if (!r.agua) return msg('Diga que água há na área.');
  // v330 (04/12/2026, Valdo): medir e estimar são opcionais (áreas grandes demais para andar à volta) e o dono também; só a limpeza, a água e o GPS são obrigatórios
  let pos = r.pos && Date.now() - r.pos.t < 10 * 60000 ? r.pos : null;   // v329: GPS obrigatório, lido no momento
  if (!pos) { $('#rx2-msg').innerHTML = '<div class="msg info">A ler o GPS para marcar onde está…</div>'; pos = await lerPosRegExp(eid); if (!$('#rx2-msg')) return; $('#rx2-msg').innerHTML = ''; }
  if (!pos) return msg('Sem posição do GPS: a avaliação precisa da posição onde está. Vá para céu aberto e toque em «Ler de novo a posição».');
  const ex = (S.expansao || []).find((y) => y.id === eid), dist = ex ? Math.round(distPoligono(pos.lat, pos.lon, ex.poligono)) : null;
  if (dist > 0 && !$('#pos-fora')?.checked) return msg(MSG_FORA_EXP);   // v339
  const x = { id: crypto.randomUUID(), area_id: eid, feito_em: new Date().toISOString(), lat: pos.lat, lon: pos.lon, precisao_m: pos.prec, dist_m: dist,
    fotos_origem: Object.fromEntries((S.expMeta || []).map((m, i) => [i, m]).filter(([, m]) => m)),
    limpeza: r.limpeza, limpeza_garantida: r.limpeza === 'limpa' ? null : r.garante || null, ha_limpos: +r.haL > 0 ? +r.haL : null, ha_possiveis: +r.haT > 0 ? +r.haT : null,
    agua: r.agua, agua_quem: r.aguaQuem || null, agua_prazo: r.aguaPrazo || null, agua_obs: (r.aguaObs || '').trim() || null,
    dono: (r.dono || '').trim() || null, dono_situacao: r.donoSit || null, falta: (r.falta || '').trim() || null, prazo: r.prazo || null, notas: (r.notas || '').trim() || null,
    poligono_limpo: med.limpa?.pts || null, area_limpa_m2: med.limpa?.m2 ?? null, poligono_total: med.total?.pts || null, area_total_m2: med.total?.m2 ?? null,
    precisao_medicao: Math.max(med.limpa?.prec || 0, med.total?.prec || 0) || null, nfotos: (S.expFotos || []).length };
  for (let i = 0; i < x.nfotos; i++) { try { await FOTOS.guardar(`exp-${x.id}-${i}`, S.expFotos[i]); } catch { S.fotosMem = { ...(S.fotosMem || {}), [`exp-${x.id}-${i}`]: S.expFotos[i] }; } }
  const f = LS.get('filaExp', []); f.push(x); LS.set('filaExp', f);
  LS.del('rascExp'); LS.del('rascMedir'); S.expFotos = []; S.expMeta = []; for (let i = 0; i < MAX_FOTOS_EXP; i++) FOTOS.apagar('expr-' + i).catch(() => {});
  const e = (S.expansao || []).find((y) => y.id === eid);       // fica logo no telefone como a última avaliação
  if (e) { e.ultimo = { ...x, quem: S.perfil?.nome, fotos: [] }; e.n_registos = (+e.n_registos || 0) + 1; LS.set('expansao', S.expansao); }
  actSync(); aviso(dist > 0 ? `Avaliação registada, fora da área (a ${distTxt(dist)} da borda).` : 'Avaliação registada.', 'ok'); desenharMapa(); fichaExpansao(eid); sincronizar(true);
}
async function enviarExp() {
  for (const x of LS.get('filaExp', [])) {
    const cam = [];
    for (let i = 0; i < (x.nfotos || 0); i++) {
      let f = null; try { f = await FOTOS.ler(`exp-${x.id}-${i}`); } catch {} f = f || S.fotosMem?.[`exp-${x.id}-${i}`] || null; if (!f) continue;
      const c = `${S.perfil.id}/exp-${x.id}-${i}.jpg`, up = await sb.storage.from('rega-fotos').upload(c, f, { contentType: 'image/jpeg', upsert: true });
      if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; continue; }   // fotografia recusada: a avaliação segue sem ela
      cam.push(c);
    }
    const { nfotos, _recusa, ...p } = x;
    const r = await sb.rpc('gravar_registo_expansao', { p: { ...p, fotos: cam } });
    if (r.error && erroPassageiro(r.error)) return r.error.message;
    if (r.error) { marcarRecusa('filaExp', x, r.error, 'expansao_registos'); continue; }
    LS.set('filaExp', LS.get('filaExp', []).filter((y) => y.id !== x.id));
    for (let i = 0; i < (x.nfotos || 0); i++) { try { await FOTOS.apagar(`exp-${x.id}-${i}`); } catch {} }
    S._expEnviado = true;
  }
  if (S._expEnviado) { S._expEnviado = false; carregarExpansao().catch(() => {}); }
  return null;
}
// ---------- v329 (04/12/2026, Valdo): evidência georeferenciada do trabalho nas áreas de expansão, visível no mapa ----------
// «A evidência tem de ser georeferenciada e visível no mapa da app.» Decisões (07:17): regista-se sempre, mesmo fora da área; a pessoa
// é avisada de que está fora e fica gravada a posição onde está; no mapa vê-se que esteve fora e a que distância. Tipos: limpeza,
// demarcação, reunião com o dono, visita, outro. Fotografias (1 a 4) carimbadas com a data e a coordenada. As avaliações também
// aparecem como ponto. Técnico, supervisor e gestor; sem rede pela fila filaEvid (fotografias no telefone expev-<id>-<n>).
const EVID_EXP = [['limpeza', '🧹', 'Limpeza'], ['demarcacao', '📏', 'Demarcação'], ['reuniao_dono', '🤝', 'Reunião com o dono'], ['visita', '👣', 'Visita'], ['outro', '✏️', 'Outro']];
const COR_EVID = { limpeza: '#2e7d32', demarcacao: '#1565c0', reuniao_dono: '#6a1b9a', visita: '#00838f', outro: '#5d4037', avaliacao: '#ad1457' };
const icEvid = (t) => (t === 'avaliacao' ? '📋' : (EVID_EXP.find((x) => x[0] === t) || [])[1] || '📍');
const txtEvid = (p) => (p.tipo === 'avaliacao' ? 'Avaliação no campo' : (EVID_EXP.find((x) => x[0] === p.tipo) || [])[2] || 'Trabalho');
// v339 (06/12/2026, Valdo: «Esta questão poderia se evitar se o técnico… percebesse que abriu a área de expansão errada» → «sim»):
// fora da área, a app diz em que outra área de expansão está (com «Mudar para…») e, para gravar fora, pede «gravar mesmo assim»
function areaExpDoPonto(lat, lon, excepto) {
  return (S.expansao || []).find((e) => e.id !== excepto && Array.isArray(e.poligono) && e.poligono.length >= 3 && dentroPoligono(lat, lon, e.poligono)) || null;
}
function avisoPosExp(dist, prec, eid, pos) {
  const g = prec != null ? ` <span class="sem-trad">(GPS ±${prec} m)</span>` : '';
  if (!(dist > 0)) return `<div class="msg ok">📍 <b><span>Está dentro da área de expansão.</span></b>${g}</div>`;
  const e = (S.expansao || []).find((x) => x.id === eid), o = pos ? areaExpDoPonto(pos.lat, pos.lon, eid) : null;
  const caixa = `<label class="chk" style="display:flex;gap:8px;align-items:flex-start;margin-top:8px"><input type="checkbox" id="pos-fora" style="width:20px;height:20px;flex:none;margin:1px 0 0"> <span style="text-align:left">Estou fora da área, gravar mesmo assim</span></label>`;
  if (o) return `<div class="msg erro" id="pos-outra">⚠️ <b><span>Está dentro de outra área de expansão:</span> <span class="sem-trad">«${esc(nomeCurtoExp(o))}»</span></b><br>
    <span>Abriu a área</span> <span class="sem-trad">«${esc(e ? nomeCurtoExp(e) : '')}»</span> <span>que fica a</span> <b class="sem-trad">${distTxt(Math.round(dist))}</b> <span>daqui.</span>${g}
    <button class="btn" id="pos-mudar" data-exp="${esc(o.id)}" style="margin-top:8px">➡️ <span>Mudar para</span> <span class="sem-trad">«${esc(nomeCurtoExp(o))}»</span></button>${caixa}</div>`;
  return `<div class="msg erro" id="pos-fora-msg">⚠️ <span>Está fora da área de expansão, a</span> <b class="sem-trad">${distTxt(Math.round(dist))}</b> <span>da borda.</span>${g}<br><span>Confirme que abriu a área certa. Se gravar, fica marcada a posição onde está e, no mapa, o registo aparece fora da área.</span>${caixa}</div>`;
}
const MSG_FORA_EXP = 'Está fora da área de expansão. Toque em «Mudar para…» se estiver noutra área, ou marque «Estou fora da área, gravar mesmo assim».';
const linhaDistExp = (d) => (d == null ? '' : +d > 0 ? `<span class="tag" style="background:#fdecea;color:#8a1c1c">⚠️ <span>Fora da área, a</span> <span class="sem-trad">${distTxt(Math.round(+d))}</span> <span>da borda</span></span>` : '<span class="tag t-feita">📍 <span>Dentro da área</span></span>');
// pontos: os do servidor + os que ainda estão no telefone (distância calculada aqui)
function pontosExp() {
  const ids = new Set((S.expPontos || []).map((p) => p.id)), L = [...(S.expPontos || [])];
  const dist = (x) => { const e = (S.expansao || []).find((y) => y.id === x.area_id); return x.dist_m ?? (e ? Math.round(distPoligono(+x.lat, +x.lon, e.poligono)) : null); };
  for (const x of LS.get('filaEvid', [])) if (!ids.has(x.id)) L.push({ ...x, quem: S.perfil?.nome, meu: true, local: true, dist_m: dist(x), fotos: [] });
  for (const x of LS.get('filaExp', [])) if (!ids.has(x.id) && x.lat != null) L.push({ id: x.id, area_id: x.area_id, tipo: 'avaliacao', observacao: x.notas, feito_em: x.feito_em, lat: x.lat, lon: x.lon, precisao_m: x.precisao_m, quem: S.perfil?.nome, meu: true, local: true, dist_m: dist(x), fotos: [] });
  return L.sort((a, b) => String(b.feito_em).localeCompare(String(a.feito_em)));
}
function desenharPontosExp(e) {
  for (const p of pontosExp().filter((x) => x.area_id === e.id && x.lat != null)) {
    const fora = +p.dist_m > 0;
    // v337: registo fora da área: linha tracejada do ponto onde estava até à borda da área onde devia estar, com a distância
    const bd = fora && Array.isArray(e.poligono) && e.poligono.length >= 3 ? bordaMaisPerto(+p.lat, +p.lon, e.poligono) : null;
    if (bd) {
      L.polyline([[+p.lat, +p.lon], bd], { color: '#d32f2f', weight: 3, dashArray: '8 7', opacity: 0.9, interactive: false }).addTo(camada);
      L.marker([(+p.lat + bd[0]) / 2, (+p.lon + bd[1]) / 2], { icon: L.divIcon({ className: '', html: `<span class="ic-ev-dist sem-trad">${distTxt(Math.round(+p.dist_m))}</span>`, iconSize: [0, 0], iconAnchor: [0, 0] }), interactive: false }).addTo(camada);
      L.circleMarker(bd, { radius: 4, color: '#d32f2f', weight: 2, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(camada);
    }
    L.marker([+p.lat, +p.lon], { icon: L.divIcon({ className: '', html: `<span class="ic-ev${fora ? ' fora' : ''}" style="background:${COR_EVID[p.tipo] || '#5d4037'}">${icEvid(p.tipo)}</span>${fora ? `<span class="ic-ev-d"><span>fora</span> · ${distTxt(Math.round(+p.dist_m))}</span>` : ''}`, iconSize: [24, 24], iconAnchor: [12, 12] }), zIndexOffset: 500 })
      .on('click', (ev) => { L.DomEvent.stopPropagation(ev); if (S.regua) return pontoRegua([+p.lat, +p.lon], txtEvid(p)); fichaPontoExp(p.id); }).addTo(camada);
  }
}
function linhaPontoExp(p) {
  return `<div class="item" style="display:block" data-ev="${esc(p.id)}"><div class="nome">${icEvid(p.tipo)} <span>${txtEvid(p)}</span>${p.tipo === 'outro' && p.tipo_outro ? ` · <span class="sem-trad">${esc(p.tipo_outro)}</span>` : ''}</div>
    <div class="sub">${fmtDataHora(p.feito_em)} · <span class="sem-trad">${esc(p.quem || '—')}</span>${p.local ? ' · 📱 <span>por enviar</span>' : ''}</div>
    <div class="it-tags" style="margin:4px 0 0">${linhaDistExp(p.dist_m)}</div>
    <button class="chip" style="margin-top:6px" onclick="fichaPontoExp('${esc(p.id)}')">Ver</button></div>`;
}
function cartaoEvidExp(e) {
  const L = pontosExp().filter((p) => p.area_id === e.id), fora = L.filter((p) => +p.dist_m > 0).length;
  return `<div class="cartao" id="exp-evid"><h3 style="font-size:15px;margin:0 0 4px">📍 Trabalho registado na área</h3>
    <p class="pequeno" style="margin:0 0 4px">${L.length ? `${L.length} <span>registos com GPS (trabalho e avaliações)</span>${fora ? ` · <b style="color:#8a1c1c">${fora} <span>fora da área</span></b>` : ''}` : '<span>Ainda sem trabalho registado com GPS.</span>'}</p>
    ${podeRegExp() ? `<button class="btn" id="exp-ev" style="margin:4px 0 0" onclick="ecraEvidExp('${esc(e.id)}')">📍 Registar trabalho na área</button>` : ''}
    ${L.slice(0, 5).map(linhaPontoExp).join('')}
    ${L.length > 5 ? `<details><summary class="pequeno"><span>Ver todos</span> (${L.length})</summary>${L.slice(5).map(linhaPontoExp).join('')}</details>` : ''}</div>`;
}
function fichaPontoExp(id) {
  const p = pontosExp().find((x) => x.id === id); if (!p) return;
  const e = (S.expansao || []).find((x) => x.id === p.area_id);
  const F = (p.fotos || []).filter((c) => fotoVisivel(c));
  folha(`<h2>${icEvid(p.tipo)} <span>${txtEvid(p)}</span></h2>${e ? `<p class="pequeno sem-trad">${esc(e.nome)}</p>` : ''}
    ${+p.dist_m > 0 ? `<div class="msg erro">⚠️ <span>Registado fora da área de expansão, a</span> <b class="sem-trad">${distTxt(Math.round(+p.dist_m))}</b> <span>da borda.</span></div>`
      : p.dist_m != null ? '<div class="msg ok">📍 <b><span>Registado dentro da área de expansão.</span></b></div>' : ''}
    <div class="cartao">${p.tipo === 'outro' && p.tipo_outro ? `<div class="lin"><span>Trabalho</span><b class="sem-trad">${esc(p.tipo_outro)}</b></div>` : ''}
    <div class="lin"><span>Data e hora</span><b>${fmtDataHora(p.feito_em)}</b></div>
    <div class="lin"><span>Registado por</span><b class="sem-trad">${esc(p.quem || '—')}</b></div>
    <div class="lin"><span>Posição</span><b class="sem-trad">${(+p.lat).toFixed(5)}, ${(+p.lon).toFixed(5)}${p.precisao_m != null ? ` ±${Math.round(+p.precisao_m)} m` : ''}</b></div>
    ${p.observacao ? `<p class="pequeno sem-trad" style="margin:6px 0 0">${esc(p.observacao)}</p>` : ''}
    ${F.length ? `<div class="chips" style="margin-top:6px">${F.map((c, i) => `<button class="chip" onclick="verFoto('rega-fotos','${esc(c)}','📷 ${i + 1}')">📷 ${i + 1}</button>`).join('')}</div>` : ''}
    ${p.local ? '<p class="pequeno" style="margin:6px 0 0">📱 <span>No telefone, por enviar. As fotografias vêem-se depois de enviadas.</span></p>' : ''}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><button class="btn sec" style="margin:0;flex:1" onclick="verPontoNoMapa(${+p.lat}, ${+p.lon})">📍 Ver no mapa</button>
    ${+p.dist_m > 0 && e && Array.isArray(e.poligono) && e.poligono.length >= 3 ? `<button class="btn sec" id="ev-dist" style="margin:0;flex:1" onclick="verDistPontoExp('${esc(p.id)}')">📏 Ver a distância até à área</button>` : ''}
    ${e ? `<button class="btn sec" style="margin:0;flex:1" onclick="fichaExpansao('${esc(e.id)}')">Abrir a área de expansão</button>` : ''}</div>
    ${p.tipo !== 'avaliacao' && !p.local && (p.meu || podeEstadoExp()) ? `<button class="btn aviso" id="ev-rem">Remover (engano)</button>` : ''}
    <button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
  const b = $('#ev-rem'); if (b) b.onclick = async () => {
    if (!confirm('Remover este registo (feito por engano)?')) return;
    const x = await sb.rpc('remover_evidencia_expansao', { p_id: p.id });
    if (x.error) return aviso(semRede(x.error) ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : x.error.message, 'erro');
    S.expPontos = (S.expPontos || []).filter((y) => y.id !== p.id); LS.set('expPontos', S.expPontos);
    aviso('Registo removido.', 'ok'); desenharMapa(); if (e) fichaExpansao(e.id); else fecharFolha();
  };
}
// formulário: primeiro o GPS (a posição onde está), depois o trabalho e as fotografias
async function ecraEvidExp(eid, r) {
  const e = (S.expansao || []).find((x) => x.id === eid); if (!e || !podeRegExp()) return;
  const fechar = `<button class="btn sec" onclick="LS.del('rascEvid');fichaExpansao('${esc(eid)}')">Cancelar</button>`;
  if (!r) { LS.del('rascEvid'); S.evFotos = []; S.evMeta = []; for (let i = 0; i < MAX_FOTOS_EXP; i++) FOTOS.apagar('evr-' + i).catch(() => {}); }
  let pos = r?.pos && Date.now() - r.pos.t < 30 * 60000 ? r.pos : null;
  if (!pos) {
    folha(FOLHA_GPS('A marcar a posição onde está a trabalhar.') + `<p id="ev-gps" hidden></p>${fechar}`);
    let c;
    try { c = await lerGPSBom(25, 20000); }
    catch (err) { if (!$('#ev-gps')) return; return folha(`<h2>📍 Registar trabalho na área</h2><div class="msg erro">${esc(err.message)}</div>
      <p class="pequeno">O registo precisa da posição onde está: a app usa o GPS para a marcar no mapa.</p>
      <button class="btn" onclick="ecraEvidExp('${esc(eid)}', rascLer('rascEvid'))">Tentar de novo</button>${fechar}`); }
    if (!$('#ev-gps')) return;                              // cancelou enquanto lia o GPS
    pos = { lat: c.latitude, lon: c.longitude, prec: Math.round(c.accuracy || 0), t: Date.now() };
    rascGuardar('rascEvid', { perfil: S.perfil?.id, eid, pos });
  }
  const dist = Math.round(distPoligono(pos.lat, pos.lon, e.poligono));
  folha(`<h2>📍 Registar trabalho na área</h2>${r?.camara ? AVISO_CAMARA : ''}<p class="pequeno sem-trad">${esc(e.nome)}</p>
    ${avisoPosExp(dist, pos.prec, eid, pos)}<button class="chip" id="ev-gps-novo" style="margin-top:6px">📍 Ler de novo a posição</button>
    <label>Trabalho feito (obrigatório)</label>${escolha('ev-tipo', EVID_EXP.map(([k, i, t]) => [k, `${i} <span>${t}</span>`]))}
    <div id="ev-outro-b" hidden><label>Que trabalho? (obrigatório)<input id="ev-outro" autocomplete="off"></label></div>
    <label>Observação<textarea id="ev-obs" rows="2" placeholder="Ex.: 2 ha limpos hoje; reunião com o dono e 3 vizinhos"></textarea></label>
    ${campoFoto('ev-f', `Fotografias (pelo menos 1, até ${MAX_FOTOS_EXP})`)}<div id="ev-fotos" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"></div>
    <p class="pequeno">Cada fotografia fica com a data, a hora e a coordenada de onde foi tirada.</p>
    <div id="ev-msg"></div>
    <button class="btn" id="ev-ok">Gravar</button>${fechar}`);
  const guardar = () => rascGuardar('rascEvid', { perfil: S.perfil?.id, eid, pos, tipo: vEsc('ev-tipo'), outro: $('#ev-outro').value, obs: $('#ev-obs').value, nfotos: (S.evFotos || []).length });
  document.querySelectorAll('#ev-tipo .chip').forEach((b) => (b.onclick = () => {
    document.querySelectorAll('#ev-tipo .chip').forEach((x) => x.classList.toggle('on', x === b)); $('#ev-outro-b').hidden = b.dataset.v !== 'outro'; guardar(); }));
  if (r) { if (r.tipo) document.querySelector(`#ev-tipo .chip[data-v="${r.tipo}"]`)?.click(); if (r.outro) $('#ev-outro').value = r.outro; if (r.obs) $('#ev-obs').value = r.obs; }
  ['#ev-outro', '#ev-obs'].forEach((q) => $(q).addEventListener('input', guardar));
  $('#ev-gps-novo').onclick = () => { rascGuardar('rascEvid', { pos: null }); guardar(); ecraEvidExp(eid, { ...rascLer('rascEvid'), pos: null }); };
  { const m = $('#pos-mudar'); if (m) m.onclick = () => { guardar(); rascGuardar('rascEvid', { eid: m.dataset.exp }); ecraEvidExp(m.dataset.exp, rascLer('rascEvid')); }; }   // v339
  const gravarFotos = async () => { const F = S.evFotos || []; for (let i = 0; i < MAX_FOTOS_EXP; i++) { try { if (F[i]) await FOTOS.guardar('evr-' + i, F[i]); else await FOTOS.apagar('evr-' + i); } catch {} } };
  const mostrarFotos = () => {
    const d = $('#ev-fotos'); if (!d) return; const F = S.evFotos || [];
    d.innerHTML = F.map((f, i) => `<span style="position:relative;display:inline-block"><img src="${URL.createObjectURL(f)}" alt="" style="width:72px;height:72px;object-fit:cover;border-radius:8px">
      <button class="chip ev-x" data-i="${i}" style="position:absolute;top:-6px;right:-6px;padding:0 6px;min-height:0">✕</button></span>`).join('');
    d.querySelectorAll('.ev-x').forEach((b) => (b.onclick = async () => { S.evFotos.splice(+b.dataset.i, 1); (S.evMeta || []).splice(+b.dataset.i, 1); await gravarFotos(); mostrarFotos(); guardar(); }));
    document.querySelectorAll('#folha .foto-esc .chip').forEach((b) => { b.style.opacity = F.length >= MAX_FOTOS_EXP ? .4 : ''; b.style.pointerEvents = F.length >= MAX_FOTOS_EXP ? 'none' : ''; });
  };
  ligarFoto('ev-f', 'rascEvid', async (foto, meta) => {
    if (!foto) return; S.evFotos = S.evFotos || [];
    if (S.evFotos.length >= MAX_FOTOS_EXP) return aviso(`No máximo ${MAX_FOTOS_EXP} fotografias.`, 'erro');
    try { foto = await carimbarFoto(foto, meta, pos); } catch {}
    S.evFotos.push(foto); S.evMeta = [...(S.evMeta || []).slice(0, S.evFotos.length - 1), meta || null]; await gravarFotos(); mostrarFotos(); guardar();
  });
  if (r?.nfotos && !(S.evFotos || []).length) { const F = []; for (let i = 0; i < r.nfotos; i++) { try { const f = await FOTOS.ler('evr-' + i); if (f) F.push(f); } catch {} } S.evFotos = F; }
  mostrarFotos();
  $('#ev-ok').onclick = async () => {
    const m = (t) => { $('#ev-msg').innerHTML = `<div class="msg erro">${t}</div>`; };
    const tipo = vEsc('ev-tipo'), outro = $('#ev-outro').value.trim(), F = S.evFotos || [];
    if (!tipo) return m('Escolha o trabalho feito.');
    if (tipo === 'outro' && outro.length < 3) return m('Escreva que trabalho foi feito.');
    if (!F.length) return m('Tire pelo menos uma fotografia do trabalho.');
    if (dist > 0 && !$('#pos-fora')?.checked) return m(MSG_FORA_EXP);   // v339
    const x = { id: crypto.randomUUID(), area_id: eid, feito_em: new Date().toISOString(), lat: pos.lat, lon: pos.lon, precisao_m: pos.prec, dist_m: dist,
      tipo, tipo_outro: tipo === 'outro' ? outro : null, observacao: $('#ev-obs').value.trim() || null, nfotos: F.length,
      fotos_origem: Object.fromEntries((S.evMeta || []).map((mt, i) => [i, mt]).filter(([, mt]) => mt)) };
    for (let i = 0; i < F.length; i++) { try { await FOTOS.guardar(`expev-${x.id}-${i}`, F[i]); } catch { S.fotosMem = { ...(S.fotosMem || {}), [`expev-${x.id}-${i}`]: F[i] }; } }
    const f = LS.get('filaEvid', []); f.push(x); LS.set('filaEvid', f);
    LS.del('rascEvid'); S.evFotos = []; S.evMeta = []; for (let i = 0; i < MAX_FOTOS_EXP; i++) FOTOS.apagar('evr-' + i).catch(() => {});
    actSync(); aviso(dist > 0 ? `Trabalho registado, fora da área (a ${distTxt(dist)} da borda).` : 'Trabalho registado.', 'ok');
    desenharMapa(); fichaExpansao(eid); sincronizar(true);
  };
}
async function enviarEvid() {
  for (const x of LS.get('filaEvid', [])) {
    const cam = [];
    for (let i = 0; i < (x.nfotos || 0); i++) {
      let f = null; try { f = await FOTOS.ler(`expev-${x.id}-${i}`); } catch {} f = f || S.fotosMem?.[`expev-${x.id}-${i}`] || null; if (!f) continue;
      const c = `${S.perfil.id}/expev-${x.id}-${i}.jpg`, up = await sb.storage.from('rega-fotos').upload(c, f, { contentType: 'image/jpeg', upsert: true });
      if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; continue; }
      cam.push(c);
    }
    const { nfotos, _recusa, dist_m, ...p } = x;
    const r = await sb.rpc('gravar_evidencia_expansao', { p: { ...p, fotos: cam } });
    if (r.error && erroPassageiro(r.error)) return r.error.message;
    if (r.error) { marcarRecusa('filaEvid', x, r.error, 'expansao_evidencias'); continue; }
    LS.set('filaEvid', LS.get('filaEvid', []).filter((y) => y.id !== x.id));
    for (let i = 0; i < (x.nfotos || 0); i++) { try { await FOTOS.apagar(`expev-${x.id}-${i}`); } catch {} }
    S._evEnviado = true;
  }
  if (S._evEnviado) { S._evEnviado = false; carregarExpansao().catch(() => {}); }
  return null;
}
function navegarCampo(id) { fecharFolha(); mudar('mapa'); setTimeout(() => { mapa.invalidateSize(); navegar('campo', id); }, 80); }
function navArrastou() { if (S.nav) S.nav.arrastou = Date.now(); }
async function pedirOSM() {
  const N = S.nav; if (!N || !S.pos || Date.now() - N.osmEm < NAV.osmCada) return;
  N.osmEm = Date.now(); const x = alvoNav(); if (!x) return;
  if (await caminhoOSM(S.pos, x.alvo)) { if (S.nav === N) { N.osm = true; recalcularNav(false); } }
}
function recalcularNav(enquadrar) {
  const N = S.nav; if (!N) return;
  const x = alvoNav(); if (!x) return pararNav();
  N.alvo = x.alvo;
  N.rota = S.pos ? rotaNav(S.pos, x.alvo) : null;
  actualizarNav(enquadrar);
}
function desenharNav(proj) {
  const N = S.nav; camadaNav.clearLayers();
  const R0 = S.rasto ? S.rasto.pontos : [];
  if (R0.length > 1) L.polyline(R0.map((r) => [r[1], r[0]]), { color: '#8e24aa', weight: 4, opacity: .85, interactive: false }).addTo(camadaNav);
  if (N.rota && proj) {                                   // só o que falta andar
    const R = N.rota.pts, resto = [{ p: proj.q, recta: R[proj.i].recta }, ...R.slice(proj.i)];
    let tr = [resto[0].p], tipo = resto[1] ? resto[1].recta : false;
    const fecha = () => { if (tr.length > 1) L.polyline(tr, tipo ? { color: '#ef6c00', weight: 4, dashArray: '8 8', interactive: false } : { color: '#1e5bd8', weight: 5, interactive: false }).addTo(camadaNav); };
    for (let i = 1; i < resto.length; i++) {
      if (resto[i].recta !== tipo) { fecha(); tr = [tr[tr.length - 1]]; tipo = resto[i].recta; }
      tr.push(resto[i].p);
    }
    fecha();
  }
  if (N.alvo) L.circleMarker(N.alvo, { radius: 16, color: '#1e5bd8', weight: 3, fill: false, interactive: false }).addTo(camadaNav);
}
const kmTxt = (d) => d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km';
function actualizarNav(enquadrar) {
  const N = S.nav; if (!N) return;
  if (!N.alvo) { const x = alvoNav(); if (!x) return pararNav(); N.alvo = x.alvo; }
  if (!S.pos) {
    $('#nv-dist').textContent = '—'; $('#nv-info').textContent = 'À espera do GPS…'; $('#nv-gps').textContent = '';
    desenharNav(null); if (enquadrar) mapa.setView(N.alvo, 17, { animate: false });
    return;
  }
  const prec = S.fix && S.fix.coords ? Math.round(S.fix.coords.accuracy) : null;
  { const u = S.rasto && S.rasto.pontos[S.rasto.pontos.length - 1]; if (u && N.ultimo !== u) { if (N.ultimo) N.andou += metros([N.ultimo[1], N.ultimo[0]], [u[1], u[0]]); N.ultimo = u; } }
  if (!N.rota) N.rota = rotaNav(S.pos, N.alvo);
  let pj = projectarRota(N.rota, S.pos);
  if (pj.d > Math.max(NAV.fora, prec || 0)) {             // saiu do caminho: procura de novo a partir de onde está
    N.rota = rotaNav(S.pos, N.alvo); pj = projectarRota(N.rota, S.pos);
    if (navigator.onLine) pedirOSM();
  }
  const R = N.rota, falta = pj.falta;
  let fRecta = 0; for (let i = Math.max(1, pj.i); i < R.pts.length; i++) if (R.pts[i].recta) fRecta += R.pts[i].c - R.pts[i - 1].c;
  if (pj.i < R.pts.length && R.pts[pj.i].recta) fRecta -= (R.pts[pj.i].c - R.pts[pj.i - 1].c) * (pj.t || 0);
  fRecta = Math.max(0, Math.min(fRecta, falta));
  const x = alvoNav(), dCampo = N.tipo === 'campo' && x && x.a ? distCampo(x.a, S.pos) : null;
  const raio = N.tipo === 'coq' ? Math.max(4, Math.min(prec || 0, 10)) : temPoligono(x?.a || {}) ? 5 : Math.max(10, Math.min(prec || 0, 25));
  const perto = N.tipo === 'campo' && dCampo != null ? dCampo <= raio : metros(S.pos, N.alvo) <= raio;
  $('#nv-dist').innerHTML = perto ? '✓' : `<span class="sem-trad">${kmTxt(falta)}</span> <span class="nv-pelo">pelo caminho</span>`;
  $('#nv-info').innerHTML = perto ? '' : [
    falta - fRecta > 1 ? `<span class="nv-c">━</span> <span>Por trilho ou estrada:</span> <span class="sem-trad">${kmTxt(falta - fRecta)}</span>` : '',
    fRecta > 1 ? `<span class="nv-r">┅</span> <span>Sem trilho conhecido (linha recta):</span> <span class="sem-trad">${kmTxt(fRecta)}</span>` : '',
    `<span class="nv-a">━</span> <span>Já andou:</span> <span class="sem-trad">${kmTxt(N.andou)}</span> · <span class="sem-trad">~${Math.max(1, Math.round(falta / 60))} min</span> <span>a pé</span>`,
  ].filter(Boolean).join('<br>');
  $('#nv-gps').innerHTML = (prec != null ? `<span>GPS</span> <span class="sem-trad">±${prec} m</span>${prec > 15 && prec > falta / 2 ? ' · <span>GPS fraco: procure à volta.</span>' : ''}` : '')
    + (N.osm ? ' · <span class="pequeno">Estradas: © OpenStreetMap</span>' : '');
  const ch = $('#nv-chegou');
  if (perto) {
    if (!N.chegou) { N.chegou = true; if (navigator.vibrate) try { navigator.vibrate([200, 100, 200]); } catch {} }
    ch.innerHTML = N.tipo === 'coq' ? `✓ <span>Chegou ao</span> <span>${esc(x.nome)}</span>` : `✓ <span>Chegou ao campo</span>`; ch.style.display = '';
  } else if (!N.chegou || falta > raio * 2) { N.chegou = false; ch.style.display = 'none'; }
  desenharNav(perto ? null : pj);
  // o mapa mostra o ponto azul e o destino, menos nos 20 s a seguir a a pessoa arrastar o mapa
  const enq = () => {
    const h = ($('#nav-cx').offsetHeight || 180) + 20;
    if (metros(S.pos, N.alvo) > 3) mapa.fitBounds([S.pos, N.alvo], { paddingTopLeft: [40, 40], paddingBottomRight: [140, h], maxZoom: 19, animate: false });   // à direita ficam os botões do mapa
    else mapa.setView(N.alvo, 19, { animate: false });
  };
  if (enquadrar) enq();
  else if (Date.now() - N.arrastou > 20000) { const b = mapa.getBounds().pad(-0.1); if (!b.contains(S.pos) || !b.contains(N.alvo)) enq(); }
}
async function pararNav(semCartao) {
  const N = S.nav; S.nav = null;
  if (camadaNav) { camadaNav.clearLayers(); mapa.removeLayer(camadaNav); }
  if (mapa) mapa.off('dragstart', navArrastou);
  const p = $('#nav-cx'); if (p) p.style.display = 'none';
  if (S.rasto && S.rasto.origem === 'nav') await fecharRasto();
  if (!semCartao && N && N.tipo === 'coq' && S.coq) verCartaoCoq(true);
  mostrarSugFixa();
}
// ---------- Rasto: o caminho por onde a pessoa anda (navegação ou «🛤 Gravar trilho») ----------
// v194 (02/11/2026, Valdo: "os activistas… andam dentro do campo… não é trilho. O caminho é fora"; escolheu "Automático + botão").
// No servidor (RPC trilhos) saem os pontos gravados durante uma rega e os pontos dentro do limite de um campo; aqui, na cópia
// do telefone, saem os pontos dentro dos limites dos campos que o telefone conhece. O rasto fica guardado a cada ponto
// (`rega.rastoAct`) e vai para o servidor de 2 em 2 minutos com rede: não se perde se a app fechar.
const RASTO_ENVIO_MS = 120000;
let camadaRasto = null;
function iniciarRasto(origem) {
  if (S.rasto) return;
  S.rasto = { id: crypto.randomUUID(), origem, pontos: [], andou: 0, envEm: Date.now(), ini: new Date().toISOString() };
  LS.set('rastoAct', S.rasto);
}
function pontoRasto(c) {                                  // cada leitura do GPS do mapa
  const R = S.rasto; if (!R || !c || c.accuracy > NAV.rastoPrec) return;
  const pt = [+c.longitude.toFixed(6), +c.latitude.toFixed(6), Math.round(Date.now() / 1000), Math.round(c.accuracy)];
  const u = R.pontos[R.pontos.length - 1];
  if (u) { const d = metros([u[1], u[0]], [pt[1], pt[0]]); if (d < NAV.rastoPasso) return; R.andou += d; }
  if (R.pontos.length >= 3000) return;
  R.pontos.push(pt); LS.set('rastoAct', R);
  if (navigator.onLine && R.pontos.length >= 2 && Date.now() - R.envEm > RASTO_ENVIO_MS) {
    R.envEm = Date.now();
    sb.rpc('gravar_trilho', { p_id: R.id, p_pontos: R.pontos, p_origem: R.origem }).then(() => {}, () => {});
  }
  if (R.origem === 'gravado') mostrarGravarTrilho();
}
function cortarCampos(pontos) {                           // linhas sem os pontos dentro dos limites dos campos do telefone
  const pols = [...(S.areas || []), ...((S.manut && S.manut.campos) || [])].filter(temPoligono);
  const linhas = []; let l = [];
  for (const p of pontos) {
    if (pols.some((a) => dentroPoligono(p[1], p[0], a.poligono))) { if (l.length > 1) linhas.push(l); l = []; }
    else l.push([p[0], p[1]]);
  }
  if (l.length > 1) linhas.push(l);
  return linhas;
}
async function fecharRasto(cancelar) {                    // o rasto passa a ser um trilho (no telefone já, no servidor quando houver rede)
  const R = S.rasto || LS.get('rastoAct'); S.rasto = null; LS.del('rastoAct');
  if (camadaRasto) camadaRasto.clearLayers();
  if (!R || cancelar || R.pontos.length < 5 || R.andou < 50) return false;
  const T = await lerTrilhos(), linhas = cortarCampos(R.pontos);
  if (linhas.length) { T['l' + R.id] = linhas; await guardarTrilhos(); }
  LS.set('filaTrilho', [...(LS.get('filaTrilho', []) || []).filter((x) => x.id !== R.id), { id: R.id, pontos: R.pontos, origem: R.origem }]);
  if (navigator.onLine) enviarTrilhos();
  return true;
}
function recuperarRasto() {                               // a app fechou a meio: guarda o que ficou
  if (!S.rasto && LS.get('rastoAct')) fecharRasto();
}
async function gravarTrilho() {
  if (S.rasto && S.rasto.origem === 'gravado') { verCartaoTrilho(true); return; }
  if (S.nav) await pararNav();
  if (S.regua) fecharRegua();
  iniciarRasto('gravado');
  if (S.rasto.origem !== 'gravado') { await fecharRasto(); iniciarRasto('gravado'); }
  try { if (navigator.wakeLock) travaEcra = await navigator.wakeLock.request('screen'); } catch {}
  if (!camadaRasto) camadaRasto = L.layerGroup(); camadaRasto.addTo(mapa);
  $('#b-trilho').classList.add('on'); verCartaoTrilho(true); mostrarSugFixa();
  if (S.pos) mapa.setView(S.pos, Math.max(mapa.getZoom(), 17));
  if (S.fix && Date.now() - S.fix.t < 20000) pontoRasto(S.fix.coords);
  mostrarGravarTrilho();
}
function verCartaoTrilho(on) { $('#trilho-cx').style.display = on ? '' : 'none'; }
function mostrarGravarTrilho() {
  const R = S.rasto; if (!R || R.origem !== 'gravado') return;
  const prec = S.fix && S.fix.coords ? Math.round(S.fix.coords.accuracy) : null;
  $('#tr-info').innerHTML = `<span class="sem-trad">${kmTxt(R.andou)}</span> · <span class="sem-trad">${num(R.pontos.length)}</span> <span>pontos</span>${prec != null ? ` · <span>GPS</span> <span class="sem-trad">±${prec} m</span>${prec > NAV.rastoPrec ? ' · <span>GPS fraco: estes pontos não contam.</span>' : ''}` : ''}`;
  if (camadaRasto) { camadaRasto.clearLayers(); if (R.pontos.length > 1) L.polyline(R.pontos.map((r) => [r[1], r[0]]), { color: '#8e24aa', weight: 4, opacity: .9, interactive: false }).addTo(camadaRasto); }
}
async function pararGravarTrilho(cancelar) {
  if (cancelar === 'perguntar') { if (!confirm('Apagar este trilho sem o guardar?')) return; cancelar = true; }
  const ok = await fecharRasto(cancelar === true);
  if (travaEcra) { travaEcra.release().catch(() => {}); travaEcra = null; }
  $('#b-trilho').classList.remove('on'); verCartaoTrilho(false); mostrarSugFixa();
  if (cancelar !== true) aviso(ok ? 'Trilho guardado. Fica para a navegação de todos (sem o que andou dentro dos campos).' : 'Trilho muito curto (menos de 50 m): não foi guardado.', ok ? 'ok' : 'info');
}
async function enviarTrilhos() {
  for (const t of LS.get('filaTrilho', []) || []) {
    const r = await sb.rpc('gravar_trilho', { p_id: t.id, p_pontos: t.pontos.slice(0, 3000), p_origem: t.origem || 'nav' });
    if (r.error && erroPassageiro(r.error)) return null;            // sem rede: fica no telefone
    LS.set('filaTrilho', (LS.get('filaTrilho', []) || []).filter((x) => x.id !== t.id));   // enviado (ou recusado: não volta a tentar)
  }
  return null;
}
function verCoq(id) {
  const c = coqLista().find((x) => x.id === id); if (!c) return;
  const d = S.pos ? metros(S.pos, [c.lat, c.lon]) : null;
  folha(`<h2>🥥 <span>${c.n ? 'Coqueiro nº ' + c.n : 'Coqueiro'}</span></h2>
    <div class="cartao"><div class="lin"><span>Estado</span><b>${TXT_COQ[c.estado] || esc(c.estado)}</b></div>
    ${c.local ? `<div class="lin"><span>Local</span><b class="sem-trad">${esc(c.local)}</b></div>` : ''}
    <div class="lin"><span>Marcado</span><b>${fmtData(c.marcado_em.slice(0, 10))} ${fmtHora(c.marcado_em)}</b></div>
    ${c.marcado_por_nome ? `<div class="lin"><span>Por</span><b class="sem-trad">${esc(c.marcado_por_nome)}</b></div>` : ''}
    <div class="lin"><span>GPS</span><b>±${c.precisao_m ?? '?'} m${d != null ? ` · a ${Math.round(d)} m de si` : ''}</b></div>
    ${SIMNAO_COQ.map(([k, t]) => `<div class="lin"><span>${t}</span><b>${c[k] == null ? '—' : c[k] ? 'Sim' : 'Não'}</b></div>`).join('')}
    ${c.estado === 'retirado' ? '<p class="pequeno">Já não existe: o ponto fica guardado, mas não conta nos coqueiros.</p>' : ''}
    ${c.observacao ? `<p class="sem-trad">${esc(c.observacao)}</p>` : ''}</div>
    ${c.porEnviar ? '<p class="pequeno">No telefone: é enviado quando houver rede.</p>' : ''}
    <div class="chips"><button class="chip cq-nav" onclick="navegarCoq('${esc(c.id)}')">🧭 <span>Navegar até ao coqueiro</span></button><button class="chip" onclick="irCoq('${esc(c.id)}')">📍 <span>Ver no mapa</span></button></div>
    <div class="chips">${c.foto_path ? `<button class="chip" onclick="verFoto('coqueiros-fotos','${esc(c.foto_path)}')">📷 ${(c.fotos_extra || []).length ? 'Fotografia 1' : 'Ver a fotografia'}</button>` : ''}${(c.fotos_extra || []).map((f, i) => `<button class="chip" onclick="verFoto('coqueiros-fotos','${esc(f)}')">📷 Fotografia ${i + 2}</button>`).join('')}</div>
    ${mexeCoq(c) ? `<label>Mudar o estado</label><div class="chips">${EST_COQ.map((e) => `<button class="chip${c.estado === e ? ' on' : ''}" onclick="estadoCoq('${esc(c.id)}','${e}')">${TXT_COQ[e]}</button>`).join('')}</div>
      <label>Marque o que se aplica</label><div class="chips">${SIMNAO_COQ.map(([k, t]) => `<button class="chip${c[k] ? ' on' : ''}" onclick="marcaCoq('${esc(c.id)}','${k}')">${t}</button>`).join('')}</div>
      ${1 + (c.fotos_extra || []).length + (c.porEnviarExtras || 0) < MAX_FOTOS_COQ ? `<div id="cq-junta-box">${campoFoto('cq-junta', 'Juntar uma fotografia (cachos, cocos…)')}</div>` : ''}
      <button class="chip" onclick="removerCoq('${esc(c.id)}')">Remover este ponto (marcado por engano)</button>` : ''}
    <button class="chip" onclick="ecraVara({tipo:'coqueiro',alvo:'${esc(c.id)}',nome:'${c.n ? 'Coqueiro nº ' + c.n : 'Coqueiro'}'})">📏 ${escreveCoq() ? 'Medir com a vara · teste' : 'Medições com a vara'}</button>
    <button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
  if ($('#cq-junta')) ligarFoto('cq-junta', null, async (foto) => { if (foto) await juntarFotoCoq(id, foto); });
}
// muda um coqueiro: se ainda não foi enviado, muda o próprio pedido; senão põe um pedido novo na fila
function mudarCoq(id, mud, extras = []) {
  const c = coqLista().find((x) => x.id === id); if (!c) return;
  const f = filaCoq(), i = f.findIndex((x) => x.op === 'gravar' && x.c.id === id);
  if (i >= 0) { Object.assign(f[i].c, mud); f[i].extras = [...(f[i].extras || []), ...extras]; }
  else f.push({ fid: crypto.randomUUID(), op: 'gravar', c: { id, lat: c.lat, lon: c.lon, precisao_m: c.precisao_m, estado: c.estado, local: c.local, observacao: c.observacao, marcado_em: c.marcado_em,
    tratamento: c.tratamento ?? null, cachos: c.cachos ?? null, cocos: c.cocos ?? null, ...mud }, foto: false, extras });
  LS.set('filaCoq', f); actSync(); desenharCoq(); verCoq(id); sincronizar(true);
}
function estadoCoq(id, estado) {
  const c = coqLista().find((x) => x.id === id); if (!c || c.estado === estado) return verCoq(id);
  if (estado === 'retirado' && !confirm('Este coqueiro já não existe? O ponto fica guardado, mas deixa de contar nos coqueiros.')) return;
  mudarCoq(id, { estado });
}
function marcaCoq(id, k) { const c = coqLista().find((x) => x.id === id); if (c) mudarCoq(id, { [k]: !c[k] }); }
async function guardarExtrasCoq(id, fotos) {           // fotografias a mais ficam no telefone até haver rede (coq-<id>-<chave>)
  const ks = [];
  for (const b of fotos || []) { const k = `coq-${id}-${crypto.randomUUID().slice(0, 8)}`; try { await FOTOS.guardar(k, b); } catch { S.fotosMem = { ...(S.fotosMem || {}), [k]: b }; } ks.push(k); }
  return ks;
}
async function juntarFotoCoq(id, foto) {
  const c = coqLista().find((x) => x.id === id); if (!c) return;
  if (1 + (c.fotos_extra || []).length + (c.porEnviarExtras || 0) >= MAX_FOTOS_COQ) return aviso('Este coqueiro já tem 3 fotografias.', 'erro');
  mudarCoq(id, {}, await guardarExtrasCoq(id, [foto])); aviso('Fotografia juntada.', 'ok');
}
async function removerCoq(id) {
  if (!confirm('Remover este coqueiro (marcado por engano)?')) return;
  const f = filaCoq(), novo = f.some((x) => x.op === 'gravar' && x.c.id === id && x.foto);
  if (novo) { LS.set('filaCoq', f.filter((x) => !(x.op === 'gravar' && x.c.id === id))); try { await FOTOS.apagar('coq-' + id); } catch {} }
  else LS.set('filaCoq', [...f.filter((x) => !(x.op === 'gravar' && x.c.id === id)), { fid: crypto.randomUUID(), op: 'remover', id }]);
  fecharFolha(); actSync(); desenharCoq(); sincronizar(true);
}
function apagarUltimoCoq() {
  const l = coqLista().filter((c) => c.meu || c.porEnviar); if (!l.length) return;
  removerCoq(l.reduce((m, c) => (c.marcado_em > m.marcado_em ? c : m)).id);
}
async function enviarCoq() {
  const iguCoq = (x) => (y) => y.fid === x.fid;
  L: for (const x of filaCoq()) {
    let r;
    if (x.op === 'gravar') {
      let caminho = null;
      if (x.foto) {
        let b = null; try { b = await FOTOS.ler('coq-' + x.c.id); } catch {} b = b || S.fotosMem?.['coq-' + x.c.id] || null;
        if (b) { caminho = `${S.perfil.id}/${x.c.id}.jpg`; const up = await sb.storage.from('coqueiros-fotos').upload(caminho, b, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; marcarRecusa('filaCoq', x, erroFoto(up.error), 'coqueiros-fotos', iguCoq(x)); continue L; } }
      }
      const extras = [];
      for (const k of x.extras || []) {
        let b = null; try { b = await FOTOS.ler(k); } catch {} b = b || S.fotosMem?.[k] || null; if (!b) continue;
        const cam = `${S.perfil.id}/${k.slice(4)}.jpg`, up = await sb.storage.from('coqueiros-fotos').upload(cam, b, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; marcarRecusa('filaCoq', x, erroFoto(up.error), 'coqueiros-fotos', iguCoq(x)); continue L; }
        extras.push(cam);
      }
      r = await sb.rpc('gravar_coqueiro2', { p_id: x.c.id, p_lat: x.c.lat, p_lon: x.c.lon, p_precisao: x.c.precisao_m, p_estado: x.c.estado, p_local: x.c.local, p_obs: x.c.observacao, p_foto: caminho, p_em: x.c.marcado_em,
        p_tratamento: x.c.tratamento ?? null, p_cachos: x.c.cachos ?? null, p_cocos: x.c.cocos ?? null, p_fotos_extra: extras });
    } else r = await sb.rpc('remover_coqueiro', { p_id: x.id });
    if (r.error && erroPassageiro(r.error)) return r.error.message;
    if (r.error) { marcarRecusa('filaCoq', x, r.error, 'coqueiros', iguCoq(x)); continue; }
    LS.set('filaCoq', filaCoq().filter((y) => y.fid !== x.fid));
    if (x.op === 'gravar' && x.foto) try { await FOTOS.apagar('coq-' + x.c.id); } catch {}
    for (const k of (x.op === 'gravar' && x.extras) || []) try { await FOTOS.apagar(k); } catch {}
  }
  await carregarCoq();
  return null;
}
// tabela para o Excel: separador ";" e BOM (o Excel em português abre com as colunas e os acentos certos)
function descarregarCoq() {
  const cel = (v) => { const t = String(v ?? ''); return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const T = (x) => (window.trEN ? window.trEN(x) : x);
  const dt = (t) => (t ? new Date(t).toLocaleString('pt-PT', { timeZone: 'Africa/Maputo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '') : '');
  const sn = (v) => (v == null ? '' : T(v ? 'sim' : 'não'));
  const cab = ['Nº', 'Latitude', 'Longitude', 'Precisão do GPS (m)', 'Estado', 'Precisa de tratamento', 'Tem cachos', 'Tem cocos', 'Local', 'Observação', 'Marcado em', 'Marcado por', 'Fotografias'];
  const linhas = coqLista().map((c) => [c.n ?? '', c.lat.toFixed(7), c.lon.toFixed(7), c.precisao_m ?? '', T(TXT_COQ[c.estado] || c.estado), sn(c.tratamento), sn(c.cachos), sn(c.cocos), c.local, c.observacao, dt(c.marcado_em), c.marcado_por_nome || '',
    c.porEnviar ? T('no telefone') : (c.foto_path ? 1 : 0) + (c.fotos_extra || []).length]);
  const csv = '﻿' + [cab.map(T), ...linhas].map((l) => l.map(cel).join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `Coqueiros_fora_de_campo_${hojeISO().replace(/-/g, '')}.csv`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
// ---------- medição com a vara de 1 m na fotografia (v104, 23/10/2026, Valdo; desafio do Dalmar de 23/10 08:13) ----------
// Em teste: técnicos, supervisores e gestor nas plantas do Mapa das plantas; nos coqueiros do ACE só o gestor (o director vê).
// A vara fica encostada ao tronco; na fotografia toca-se no fundo e no topo da vara (escala), depois na base e no topo da planta
// (altura), nos dois lados do tronco (diâmetro) e nas pontas da copa (largura). Cada medição guarda a fotografia, a data e quem mediu;
// a ficha mostra o crescimento entre o penúltimo e o último registo (Valdo). Sem rede: fila "filaMed", fotografia em IndexedDB med-<id>.
const VARA_CM = 100;
const PASSOS_VARA = [
  { k: 'vara', cor: '#d32f2f', a: 'Toque no fundo da vara', b: 'Toque no topo da vara (1 m)' },
  { k: 'altura', cor: '#2e7d32', a: 'Toque na base da planta (no chão)', b: 'Toque no topo da planta (ponta da folha mais alta)' },
  { k: 'diametro', cor: '#ef6c00', a: 'Toque num lado do tronco', b: 'Toque no outro lado do tronco', saltar: true },
  { k: 'copa', cor: '#1565c0', a: 'Toque na ponta da folha mais à esquerda', b: 'Toque na ponta da folha mais à direita', saltar: true },
];
const TXT_MED = { altura: 'Altura', diametro: 'Diâmetro do tronco', copa: 'Largura da copa' };
const filaMed = () => LS.get('filaMed', []);
const medLocais = (alvo) => {                            // do servidor (guardadas no telefone) + as que estão na fila
  const sv = ((LS.get('medicoes', {}) || {})[alvo] || []), fila = filaMed().filter((m) => m.alvo === alvo).map((m) => ({ ...m, porEnviar: true }));
  return [...fila, ...sv.filter((x) => !fila.some((f) => f.id === x.id))].sort((a, b) => (a.medido_em < b.medido_em ? 1 : -1));
};
const fmtCm = (v) => (v == null ? '—' : v >= 100 ? `${(v / 100).toLocaleString(LOC, { maximumFractionDigits: 2 })} m` : `${Math.round(v)} cm`);
const difCm = (a, b) => (a == null || b == null ? null : a - b);
const sinal = (v) => (v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmtCm(Math.abs(v))}`);
async function carregarMed(r) {
  if (!navigator.onLine) return;
  const q = await sb.rpc('medicoes_alvo', { p_tipo: r.tipo, p_alvo: r.alvo, p_area: r.area || null });
  if (!q.error && Array.isArray(q.data)) { const t = LS.get('medicoes', {}) || {}; t[r.alvo] = q.data; LS.set('medicoes', t); }
}
function crescimentoMed(l) {                             // último − penúltimo registo
  if (l.length < 2) return '';
  const u = l[0], p = l[1], dias = Math.max(0, Math.round((new Date(u.medido_em) - new Date(p.medido_em)) / 864e5));
  return `<div class="msg ok"><b>Crescimento entre o penúltimo e o último registo</b><br><span>${fmtData(p.medido_em.slice(0, 10))} → ${fmtData(u.medido_em.slice(0, 10))} (${dias} dias)</span><br>
    <span>Altura</span>: <b>${sinal(difCm(u.altura_cm, p.altura_cm))}</b> · <span>Diâmetro</span>: <b>${sinal(difCm(u.diametro_cm, p.diametro_cm))}</b> · <span>Copa</span>: <b>${sinal(difCm(u.copa_cm, p.copa_cm))}</b></div>`;
}
function linhasMed(l) {
  if (!l.length) return '<p class="pequeno">Ainda sem medições.</p>';
  return l.map((m) => `<div class="lin" style="flex-wrap:wrap"><span>${fmtData(m.medido_em.slice(0, 10))}${m.medido_por_nome ? ` · <span class="sem-trad">${esc(m.medido_por_nome)}</span>` : ''}</span>
    <b>A ${fmtCm(m.altura_cm)} · D ${fmtCm(m.diametro_cm)} · C ${fmtCm(m.copa_cm)}</b>
    ${m.porEnviar ? '<span class="pequeno">No telefone: é enviado quando houver rede.</span>' : m.foto_path ? `<button class="chip" onclick="verFoto('medicoes-fotos','${esc(m.foto_path)}')">📷</button>` : ''}</div>`).join('');
}
function ecraVara(r) {
  S.vara = { ...r, pts: [], saltou: {}, foto: null, img: null, toque: null };
  rascGuardar('rascVara', { tipo: r.tipo, alvo: r.alvo, area: r.area || null, nome: r.nome, perfil: S.perfil?.id, camara: false });
  // v106 (23/10/2026, Valdo): por enquanto só testam ele e o Dalmar (gestores); depois abre-se a técnicos e supervisores
  const pode = r.tipo === 'coqueiro' ? escreveCoq() : S.perfil?.papel === 'gestor';
  const desenha = () => {
    const l = medLocais(r.alvo);
    folha(`<h2>📏 <span>${pode ? 'Medir com a vara' : 'Medições com a vara'}</span> · <span>${esc(r.nome)}</span></h2>${r.camara ? AVISO_CAMARA : ''}
      <p class="pequeno"><b>🧪 <span>Teste</span></b> · <span>Encoste a vara de 1 m ao tronco e tire a fotografia de frente, a uns metros, com a planta inteira na imagem.</span></p>
      ${crescimentoMed(l)}
      <div class="cartao"><h2 style="margin:0 0 6px">Medições</h2>${linhasMed(l)}</div>
      ${pode ? `${campoFoto('vr-foto', 'Fotografia com a vara (obrigatória)')}
      <div id="vr-zona" style="display:none;margin-top:8px">
        <div class="msg info" id="vr-passo" style="min-height:3.2em"></div>
        <canvas id="vr-cv" style="width:100%;touch-action:none;border-radius:10px;background:#000"></canvas>
        <div class="chips"><button class="chip" id="vr-desf">↶ Desfazer ponto</button><button class="chip" id="vr-saltar" style="display:none">Não dá para medir</button></div>
        <div class="cartao" id="vr-res"></div>
        <button class="btn" id="vr-gravar">Gravar a medição</button>
      </div>` : ''}
      <button class="btn sec" onclick="LS.del('rascVara');voltarVara()">Voltar</button>`);
    if (!pode) return;
    ligarFoto('vr-foto', 'rascVara', (foto) => { if (!foto) return; S.vara.foto = foto; S.vara.pts = []; S.vara.saltou = {}; carregarImgVara(foto); });
    $('#vr-desf').onclick = () => { const V = S.vara; if (!V.pts.length) return; const ult = V.pts.pop(); if (ult === null) V.pts.pop(); desenharVara(); };
    $('#vr-saltar').onclick = () => { const V = S.vara, i = V.pts.length, p = PASSOS_VARA[i >> 1]; if (!p?.saltar || i % 2) return; V.pts.push(null, null); V.saltou[p.k] = true; desenharVara(); };
    $('#vr-gravar').onclick = gravarVara;
    const cv = $('#vr-cv');
    const pos = (e) => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
    // tocar = novo ponto; arrastar (a partir de um ponto já marcado) = acertar esse ponto. Assim dois pontos podem ficar perto (tronco fino).
    cv.onpointerdown = (e) => {
      const V = S.vara; if (!V.img) return; const [x, y] = pos(e), b = cv.getBoundingClientRect();
      let perto = -1, dm = 22; V.pts.forEach((q, i) => { if (!q) return; const d = Math.hypot((q[0] - x) * b.width, (q[1] - y) * b.height); if (d < dm) { dm = d; perto = i; } });
      V.toque = { x: e.clientX, y: e.clientY, perto, arrasta: false }; cv.setPointerCapture(e.pointerId);
    };
    cv.onpointermove = (e) => {
      const V = S.vara, t = V.toque; if (!t || t.perto < 0) return;
      if (!t.arrasta && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 6) return;
      t.arrasta = true; V.pts[t.perto] = pos(e); desenharVara();
    };
    cv.onpointerup = (e) => {
      const V = S.vara, t = V.toque; V.toque = null; if (!t || t.arrasta) return;
      if (V.pts.length < PASSOS_VARA.length * 2) { V.pts.push(pos(e)); desenharVara(); }
    };
    cv.onpointercancel = () => { S.vara.toque = null; };
  };
  desenha();
  carregarMed(r).then(() => { if (S.vara?.alvo === r.alvo && !S.vara.img && $('#vr-zona')) desenha(); });
}
function voltarVara() {
  const V = S.vara || LS.get('rascVara') || {}; S.vara = null;
  if (V.tipo === 'coqueiro') return verCoq(V.alvo);
  if (V.area && S.areas.some((a) => a.id === V.area)) { ecraPlantas(V.area); if (S.pl) { S.pl.sel = V.alvo; mostrarPlanta(); } return; }
  fecharFolha();
}
function carregarImgVara(foto) {
  const img = new Image(); img.onload = () => { S.vara.img = img; $('#vr-zona').style.display = ''; desenharVara(); $('#vr-zona').scrollIntoView({ block: 'start' }); };
  img.src = URL.createObjectURL(foto);
}
function medidasVara() {                                 // em cm, a partir dos pontos (coordenadas da imagem)
  const V = S.vara, img = V.img; if (!img) return {};
  const d = (i) => { const a = V.pts[i], b = V.pts[i + 1]; return a && b ? Math.hypot((a[0] - b[0]) * img.naturalWidth, (a[1] - b[1]) * img.naturalHeight) : null; };
  const vara = d(0); if (!vara) return {};
  const cm = (i) => { const x = d(i); return x == null ? null : (x / vara) * VARA_CM; };
  return { altura: cm(2), diametro: cm(4), copa: cm(6) };
}
function desenharVara() {
  const V = S.vara, cv = $('#vr-cv'); if (!V || !cv || !V.img) return;
  // a fotografia inteira cabe no ecrã (no máximo 65% da altura), para a instrução e os botões ficarem à vista
  const max = cv.parentElement.clientWidth || 320, larg = Math.min(max, Math.round(window.innerHeight * 0.65 * V.img.naturalWidth / V.img.naturalHeight));
  cv.style.width = larg + 'px'; cv.style.display = 'block'; cv.style.margin = '0 auto';
  const k = larg / V.img.naturalWidth, dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(larg * dpr); cv.height = Math.round(V.img.naturalHeight * k * dpr); cv.style.height = Math.round(V.img.naturalHeight * k) + 'px';
  const g = cv.getContext('2d'); g.drawImage(V.img, 0, 0, cv.width, cv.height);
  const W = cv.width, H = cv.height;
  PASSOS_VARA.forEach((p, j) => {
    const a = V.pts[2 * j], b = V.pts[2 * j + 1];
    g.strokeStyle = p.cor; g.fillStyle = p.cor; g.lineWidth = 3 * dpr;
    if (a && b) { g.beginPath(); g.moveTo(a[0] * W, a[1] * H); g.lineTo(b[0] * W, b[1] * H); g.stroke(); }
    for (const q of [a, b]) if (q) { g.beginPath(); g.arc(q[0] * W, q[1] * H, 7 * dpr, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2 * dpr; g.stroke(); g.strokeStyle = p.cor; }
  });
  const i = V.pts.length, p = PASSOS_VARA[i >> 1];
  $('#vr-passo').innerHTML = p ? `<b>${(i >> 1) + 1}/${PASSOS_VARA.length}</b> · <span>${i % 2 ? p.b : p.a}</span>` : '<span>Pontos todos marcados. Arraste um ponto para o acertar.</span>';
  $('#vr-saltar').style.display = p?.saltar && i % 2 === 0 ? '' : 'none';
  const m = medidasVara(), ant = medLocais(V.alvo)[0];
  $('#vr-res').innerHTML = ['altura', 'diametro', 'copa'].map((c) => `<div class="lin"><span>${TXT_MED[c]}</span><b>${fmtCm(m[c])}${ant && m[c] != null && ant[c + '_cm'] != null ? ` <span class="pequeno">(${sinal(m[c] - ant[c + '_cm'])} <span>desde</span> ${fmtData(ant.medido_em.slice(0, 10))})</span>` : ''}</b></div>`).join('');
}
async function gravarVara() {
  const V = S.vara; if (!V) return;
  if (!V.foto) { alert('Tire a fotografia com a vara.'); return; }
  const m = medidasVara();
  if (!m.altura) { alert('Marque a vara e a altura da planta na fotografia.'); return; }
  if (V.pts.length < PASSOS_VARA.length * 2) { alert('Marque também o diâmetro e a copa, ou toque em «Não dá para medir».'); return; }
  const r = { id: crypto.randomUUID(), tipo: V.tipo, alvo: V.alvo, area: V.area || null, altura_cm: Math.round(m.altura * 10) / 10,
    diametro_cm: m.diametro != null ? Math.round(m.diametro * 10) / 10 : null, copa_cm: m.copa != null ? Math.round(m.copa * 10) / 10 : null,
    pontos: V.pts, medido_em: new Date().toISOString(), medido_por_nome: S.perfil?.nome };
  try { await FOTOS.guardar('med-' + r.id, V.foto); } catch { S.fotosMem = { ...(S.fotosMem || {}), ['med-' + r.id]: V.foto }; }
  LS.set('filaMed', [...filaMed(), r]); LS.del('rascVara'); actSync();
  aviso('Medição guardada.', 'ok'); S.vara.img = null; ecraVara({ tipo: V.tipo, alvo: V.alvo, area: V.area, nome: V.nome });
  sincronizar(true);
}
async function enviarMed() {
  for (const m of filaMed()) {
    let b = null; try { b = await FOTOS.ler('med-' + m.id); } catch {} b = b || S.fotosMem?.['med-' + m.id] || null;
    if (!b) { LS.set('filaMed', filaMed().filter((x) => x.id !== m.id)); aviso('Uma medição perdeu a fotografia no telefone. Meça de novo.', 'erro'); continue; }
    const caminho = `${S.perfil.id}/${m.id}.jpg`;
    const up = await sb.storage.from('medicoes-fotos').upload(caminho, b, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; marcarRecusa('filaMed', m, erroFoto(up.error), 'medicoes-fotos'); continue; }
    const r = await sb.rpc('gravar_medicao', { p_id: m.id, p_tipo: m.tipo, p_alvo: m.alvo, p_area: m.area, p_altura: m.altura_cm, p_diametro: m.diametro_cm, p_copa: m.copa_cm,
      p_vara: VARA_CM, p_pontos: m.pontos, p_foto: caminho, p_em: m.medido_em });
    if (r.error && erroPassageiro(r.error)) return r.error.message;
    if (r.error) { marcarRecusa('filaMed', m, r.error, 'medicoes'); continue; }
    LS.set('filaMed', filaMed().filter((x) => x.id !== m.id));
    try { await FOTOS.apagar('med-' + m.id); } catch {}
    if (!r.error) { const t = LS.get('medicoes', {}) || {}; t[m.alvo] = [{ ...m, foto_path: caminho }, ...(t[m.alvo] || []).filter((x) => x.id !== m.id)]; LS.set('medicoes', t); }
  }
  return null;
}
// ---------- plano da equipa e itinerário (23/10/2026, Valdo) ----------
// A partir de 24/10 o Claude aprende como cada activista agrupa os campos (regas, horas, percurso GPS) e no fim da ronda
// prepara o plano da equipa para a ronda seguinte (ferramentas/plano_equipa.py, meta de 140 plantas por pessoa por dia).
// Aprovam o supervisor e depois o Valdo (só aprovar ou recusar com motivo). O itinerário é uma sugestão: o dia de hoje é o
// próximo dia do plano ainda por fazer; regar fora dele pede o motivo (fica no registo da rega).
const ESTADO_PLANO = { por_supervisor: 'À espera do supervisor', por_gestor: 'À espera do gestor', aprovado: 'Aprovado', recusado: 'Recusado' };
const MOTIVOS_IT = ['Falta de água ou do tuk-tuk', 'Pedido do supervisor ou do técnico', 'Campo do itinerário com problema (acesso, produtor ausente)', 'Este campo ficou mais perto', 'Outro motivo'];
const planos = () => LS.get('planos', []) || [];
function itinerarioHoje() {                              // { plano, dia, campos (ids), feitas } ou null
  if (!regaOn()) return null;   // v277: rega desligada
  if (!souActivista() || !S.perfil.activista_id) return null;
  const ri = rondaInfo(S.perfil.activista_id);
  const p = planos().find((x) => x.activista_id === S.perfil.activista_id && x.estado === 'aprovado' && x.ronda === ri.n);
  if (!p) return null;
  const naLista = new Set(S.areas.filter((a) => a.activista_id === S.perfil.activista_id).map((a) => a.id));
  // v248 (20/11/2026, Valdo): um dia do itinerário fechado (com o motivo de cada campo que ficou por regar) passa os campos que
  // ficaram para o dia seguinte do plano; um dia por fechar continua a ser o dia de hoje
  const est = itEstado(p.id), fechados = new Set(est.fechos.map((f) => f.dia_n)), atras = [];
  for (const d of p.dias || []) {
    const ids = d.campos.map((c) => c.area_id).filter((i) => naLista.has(i));
    if (fechados.has(d.n)) { ids.filter((i) => !ri.feitas.has(i) && !atras.includes(i)).forEach((i) => atras.push(i)); continue; }
    const vem = atras.filter((i) => !ri.feitas.has(i));
    if (ids.some((i) => !ri.feitas.has(i)) || vem.length) return { plano: p, dia: d, campos: [...vem, ...ids.filter((i) => !vem.includes(i))], atrasados: new Set(vem), feitas: ri.feitas, total: (p.dias || []).length };
  }
  const resto = atras.filter((i) => !ri.feitas.has(i)), ult = (p.dias || [])[(p.dias || []).length - 1];
  if (resto.length && ult) return { plano: p, dia: ult, campos: resto, atrasados: new Set(resto), feitas: ri.feitas, total: (p.dias || []).length, fim: true };
  return null;
}
// v248: estado do itinerário (servidor + o que ainda está no telefone)
function itEstado(pid) {
  const e = (LS.get('itEstado', {}) || {})[pid] || {}, loc = (LS.get('filaAlt', []) || []).filter((x) => x.tipo === 'it_fecho' && x.plano_id === pid);
  const trab = { ...(LS.get('itTrab', {}) || {})[pid] }; (e.trabalhados || []).forEach((t) => { if (!trab[t.dia_n] || trab[t.dia_n] < t.data) trab[t.dia_n] = t.data; });
  return { fechos: [...(e.fechos || []), ...loc.map((x) => ({ dia_n: x.dia_n, data: x.data, local: true }))], falhas: [...(e.falhas || []), ...loc.flatMap((x) => x.falhas.map((f) => ({ ...f, dia_n: x.dia_n, data: x.data, local: true })))], trab };
}
async function carregarItEstado() {
  if (!souActivista() || !navigator.onLine) return;
  const ri = rondaInfo(S.perfil.activista_id), p = planos().find((x) => x.activista_id === S.perfil.activista_id && x.estado === 'aprovado' && x.ronda === ri.n);
  if (!p) return;
  const r = await sb.rpc('itinerario_estado', { p_plano: p.id }); if (r.error || !r.data) return;
  const o = LS.get('itEstado', {}) || {}; o[p.id] = r.data; LS.set('itEstado', o);
  avisoItPend(true); if ($('#e-hoje')?.classList.contains('on')) desenharHoje();
}
// o dia de hoje do itinerário já teve regas noutro dia e não foi fechado: o motivo dos campos que ficaram é obrigatório
function itPendente() {
  const it = itinerarioHoje(); if (!it || it.fim) return null;
  const d = itEstado(it.plano.id).trab[it.dia.n];
  return d && d < hojeISO() && it.campos.some((i) => !it.feitas.has(i)) ? { it, data: d } : null;
}
function avisoItPend(abrir) {
  const x = itPendente(); if (!x || !abrir || $('#folha').classList.contains('on')) return;
  ecraFechoItinerario(true, x.data);
}
// motivos dos campos do itinerário que ficaram por regar (Valdo, 20/11/2026)
const MOTIVOS_FALHA_IT = [['tuk_tuk', 'O tuk-tuk não veio ou não chegou a tempo'], ['material', 'Faltou material', 'Que material faltou?'],
  ['sem_agua_fonte', 'Não havia água na fonte', 'Qual fonte não tinha água?'], ['sem_vivas', 'O campo não tem plantas vivas'],
  ['produtor', 'O produtor não deixou'], ['sem_acesso', 'Sem acesso ao campo'], ['outro', 'Outro motivo', 'Escreva o motivo']];
const nomeFalhaIt = (k) => (MOTIVOS_FALHA_IT.find((m) => m[0] === k) || [k, k])[1];
function ecraFechoItinerario(obrig = false, data = null) {
  const it = itinerarioHoje(); if (!it) return;
  const L = it.campos.filter((i) => !it.feitas.has(i)), dia = data || hojeISO();
  if (!L.length) return;
  const chips = (i) => MOTIVOS_FALHA_IT.map(([k, t]) => `<button class="chip" data-a="${esc(i)}" data-k="${k}">${t}</button>`).join('');
  folha(`<h2>🏁 <span>Fim do dia do itinerário</span></h2>
    <div class="msg ${obrig ? 'aviso' : 'info'}">${obrig ? `<span>No dia</span> ${fmtData(dia)} <span>ficaram campos do itinerário por regar. Diga o motivo de cada um para continuar.</span>` : '<span>Ficaram campos do itinerário de hoje por regar. Diga o motivo de cada um.</span>'} <span>Os campos passam para o dia seguinte do plano.</span></div>
    <label><span>O mesmo motivo para todos os campos (pode mudar cada um a seguir)</span></label><div class="chips" id="fi-todos">${MOTIVOS_FALHA_IT.map(([k, t]) => `<button class="chip" data-k="${k}">${t}</button>`).join('')}</div>
    ${L.map((i) => { const a = S.areas.find((x) => x.id === i) || {};
      return `<div class="cartao fi-campo" data-a="${esc(i)}" style="margin:8px 0"><b class="sem-trad">${esc(a.produtor || i)}</b> <span class="pequeno sem-trad">${esc(i)}</span>
        <div class="chips">${chips(i)}</div><input class="fi-txt" data-a="${esc(i)}" placeholder="" style="display:none;margin-top:6px"></div>`; }).join('')}
    <div id="fi-msg"></div>
    <button class="btn" id="fi-ok">Guardar</button>${obrig ? '' : '<button class="btn sec" onclick="fecharFolha()">Cancelar</button>'}`);
  if (obrig) $('#folha-x').style.display = 'none';
  const escolher = (i, k) => {
    document.querySelectorAll(`.fi-campo[data-a="${CSS.escape(i)}"] .chip`).forEach((c) => c.classList.toggle('on', c.dataset.k === k));
    const m = MOTIVOS_FALHA_IT.find((x) => x[0] === k), inp = document.querySelector(`.fi-txt[data-a="${CSS.escape(i)}"]`);
    inp.style.display = m && m[2] ? '' : 'none'; inp.placeholder = m && m[2] ? m[2] : '';
  };
  document.querySelectorAll('.fi-campo .chip').forEach((b) => b.onclick = () => escolher(b.dataset.a, b.dataset.k));
  document.querySelectorAll('#fi-todos .chip').forEach((b) => b.onclick = () => { document.querySelectorAll('#fi-todos .chip').forEach((c) => c.classList.toggle('on', c === b)); L.forEach((i) => escolher(i, b.dataset.k)); });
  $('#fi-ok').onclick = () => {
    const falhas = [];
    for (const i of L) {
      const k = document.querySelector(`.fi-campo[data-a="${CSS.escape(i)}"] .chip.on`)?.dataset.k, m = MOTIVOS_FALHA_IT.find((x) => x[0] === k);
      const t = document.querySelector(`.fi-txt[data-a="${CSS.escape(i)}"]`).value.trim(), nome = (S.areas.find((x) => x.id === i) || {}).produtor || i;
      if (!m) { $('#fi-msg').innerHTML = `<div class="msg erro"><span>Escolha o motivo de cada campo:</span> <span class="sem-trad">${esc(nome)}</span></div>`; return; }
      if (m[2] && t.length < 3) { $('#fi-msg').innerHTML = `<div class="msg erro"><span>${m[2]}</span> · <span class="sem-trad">${esc(nome)}</span></div>`; return; }
      falhas.push({ area_id: i, motivo: k, texto: m[2] ? t : null });
    }
    const f = LS.get('filaAlt', []); f.push({ id: crypto.randomUUID(), tipo: 'it_fecho', plano_id: it.plano.id, dia_n: it.dia.n, data: dia, falhas }); LS.set('filaAlt', f);
    $('#folha-x').style.display = ''; fecharFolha(); actSync(); sincronizar(true);
    aviso(navigator.onLine ? 'Guardado. Os campos passam para o dia seguinte do plano.' : 'Guardado. É enviado quando houver rede.', 'ok');
    if ($('#e-hoje')?.classList.contains('on')) desenharHoje();
  };
}
function ecraMotivoItinerario(id, it) {
  const a = S.areas.find((x) => x.id === id) || {};
  folha(`<h2>Este campo não está no itinerário de hoje</h2>
    <p class="pequeno"><span class="sem-trad">${esc(a.produtor || '')} · ${esc(a.pr || '')}</span></p>
    <div class="msg info">Itinerário de hoje (dia ${it.dia.n} de ${it.total}): ${it.campos.filter((i) => !it.feitas.has(i)).length} campos por regar. Pode regar este campo, mas diga porquê.</div>
    <label>Porque vai regar este campo?</label><div class="chips" id="it-mot">${MOTIVOS_IT.map((m, k) => `<button class="chip" data-k="${k}">${m}</button>`).join('')}</div>
    <textarea id="it-txt" rows="2" placeholder="Explique (obrigatório em «Outro motivo»)"></textarea>
    <button class="btn" id="it-ok">Continuar</button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Voltar</button>`);
  document.querySelectorAll('#it-mot .chip').forEach((b) => b.onclick = () => document.querySelectorAll('#it-mot .chip').forEach((c) => c.classList.toggle('on', c === b)));
  $('#it-ok').onclick = () => {
    const k = $('#it-mot .chip.on')?.dataset.k, txt = $('#it-txt').value.trim();
    if (k == null) { alert('Escolha o motivo.'); return; }
    if (+k === MOTIVOS_IT.length - 1 && txt.length < 3) { alert('Escreva o motivo.'); return; }
    marcarEntrada(id, MOTIVOS_IT[k] + (txt ? ': ' + txt : ''));
  };
}
// v161 (31/10/2026, Valdo: "é importante"): o activista que não vai para o campo sugerido diz porquê (como no itinerário)
const MOTIVOS_SUG = ['Falta de água ou do tuk-tuk', 'Pedido do supervisor ou do técnico', 'O campo sugerido tem problema (acesso, produtor ausente, sem mudas)', 'Este campo ficou mais perto ou no caminho', 'Outro motivo'];
function sugHoje() {                                       // a sugestão guardada hoje (não a do dia anterior)
  const g = LS.get('sugestao'); if (!g || !g.em) return null;
  const d = new Date(g.em); if (isNaN(d)) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` === hojeISO() ? g : null;
}
// Voltar a regar um campo antes de acabar a ronda (v164, 31/10/2026, Valdo, sugestão do Gelson: "Isto podemos autorizar, mas tem que
// estar claro o motivo… Ele tem que colocar o motivo e é obrigatório"). A rega fica com registos_rega.motivo_repetir.
const MOTIVOS_REP = ['Os campos que faltam não têm mudas ou acesso para o tuk-tuk', 'As plantas deste campo estão a secar', 'Pedido do técnico ou do supervisor', 'Outro motivo'];
function ecraMotivoRepetir(id, ri) {
  const a = S.areas.find((x) => x.id === id) || {};
  folha(`<h2>Este campo já foi regado nesta ronda</h2>
    <p class="pequeno"><span class="sem-trad">${esc(a.produtor || '')} · ${esc(a.pr || '')}</span></p>
    <div class="msg info"><span>Este campo já foi regado na ronda ${ri.n}. Ainda faltam ${ri.total - ri.feitas.size} de ${ri.total} campos da sua lista.</span> <span>Pode voltar a regá-lo, mas tem de dizer porquê. O técnico e o supervisor vêem o motivo.</span></div>
    <label>Porque vai regar este campo outra vez?</label><div class="chips" id="rp-mot">${MOTIVOS_REP.map((m, k) => `<button class="chip" data-k="${k}">${m}</button>`).join('')}</div>
    <textarea id="rp-txt" rows="2" placeholder="Explique (obrigatório em «Outro motivo»)"></textarea>
    <button class="btn" id="rp-ok">Continuar</button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Voltar</button>`);
  document.querySelectorAll('#rp-mot .chip').forEach((b) => b.onclick = () => document.querySelectorAll('#rp-mot .chip').forEach((c) => c.classList.toggle('on', c === b)));
  $('#rp-ok').onclick = () => {
    const k = $('#rp-mot .chip.on')?.dataset.k, txt = $('#rp-txt').value.trim();
    if (k == null) { alert('Escolha o motivo.'); return; }
    if (+k === MOTIVOS_REP.length - 1 && txt.length < 3) { alert('Escreva o motivo.'); return; }
    S.motRep = { id, m: MOTIVOS_REP[k] + (txt ? ': ' + txt : '') };
    marcarEntrada(id);
  };
}
const MOTIVOS_TEC = ['O telemóvel do activista está avariado ou sem bateria', 'O telemóvel do activista não deixa ler a localização', 'O activista não está; a equipa rega com o técnico', 'Outro motivo'];
function ecraRegaPelaEquipa(id) {
  const a = S.areas.find((x) => x.id === id) || {};
  folha(`<h2>Regar pela equipa</h2>
    <p class="pequeno"><span class="sem-trad">${esc(a.produtor || '')} · ${esc(a.pr || '')}</span></p>
    <div class="msg info"><span>Esta rega conta a sério para a ronda da equipa de</span> <b class="sem-trad">${esc(nomeAct(a.activista_id))}</b>. <span>Fica marcada como registada por si, com o motivo. O supervisor e o gestor vêem-na.</span></div>
    <label>Porque regista esta rega pela equipa?</label><div class="chips" id="te-mot">${MOTIVOS_TEC.map((m, k) => `<button class="chip" data-k="${k}">${m}</button>`).join('')}</div>
    <textarea id="te-txt" rows="2" placeholder="Explique (obrigatório em «Outro motivo»)"></textarea>
    <button class="btn" id="te-ok">Continuar</button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Voltar</button>`);
  document.querySelectorAll('#te-mot .chip').forEach((b) => b.onclick = () => document.querySelectorAll('#te-mot .chip').forEach((c) => c.classList.toggle('on', c === b)));
  $('#te-ok').onclick = () => {
    const k = $('#te-mot .chip.on')?.dataset.k, txt = $('#te-txt').value.trim();
    if (k == null) { alert('Escolha o motivo.'); return; }
    if (+k === MOTIVOS_TEC.length - 1 && txt.length < 3) { alert('Escreva o motivo.'); return; }
    S.motTec = { id, m: MOTIVOS_TEC[k] + (txt ? ': ' + txt : '') };
    if (+k === 2 && !presTec(a.activista_id)) return ecraPresencaEquipa(id);   // v171: o activista não está — quem da equipa veio?
    marcarEntrada(id);
  };
}
// v171 (01/11/2026, Valdo: "não existe um botão para fazer a rega… em caso do activista não aparecer"): o técnico/supervisor
// marca quem da equipa veio; o activista fica registado como ausente hoje (presencas.activista_presente = false). Funciona sem rede.
function ecraPresencaEquipa(id) {
  const a = S.areas.find((x) => x.id === id) || {}, act = a.activista_id, l = membrosDe(act);
  folha(`<h2>Quem da equipa veio hoje?</h2>
    <p class="pequeno"><span>Equipa de</span> <b class="sem-trad">${esc(nomeAct(act))}</b></p>
    <div class="msg info"><span class="sem-trad">${esc(nomeAct(act))}</span> <span>fica registado como ausente hoje.</span></div>
    ${l.length ? `<p>Toque no nome de cada pessoa da equipa que está presente.</p>
    <div id="pe-lista">${l.map((m) => `<label class="sem-trad" style="display:flex;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--linha,#ddd);font-size:17px"><input type="checkbox" value="${esc(m.id)}" style="width:24px;height:24px"> ${esc(m.nome)}</label>`).join('')}</div>` : ''}
    <label>${l.length ? 'Outras pessoas que vieram e não estão na lista' : 'Quantas pessoas da equipa vieram hoje?'}<input id="pe-outros" type="number" inputmode="numeric" min="0" max="30" value="0"></label>
    <div class="msg info" id="pe-total"></div>
    <button class="btn" id="pe-ok">Guardar e marcar a entrada</button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Voltar</button>`);
  const conta = () => document.querySelectorAll('#pe-lista input:checked').length + (parseInt($('#pe-outros').value, 10) || 0);
  const mostra = () => { $('#pe-total').innerHTML = `<span>Pessoas da equipa hoje (sem o activista):</span> <b>${conta()}</b>`; };
  document.querySelectorAll('#pe-lista input, #pe-outros').forEach((e) => e.addEventListener('input', mostra)); mostra();
  $('#pe-ok').onclick = () => {
    const presentes = [...document.querySelectorAll('#pe-lista input:checked')].map((x) => x.value), outros = parseInt($('#pe-outros').value, 10) || 0;
    if (outros < 0 || outros > 30) { alert('Escreva um número entre 0 e 30.'); return; }
    if (!presentes.length && !outros && !confirm('Ninguém da equipa veio hoje?')) return;
    const p = LS.get('presTec', {}), presId = crypto.randomUUID(), d = hojeISO();
    p[act] = { data: d, presentes, outros, pessoas: presentes.length + outros, ausente: true }; LS.set('presTec', p);
    const f = LS.get('filaAlt', []).filter((y) => !(y.tipo === 'presencas' && y.activista_id === act && y.data === d));
    f.push({ id: crypto.randomUUID(), tipo: 'presencas', pres_id: presId, activista_id: act, data: d, presentes, outros, ausente: true }); LS.set('filaAlt', f);
    actSync(); sincronizar(true);
    marcarEntrada(id);
  };
}
function ecraMotivoSugestao(id, s, motivoIt) {
  const a = S.areas.find((x) => x.id === id) || {};
  folha(`<h2>Este não é o campo sugerido</h2>
    <p class="pequeno"><span class="sem-trad">${esc(a.produtor || '')} · ${esc(a.pr || '')}</span></p>
    <div class="msg info"><span>A app sugeriu</span> <b class="sem-trad">${esc(s.produtor || '')} · ${esc(s.pr || '')}</b>. <span>Pode regar este campo, mas diga porquê.</span></div>
    <label>Porque vai regar este campo?</label><div class="chips" id="sg-mot">${MOTIVOS_SUG.map((m, k) => `<button class="chip" data-k="${k}">${m}</button>`).join('')}</div>
    <textarea id="sg-txt" rows="2" placeholder="Explique (obrigatório em «Outro motivo»)"></textarea>
    <button class="btn" id="sg-ok">Continuar</button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Voltar</button>`);
  document.querySelectorAll('#sg-mot .chip').forEach((b) => b.onclick = () => document.querySelectorAll('#sg-mot .chip').forEach((c) => c.classList.toggle('on', c === b)));
  $('#sg-ok').onclick = () => {
    const k = $('#sg-mot .chip.on')?.dataset.k, txt = $('#sg-txt').value.trim();
    if (k == null) { alert('Escolha o motivo.'); return; }
    if (+k === MOTIVOS_SUG.length - 1 && txt.length < 3) { alert('Escreva o motivo.'); return; }
    marcarEntrada(id, motivoIt, MOTIVOS_SUG[k] + (txt ? ': ' + txt : ''));
  };
}
function cartaoItinerario() {
  if (!regaOn()) return '';   // v277: rega desligada
  const it = itinerarioHoje(); if (!it) return '';
  const linhas = it.campos.map((i, k) => { const a = S.areas.find((x) => x.id === i) || {}, feito = it.feitas.has(i);
    return `<div class="lin"><span>${feito ? '✓' : `<b>${k + 1}</b>`} <span class="sem-trad">${esc(a.produtor || i)}</span>${it.atrasados?.has(i) && !feito ? ' <span class="pequeno">⏭ <span>do dia anterior</span></span>' : ''}</span><b>${plantasTxt(a)}</b></div>`; }).join('');
  const resta = it.campos.filter((i) => !it.feitas.has(i)).length, hojeTrab = itEstado(it.plano.id).trab[it.dia.n] === hojeISO();
  const fim = resta && hojeTrab && horaTrabalho() >= HORA_LIMITE_INICIO && !LS.get('emCurso') && !it.fim
    ? `<button class="btn aviso" id="b-fim-it" onclick="ecraFechoItinerario()">🏁 <span>Fim do dia: porque ficaram campos por regar</span> (${resta})</button>` : '';
  return `<div class="cartao" id="hoje-itin"><h2>🗺 <span>Itinerário de hoje</span> · <span>dia ${it.dia.n} de ${it.total}</span></h2>${linhas}
    <p class="pequeno">É uma sugestão do plano da equipa. Se regar outro campo, a app pergunta porquê.</p>${fim}
    <div class="chips"><button class="chip" onclick="verItinerarioMapa()">Ver no mapa</button></div></div>`;
}
function verItinerarioMapa() {
  const it = itinerarioHoje(); if (!it) return;
  const pts = it.campos.map((i) => S.areas.find((x) => x.id === i)).filter((a) => a && a.latitude != null).map((a) => [a.latitude, a.longitude]);
  mudar('mapa'); setTimeout(() => { mapa.invalidateSize(); if (pts.length) mapa.fitBounds(pts, { padding: [40, 40], maxZoom: 17 }); }, 50);
}
function marcasItinerario() {                            // números do itinerário de hoje no mapa do activista
  const it = itinerarioHoje(); if (!it || !camada) return;
  it.campos.forEach((i, k) => { const a = S.areas.find((x) => x.id === i); if (!a || a.latitude == null) return;
    L.marker([a.latitude, a.longitude], { interactive: false, icon: L.divIcon({ className: '', iconSize: [22, 22], iconAnchor: [11, 30],
      html: `<div style="width:22px;height:22px;border-radius:11px;background:${it.feitas.has(i) ? '#2e7d32' : '#1e5bd8'};color:#fff;font:700 12px/22px sans-serif;text-align:center;border:2px solid #fff">${it.feitas.has(i) ? '✓' : k + 1}</div>` }) }).addTo(camada); });
}
// supervisor, técnico, gestor, director, M&E: planos das equipas que vêem
const souAprovadorGestor = () => S.perfil?.papel === 'gestor' && S.perfil?.gere_acessos !== false;
// v250 (21/11/2026, Valdo): planos de rondas que a equipa já passou não aparecem (a ronda actual vem do estado dos campos da equipa)
function rondaEquipa(act) { let r = 0; for (const a of S.areas || []) if (a.activista_id === act) { const e = (S.estado || {})[a.id]; if (e && e.ronda > r) r = e.ronda; } return r || null; }
const planoPassado = (p) => { const r = rondaEquipa(p.activista_id); return r != null && p.ronda < r; };
const planosVisiveis = () => planos().filter((p) => !planoPassado(p));
// por aprovar por mim: o supervisor só nos planos das suas equipas (o servidor só o deixa aprovar esses)
const esperaPorMim = (p) => !planoPassado(p) && ((p.estado === 'por_supervisor' && S.perfil?.papel === 'supervisor' && !S.perfil?.ve_tudo && (!Array.isArray(S.visiveis) || S.visiveis.includes(p.activista_id)))
  || (p.estado === 'por_gestor' && souAprovadorGestor()));
const planosPorMim = () => regaOn() ? planos().filter(esperaPorMim) : [];   // v277
const itemPlano = (p) => `<div class="lin" style="flex-wrap:wrap"><span><span class="sem-trad">${esc(p.activista)}</span> · <span>ronda ${p.ronda}</span> · <span>${(p.dias || []).length} dias</span></span>
  <button class="chip" onclick="ecraPlano('${esc(p.id)}')">Ver e aprovar</button></div>`;
// v250 (Valdo: "uma mensagem… dentro do aplicativo, para que eles, quando abrirem, apareça no ecrã"): ao abrir a app, uma vez por dia,
// o supervisor (e o gestor principal) vê os planos que esperam por ele; também ficam no «O meu dia»
function avisoPlanos(tent = 0) {
  if (!regaOn()) return;   // v277: rega desligada
  if (!['supervisor', 'gestor'].includes(S.perfil?.papel) || window.DEMO) return;
  const L = planosPorMim(); if (!L.length) return;
  const chave = hojeISO() + '|' + (S.perfil.id || '');
  if (LS.get('avisoPlanos') === chave) return;
  if ($('#folha')?.classList.contains('on')) { if (tent < 12) setTimeout(() => avisoPlanos(tent + 1), 5000); return; }
  LS.set('avisoPlanos', chave);
  const sup = S.perfil.papel === 'supervisor';
  folha(`<h2>🗺 <span>Planos das equipas por aprovar</span> (${L.length})</h2>
    <div class="msg info" id="pl-aviso">${sup ? '<span>A app preparou o plano da ronda destas equipas: a ordem dos campos, dia a dia. Veja cada plano e aprove-o, ou recuse-o com o motivo. Depois da sua aprovação, o plano vai para o gestor; quando ele aprovar, o activista vê o itinerário no Hoje.</span>'
      : '<span>Os supervisores já aprovaram estes planos. Depois da sua aprovação, o activista vê o itinerário no Hoje.</span>'}</div>
    ${L.map(itemPlano).join('')}
    <p class="pequeno"><span>Também estão em Hoje › O meu dia.</span></p>
    <button class="btn sec" onclick="fecharFolha()">Mais tarde</button>`);
}
function cartaoPlanos() {
  if (!regaOn()) return '';   // v277: rega desligada
  if (souActivista() || !['tecnico', 'supervisor', 'gestor', 'director', 'me'].includes(S.perfil?.papel)) return '';
  const l = planosVisiveis().filter((p) => p.estado !== 'recusado' || Date.now() - new Date(p.recusado_em) < 7 * 864e5); if (!l.length) return '';
  const meus = l.filter(esperaPorMim);
  const lin = (p) => `<div class="lin" style="flex-wrap:wrap"><span><span class="sem-trad">${esc(p.activista)}</span> · <span>ronda ${p.ronda}</span> · <span>${(p.dias || []).length} dias</span></span>
      <span>${esperaPorMim(p) ? '<b style="color:var(--aviso,#b26b00)">Por aprovar por si</b>' : `<span>${ESTADO_PLANO[p.estado] || esc(p.estado)}</span>`} <button class="chip" onclick="ecraPlano('${esc(p.id)}')">Ver</button></span></div>`;
  // v276 (29/11/2026, Valdo: "Porque que os planos depois de aprovados continuam visiveis desta forma?" → opção 1):
  // em cima só os planos que ainda não estão aprovados; os aprovados numa linha fechada que abre ao tocar
  const apr = l.filter((p) => p.estado === 'aprovado'), out = l.filter((p) => p.estado !== 'aprovado');
  return `<div class="cartao" id="hoje-planos"><h2>🗺 <span>Planos das equipas</span>${meus.length ? ` · <span>${meus.length} por aprovar</span>` : ''}</h2>
    ${out.length ? out.map(lin).join('') : '<p class="pequeno" id="pl-nada">Nenhum plano por aprovar.</p>'}
    ${apr.length ? `<details class="pl-apr" id="pl-apr"${S.plApr || window.__TAR_ABERTAS ? ' open' : ''} ontoggle="S.plApr=this.open"><summary><span>Aprovados</span> (${apr.length})</summary>${apr.map(lin).join('')}</details>` : ''}</div>`;
}
function ecraPlano(id) {
  const p = planos().find((x) => x.id === id); if (!p) return;
  const ap = p.aprendizagem || {}, nome = (i) => (S.areas.find((x) => x.id === i) || {}).produtor || i;
  const h = (m) => (m == null ? '—' : `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')}`);
  folha(`<h2>🗺 <span>Plano da equipa</span> · <span class="sem-trad">${esc(p.activista)}</span></h2>
    <p class="pequeno"><span>Ronda ${p.ronda}</span> · <span>${ESTADO_PLANO[p.estado] || esc(p.estado)}</span>${p.supervisor_nome ? ` · <span>Supervisor:</span> <span class="sem-trad">${esc(p.supervisor_nome)}</span> ✓` : ''}${p.gestor_nome ? ` · <span>Gestor:</span> <span class="sem-trad">${esc(p.gestor_nome)}</span> ✓` : ''}</p>
    ${p.estado === 'recusado' ? `<div class="msg erro"><span>Recusado por</span> <span class="sem-trad">${esc(p.recusado_nome || '')}</span>: <span class="sem-trad">${esc(p.recusa_motivo || '')}</span></div>` : ''}
    ${ap.versao === 3 ? cartaoAprPlano(ap) : `<div class="cartao"><h2 style="margin:0 0 6px">O que a equipa fez na ronda ${ap.ronda ?? p.ronda - 1}</h2>
      <div class="lin"><span>Dias de trabalho</span><b>${ap.dias_trabalhados ?? '—'}</b></div>
      <div class="lin"><span>Pessoas por dia</span><b>${ap.pessoas ?? '—'}</b></div>
      <div class="lin"><span>Plantas por dia</span><b>${ap.plantas_por_dia != null ? num(ap.plantas_por_dia) : '—'}</b></div>
      <div class="lin"><span>Início e fim do dia</span><b>${ap.hora_inicio || '—'} – ${ap.hora_fim || '—'}</b></div>
      <div class="lin"><span>Tempo da equipa por planta</span><b>${ap.min_por_planta != null ? Math.round(ap.min_por_planta * 60) + ' s' : '—'}</b></div></div>`}
    <div class="msg info"><span>Meta:</span> ${num(p.capacidade)} <span>plantas por dia</span> (140 × ${p.pessoas} <span>pessoas</span>) · ${(p.dias || []).length} <span>dias</span></div>
    ${p.notas ? `<p class="pequeno">${esc(p.notas)}</p>` : ''}
    ${(p.dias || []).map((d) => d.fim ? diaPlano3(p, d, nome) : `<div class="cartao"><div class="lin"><b>Dia ${d.n}</b><span>${num(d.plantas)} plantas · ${(d.dist_m / 1000).toLocaleString(LOC, { maximumFractionDigits: 1 })} km · ${h(d.minutos)}</span></div>
      <p class="pequeno sem-trad">${d.campos.map((c, k) => `${k + 1}. ${esc(nome(c.area_id))}${c.sem_coordenada ? ' (?)' : ''}`).join(' · ')}</p><div class="pl-falhas" data-n="${d.n}"></div></div>`).join('')}
    <div class="chips"><button class="chip" onclick="verPlanoMapa('${esc(p.id)}')">Ver no mapa</button></div>
    ${blocoMudarPlano(p)}
    ${esperaPorMim(p) ? `<label>Motivo (obrigatório para recusar)<textarea id="pl-mot" rows="2"></textarea></label>
      <button class="btn" onclick="aprovarPlano('${esc(p.id)}', true)">✓ Aprovar</button><button class="btn aviso" onclick="aprovarPlano('${esc(p.id)}', false)">✗ Recusar</button>` : ''}
    ${podeAnularPlano(p) ? `<label>Motivo para anular a aprovação (obrigatório)<textarea id="pl-anul" rows="2"></textarea></label>
      <button class="btn sec" onclick="anularAprovacaoPlano('${esc(p.id)}')">↩️ Anular a minha aprovação</button>
      <p class="pequeno">O plano volta a ficar por aprovar por si. ${p.estado === 'aprovado' ? 'O activista deixa de ver o itinerário até nova decisão.' : ''}</p>` : ''}
    <button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
  if (p.estado === 'aprovado') falhasPlano(p.id);
}
// v256 (22/11/2026, Valdo: "É importante dosear aqui bem o tempo para que não tenham horas ociosas"): planos da versão 3 do gerador.
// Cada dia vai das 06:30 às 14:00; o tempo conta a espera pela água, a rega, a deslocação e as outras esperas, com o que a equipa
// fez nos últimos 30 dias. O último dia da ronda continua com o 1.º dia da ronda seguinte (d.continua / d.continuacao).
const durPl = (m) => (m == null ? '—' : m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')}`);
function cartaoAprPlano(ap) {
  return `<div class="cartao" id="pl-apr"><h2 style="margin:0 0 6px">O que a equipa fez nos últimos 30 dias</h2>
    <div class="lin"><span>Dias com rega</span><b>${ap.n_dias ?? '—'}</b></div>
    <div class="lin"><span>Pessoas por dia</span><b>${ap.pessoas ?? '—'}</b></div>
    <div class="lin"><span>Espera pela água no 1.º campo</span><b>${durPl(ap.e1)}</b></div>
    <div class="lin"><span>Espera pela água nos campos seguintes</span><b>${durPl(ap.en)}</b></div>
    <div class="lin"><span>Rega, por planta</span><b>${ap.mr != null ? Math.round(ap.mr * 60) + ' s' : '—'}</b></div>
    <div class="lin"><span>Deslocação entre campos</span><b>${ap.vel != null ? Math.round(ap.vel) : '—'} m/min · <span>longas</span> ${ap.vlon != null ? Math.round(Math.max(ap.vlon, ap.vel || 0)) : '—'} m/min</b></div>
    <div class="lin"><span>Outras esperas por dia</span><b>${durPl(ap.bias)}</b></div>
    <p class="pequeno"><span>Cada dia vai das 06:30 às 14:00. O tempo de cada dia é calculado com estes números.</span> ${ap.erro != null ? `<span>Nos dias reais da equipa, o cálculo erra em média</span> ±${Math.round(ap.erro)} min.` : ''}</p></div>`;
}
function diaPlano3(p, d, nome) {
  const meta = p.capacidade || 0, pct = meta ? Math.round(100 * d.plantas / meta) : null;
  return `<div class="cartao pl-dia" data-n="${d.n}"><div class="lin"><b>Dia ${d.n} · ${d.inicio} – ${d.fim}</b><span>${num(d.plantas)} plantas${pct != null ? ` (${pct}% <span>da meta</span>)` : ''} · ${(d.dist_m / 1000).toLocaleString(LOC, { maximumFractionDigits: 1 })} km</span></div>
    ${d.continuacao ? `<div class="msg info pequeno">🔁 <span>Continua o último dia da ronda</span> ${p.ronda - 1} (<span>a partir das</span> ${d.inicio}).</div>` : ''}
    <p class="pequeno pl-partes">💧 <span>Espera pela água</span> ${durPl(d.espera_min)} · 🌱 <span>Rega</span> ${durPl(d.rega_min)} · 🚶 <span>Deslocação</span> ${durPl(d.desloc_min)}${d.outras_min ? ` · <span>Outras esperas</span> ${durPl(d.outras_min)}` : ''}</p>
    <p class="pequeno sem-trad">${d.campos.map((c, k) => `${k + 1}. ${esc(c.produtor || nome(c.area_id))} (${num(c.plantas)})${c.sem_coordenada ? ' (?)' : ''}`).join(' · ')}</p>
    ${d.continua ? `<div class="msg info pequeno">🔁 <span>Depois destes campos a ronda</span> ${p.ronda} <span>fica feita: a equipa continua com o dia 1 da ronda</span> ${p.ronda + 1}${d.continua_ate ? ` <span>até às</span> ${d.continua_ate}` : ''}.</div>` : ''}
    <div class="pl-falhas" data-n="${d.n}"></div></div>`;
}
// v248: campos de cada dia do itinerário que ficaram por regar, com o motivo (passaram para o dia seguinte)
async function falhasPlano(pid) {
  if (!navigator.onLine) return;
  const r = await sb.rpc('itinerario_estado', { p_plano: pid }); if (r.error || !r.data) return;
  for (const el of document.querySelectorAll('.pl-falhas')) {
    const n = +el.dataset.n, F = (r.data.falhas || []).filter((f) => f.dia_n === n), fe = (r.data.fechos || []).find((f) => f.dia_n === n);
    if (!fe && !F.length) continue;
    el.innerHTML = `<div class="pequeno" style="margin-top:4px">🏁 <span>Dia fechado a</span> ${fe ? fmtData(fe.data) : '—'}${F.length ? ` · ⏭ <span>passaram para o dia seguinte:</span>` : ` · <span>todos os campos regados</span>`}</div>` +
      F.map((f) => `<div class="pequeno">· <span class="sem-trad">${esc(f.produtor || f.area_id)}</span>: <span>${esc(nomeFalhaIt(f.motivo))}</span>${f.texto ? ` (<span class="sem-trad">${esc(f.texto)}</span>)` : ''}</div>`).join('');
  }
}
// v201 (03/11/2026, Valdo: "Se eu quiser voltar atrás numa aprovação… não está previsto"): o gestor principal anula um plano
// aprovado (volta a «por aprovar pelo gestor»); o supervisor anula a sua aprovação enquanto o gestor ainda não decidiu.
const podeAnularPlano = (p) => (p.estado === 'aprovado' && souAprovadorGestor()) || (p.estado === 'por_gestor' && S.perfil?.papel === 'supervisor' && !S.perfil?.ve_tudo);
async function anularAprovacaoPlano(id) {
  const mot = $('#pl-anul')?.value.trim() || '';
  if (mot.length < 3) { alert('Escreva o motivo para anular a aprovação.'); return; }
  if (!navigator.onLine) { aviso('Precisa de rede para anular a aprovação.', 'erro'); return; }
  const r = await sb.rpc('anular_aprovacao_plano', { p_id: id, p_motivo: mot });
  if (r.error) { aviso(r.error.message, 'erro'); return; }
  const q = await sb.rpc('planos_lista'); if (!q.error && Array.isArray(q.data)) LS.set('planos', q.data);
  aviso('Aprovação anulada. O plano voltou a ficar por aprovar.', 'ok'); ecraPlano(id); if ($('#e-hoje')?.classList.contains('on')) desenharHoje();
}
async function aprovarPlano(id, sim) {
  const mot = $('#pl-mot')?.value.trim() || null;
  if (!sim && (!mot || mot.length < 3)) { alert('Escreva o motivo da recusa.'); return; }
  if (!navigator.onLine) { aviso('Precisa de rede para aprovar ou recusar o plano.', 'erro'); return; }
  const r = await sb.rpc('aprovar_plano', { p_id: id, p_aprovar: sim, p_motivo: mot });
  if (r.error) { aviso(r.error.message, 'erro'); return; }
  const q = await sb.rpc('planos_lista'); if (!q.error && Array.isArray(q.data)) LS.set('planos', q.data);
  aviso(sim ? 'Plano aprovado.' : 'Plano recusado.', 'ok'); ecraPlano(id); if ($('#e-hoje')?.classList.contains('on')) desenharHoje();
}
let camadaPlano = null;
const CORES_DIA = ['#1e5bd8', '#c62828', '#2e7d32', '#ef6c00', '#6a1b9a', '#00838f', '#ad1457', '#5d4037', '#283593', '#827717'];
function verPlanoMapa(id, rasc) {
  const p0 = planos().find((x) => x.id === id); if (!p0) return;
  // v264: «Ver no mapa (com as mudanças)» mostra os dias do plano que está a ser mudado
  const p = rasc && S.edPlano?.id === id ? { ...p0, dias: S.edPlano.dias.filter((d) => d.campos.length).map((d, j) => ({ ...d, n: j + 1 })) } : p0;
  if (rasc && S.edPlano) S.edPlano.motivo = $('#ep-mot')?.value ?? S.edPlano.motivo;
  fecharFolha(); mudar('mapa');
  if (!camadaPlano) camadaPlano = L.layerGroup(); camadaPlano.clearLayers(); camadaPlano.addTo(mapa);
  const pts = [];
  (p.dias || []).forEach((d, j) => {
    const cor = CORES_DIA[j % CORES_DIA.length], ll = d.campos.map((c) => S.areas.find((x) => x.id === c.area_id)).filter((a) => a && a.latitude != null).map((a) => [a.latitude, a.longitude]);
    if (ll.length > 1) L.polyline(ll, { color: cor, weight: 3, opacity: .8 }).addTo(camadaPlano);
    ll.forEach((q, k) => { pts.push(q); L.marker(q, { interactive: false, icon: L.divIcon({ className: '', iconSize: [30, 18], iconAnchor: [15, 26],
      html: `<div style="background:${cor};color:#fff;border-radius:9px;font:700 11px/18px sans-serif;text-align:center;border:1.5px solid #fff;white-space:nowrap">${d.n}·${k + 1}</div>` }) }).addTo(camadaPlano); });
  });
  if (pts.length) setTimeout(() => { mapa.invalidateSize(); mapa.fitBounds(pts, { padding: [40, 40], maxZoom: 16 }); }, 50);
  const el = $('#sug-mapa');
  el.innerHTML = `<div>🗺 <span>Plano da equipa</span> · <span class="sem-trad">${esc(p.activista)}</span> · <span>dia·ordem</span></div><div class="chips">${rasc ? `<button class="chip" id="pm-voltar-ed" onclick="fecharPlanoMapa(); ecraEditarPlano('${esc(p.id)}', true)">✏️ <span>Voltar às mudanças</span></button>` : `<button class="chip" onclick="ecraPlano('${esc(p.id)}')">Ver o plano</button>`}<button class="chip" onclick="fecharPlanoMapa()">Fechar</button></div>`;
  el.style.display = ''; S.planoMapa = true;
  // v222 (09/11/2026, Valdo pelo 💡): no mapa do plano só aparecem os campos do plano; os outros saem para não atrapalhar a análise
  S.planoIds = new Set((p.dias || []).flatMap((d) => d.campos.map((c) => c.area_id))); desenharMapa();
}
// ---------- mudar o plano da equipa na app (v264, 26/11/2026, Valdo: "Preciso de poder alterar o plano dos activistas, em vez de te pedir") ----------
// Quem: o gestor principal e o supervisor da equipa (como na aprovação; nunca as contas de testes). O que: passar campos entre dias,
// mudar a ordem num dia, tirar e acrescentar campos da equipa, dias novos; e pedir um plano novo (a tarefa das 20:10 gera-o).
// O plano fica no estado em que estava (aprovado continua aprovado); cada mudança fica no histórico com o motivo (planos_alteracoes).
// Os dias do itinerário já fechados pelo activista não mudam. O tempo de cada dia recalcula-se com o que a equipa fez (aprendizagem).
const ESTADOS_MUDAR = ['por_supervisor', 'por_gestor', 'aprovado'];
function podeMudarPlano(p) {
  if (!p || !ESTADOS_MUDAR.includes(p.estado) || planoPassado(p) || S.perfil?.so_teste) return false;
  if (p.pode_mudar != null) return !!p.pode_mudar;
  return souAprovadorGestor() || (S.perfil?.papel === 'supervisor' && !S.perfil?.ve_tudo && (!Array.isArray(S.visiveis) || S.visiveis.includes(p.activista_id)));
}
const hmPl = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
const minPl = (t) => { const [h, m] = String(t || '06:30').split(':').map(Number); return h * 60 + (m || 0); };
const posPl = (id) => { const a = S.areas.find((x) => x.id === id); return a && a.latitude != null ? [a.latitude, a.longitude] : null; };
// o mesmo cálculo de ferramentas/plano_equipa.py (Equipa.partes): espera pela água, rega, deslocação, outras esperas
function recalcDiaPlano(p, d) {
  const ap = p.aprendizagem || {}, ll = d.campos.map((c) => posPl(c.area_id)).filter(Boolean);
  let dist = 0, desl = 0;
  for (let k = 1; k < ll.length; k++) {
    const m = metros(ll[k - 1], ll[k]); dist += m;
    if (ap.vel) desl += m <= 800 ? m / ap.vel : 800 / ap.vel + (m - 800) / Math.max(ap.vlon || ap.vel, ap.vel);
  }
  d.plantas = d.campos.reduce((t, c) => t + (+c.plantas || 0), 0); d.dist_m = Math.round(dist);
  if (ap.versao === 3) {
    const esp = d.campos.length ? (ap.e1 || 0) + (ap.en || 0) * (d.campos.length - 1) : 0, rega = d.plantas * (ap.mr || 0), out = d.campos.length ? ap.bias || 0 : 0;
    const t = esp + rega + desl + out, ini = d.continuacao ? minPl(d.inicio) : 390;
    Object.assign(d, { espera_min: Math.round(esp), rega_min: Math.round(rega), desloc_min: Math.round(desl), outras_min: Math.round(out), minutos: Math.round(t), inicio: hmPl(ini), fim: hmPl(ini + t) });
  } else if (ap.min_por_planta != null) d.minutos = Math.round(d.plantas * ap.min_por_planta);
  return d;
}
async function ecraEditarPlano(id, manter) {
  const p = planos().find((x) => x.id === id); if (!p || !podeMudarPlano(p)) return;
  if (!manter || !S.edPlano || S.edPlano.id !== id) await ecraEditarPlanoIni(id);
  desenharEditarPlano();
}
function desenharEditarPlano() {
  const E = S.edPlano, p = planos().find((x) => x.id === E.id); if (!p) return;
  const motivo = $('#ep-mot') ? $('#ep-mot').value : E.motivo; E.motivo = motivo;
  const daEquipa = new Set(S.areas.filter((a) => a.activista_id === p.activista_id).map((a) => a.id));
  const noPlano = new Set(E.dias.flatMap((d) => d.campos.map((c) => c.area_id)));
  const meta = p.capacidade || 0, livres = E.dias.filter((d) => !E.fechados.has(d.n));
  E.dias.forEach((d) => recalcDiaPlano(p, d));
  const nome = (c) => esc(c.produtor || (S.areas.find((x) => x.id === c.area_id) || {}).produtor || c.area_id);
  const cards = E.dias.map((d, j) => {
    const fech = E.fechados.has(d.n), pct = meta ? Math.round(100 * d.plantas / meta) : null, avisos = [];
    if (d.fim && minPl(d.fim) > 14 * 60) avisos.push(`<span>Passa das 14:00</span> (${d.fim})`);
    d.campos.forEach((c, k) => { if (k) { const a = posPl(d.campos[k - 1].area_id), b = posPl(c.area_id); if (a && b && metros(a, b) > 1500) avisos.push(`<span class="sem-trad">${nome(c)}</span> <span>fica a</span> ${(metros(a, b) / 1000).toLocaleString(LOC, { maximumFractionDigits: 1 })} km <span>do campo anterior</span>`); } });
    const linhas = d.campos.map((c, k) => {
      const fora = !daEquipa.has(c.area_id);
      return `<div class="lin ep-c" data-dia="${j}" data-k="${k}" style="flex-wrap:wrap;gap:4px"><span>${k + 1}. <span class="sem-trad">${nome(c)}</span> (${num(c.plantas)})${posPl(c.area_id) ? '' : ' <span class="pequeno">(<span>sem coordenada</span>)</span>'}${fora ? ' <b style="color:var(--erro,#c62828)"><span>já não é da equipa: tire-o</span></b>' : ''}</span>
        ${fech ? '' : `<span class="ep-ctl" style="display:flex;gap:6px;align-items:center;flex-wrap:nowrap;width:100%">
          <button class="chip ep-sobe" ${k ? '' : 'disabled'} onclick="moverCampoPlano(${j},${k},-1)" title="Subir">↑</button><button class="chip ep-desce" ${k < d.campos.length - 1 ? '' : 'disabled'} onclick="moverCampoPlano(${j},${k},1)" title="Descer">↓</button>
          <select class="ep-sel" style="width:auto;flex:1;min-width:0;margin:0;padding:6px;font-size:13px" onchange="passarCampoPlano(${j},${k},this.value)"><option value="">Passar para…</option>${E.dias.map((x, i) => (i === j || E.fechados.has(x.n) ? '' : `<option value="${i}">Dia ${i + 1}</option>`)).join('')}<option value="novo">Dia novo</option></select>
          <button class="chip ep-tira" onclick="tirarCampoPlano(${j},${k})" title="Tirar do plano">✕</button></span>`}</div>`;
    }).join('') || '<p class="pequeno"><span>Sem campos: este dia sai do plano quando gravar.</span></p>';
    return `<div class="cartao ep-dia" data-j="${j}"><div class="lin"><b>Dia ${j + 1}${d.fim ? ` · ${d.inicio} – ${d.fim}` : ''}</b><span>${num(d.plantas)} <span>plantas</span>${pct != null ? ` (${pct}% <span>da meta</span>)` : ''} · ${(d.dist_m / 1000).toLocaleString(LOC, { maximumFractionDigits: 1 })} km</span></div>
      ${fech ? '<div class="msg info pequeno">🔒 <span>Dia já fechado pelo activista: não muda.</span></div>' : ''}
      ${avisos.length ? `<div class="msg erro pequeno">⚠️ ${avisos.join(' · ')}</div>` : ''}
      ${linhas}${fech ? '' : `<button class="chip ep-mais" onclick="acrescentarCampoPlano(${j})">➕ <span>Acrescentar um campo a este dia</span></button>`}</div>`;
  }).join('');
  const fora = [...daEquipa].filter((i) => !noPlano.has(i)).length;
  folha(`<h2>✏️ <span>Mudar o plano</span> · <span class="sem-trad">${esc(p.activista)}</span></h2>
    <p class="pequeno"><span>Ronda ${p.ronda}</span> · <span>${ESTADO_PLANO[p.estado] || esc(p.estado)}</span> · <span>Meta:</span> ${num(meta)} <span>plantas por dia</span></p>
    <div class="msg info pequeno"><span>Use ↑ ↓ para mudar a ordem, «Passar para…» para mudar o campo de dia e ✕ para o tirar do plano. As horas e os km de cada dia mudam logo.</span>${p.estado === 'aprovado' ? ' <span>O plano continua aprovado: o activista vê o itinerário novo quando o telefone actualizar.</span>' : ''}</div>
    ${cards}
    <div class="chips"><button class="chip" id="ep-novo-dia" onclick="novoDiaPlano()">➕ <span>Dia novo</span></button><button class="chip" id="ep-mapa" onclick="editarPlanoMapa('${esc(p.id)}')">🗺 <span>Mudar no mapa</span></button><button class="chip" onclick="verPlanoMapa('${esc(p.id)}', true)">🗺 <span>Ver no mapa (com as mudanças)</span></button></div>
    ${fora ? `<p class="pequeno">${fora} <span>campos da equipa não estão no plano: acrescente-os no dia que quiser.</span></p>` : ''}
    <label>Porque muda o plano? (obrigatório)<textarea id="ep-mot" rows="2">${esc(motivo || '')}</textarea></label>
    <button class="btn" id="ep-gravar" onclick="gravarEdicaoPlano()">✓ <span>Gravar as mudanças</span></button>
    <button class="btn sec" onclick="S.edPlano=null; ecraPlano('${esc(p.id)}')">Cancelar</button>`);
}
function moverCampoPlano(j, k, dir) { const c = S.edPlano.dias[j].campos; const [x] = c.splice(k, 1); c.splice(k + dir, 0, x); desenharEditarPlano(); }
function passarCampoPlano(j, k, para) {
  if (para === '') return; const D = S.edPlano.dias, [x] = D[j].campos.splice(k, 1);
  if (para === 'novo') D.push({ n: null, campos: [x] }); else D[+para].campos.push(x);
  desenharEditarPlano();
}
function tirarCampoPlano(j, k) { S.edPlano.dias[j].campos.splice(k, 1); desenharEditarPlano(); }
function novoDiaPlano() { S.edPlano.dias.push({ n: null, campos: [] }); desenharEditarPlano(); }
function acrescentarCampoPlano(j) {
  const E = S.edPlano, p = planos().find((x) => x.id === E.id); if (!p) return;
  E.motivo = $('#ep-mot')?.value || E.motivo;
  const noPlano = new Set(E.dias.flatMap((d) => d.campos.map((c) => c.area_id))), d = E.dias[j];
  const ult = d.campos.length ? posPl(d.campos[d.campos.length - 1].area_id) : null;
  const L = S.areas.filter((a) => a.activista_id === p.activista_id && !noPlano.has(a.id))
    .map((a) => ({ a, m: ult && a.latitude != null ? metros(ult, [a.latitude, a.longitude]) : null }))
    .sort((x, y) => (x.m ?? 1e12) - (y.m ?? 1e12));
  folha(`<h2>➕ <span>Acrescentar um campo ao dia</span> ${j + 1}</h2>
    ${L.length ? `<p class="pequeno">${ult ? '<span>Os mais perto do último campo deste dia primeiro.</span>' : ''}</p>` + L.map(({ a, m }) => `<div class="lin ep-add" style="flex-wrap:wrap"><span><span class="sem-trad">${esc(a.produtor || a.id)}</span> · <span class="sem-trad">${esc(a.id)}</span> · ${plantasTxt(a)}${m != null ? ` · ${(m / 1000).toLocaleString(LOC, { maximumFractionDigits: 1 })} km` : ''}</span>
      <button class="chip" onclick="escolherCampoPlano(${j},'${esc(a.id)}')">Acrescentar</button></div>`).join('')
      : '<p><span>Todos os campos da equipa já estão no plano.</span></p>'}
    <button class="btn sec" onclick="desenharEditarPlano()">Voltar</button>`);
}
function escolherCampoPlano(j, id) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  S.edPlano.dias[j].campos.push({ area_id: id, produtor: a.produtor, plantas: plantasN(a), base: plantasN(a), sem_coordenada: a.latitude == null });
  desenharEditarPlano();
}
async function gravarEdicaoPlano() {
  const E = S.edPlano, p = planos().find((x) => x.id === E.id); if (!p) return;
  const mot = ($('#ep-mot')?.value || '').trim(); E.motivo = mot;
  if (mot.length < 3) { alert('Escreva porque muda o plano.'); return; }
  if (!navigator.onLine) { aviso('Precisa de rede para gravar as mudanças do plano.', 'erro'); return; }
  const daEquipa = new Set(S.areas.filter((a) => a.activista_id === p.activista_id).map((a) => a.id));
  if (E.dias.some((d) => d.campos.some((c) => !daEquipa.has(c.area_id)))) { alert('Há campos que já não são da equipa. Tire-os do plano antes de gravar.'); return; }
  const tinhaContinua = (p.dias || []).some((d) => d.continua);
  const dias = E.dias.filter((d) => d.campos.length || E.fechados.has(d.n)).map((d) => recalcDiaPlano(p, JSON.parse(JSON.stringify(d))));
  if (!dias.length) { alert('O plano tem de ter pelo menos um dia com campos.'); return; }
  const usados = new Set(dias.filter((d) => E.fechados.has(d.n)).map((d) => d.n)); let prox = 1;
  dias.forEach((d) => { if (E.fechados.has(d.n)) { prox = Math.max(prox, d.n + 1); return; } while (usados.has(prox)) prox++; d.n = prox; usados.add(prox); prox++; delete d.continua; delete d.continua_ate; });
  if (tinhaContinua) dias[dias.length - 1].continua = true;
  const b = $('#ep-gravar'); if (b) { b.disabled = true; b.textContent = 'A gravar…'; }
  const r = await sb.rpc('editar_plano', { p_id: p.id, p_dias: dias, p_motivo: mot });
  if (r.error) { if (b) { b.disabled = false; b.textContent = '✓ Gravar as mudanças'; } aviso(semRede(r.error) ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : r.error.message, 'erro'); return; }
  const q = await sb.rpc('planos_lista'); if (!q.error && Array.isArray(q.data)) LS.set('planos', q.data);
  if (S.planoEdMapa) fecharPlanoMapa();
  S.edPlano = null; aviso('Plano mudado.', 'ok'); ecraPlano(p.id); if ($('#e-hoje')?.classList.contains('on')) desenharHoje();
}
async function pedirPlanoNovo(id) {
  const mot = ($('#pl-novo-mot')?.value || '').trim();
  if (mot.length < 3) { alert('Escreva porque pede um plano novo.'); return; }
  if (!navigator.onLine) { aviso('Precisa de rede para pedir um plano novo.', 'erro'); return; }
  const r = await sb.rpc('pedir_plano_novo', { p_plano: id, p_motivo: mot });
  if (r.error) { aviso(r.error.message, 'erro'); return; }
  const q = await sb.rpc('planos_lista'); if (!q.error && Array.isArray(q.data)) LS.set('planos', q.data);
  aviso(r.data === 'ja_pedido' ? 'Já há um pedido de plano novo para esta equipa.' : 'Pedido feito. O plano novo é preparado depois das 20:10 e vai para aprovação.', 'ok'); ecraPlano(id);
}
async function cancelarPedidoPlano(id) {
  if (!confirm('Cancelar o pedido de plano novo?')) return;
  if (!navigator.onLine) { aviso('Precisa de rede.', 'erro'); return; }
  const r = await sb.rpc('cancelar_pedido_plano', { p_plano: id }); if (r.error) { aviso(r.error.message, 'erro'); return; }
  const q = await sb.rpc('planos_lista'); if (!q.error && Array.isArray(q.data)) LS.set('planos', q.data);
  aviso('Pedido cancelado.', 'ok'); ecraPlano(id);
}
function blocoMudarPlano(p) {
  const hist = p.n_alteracoes ? `<p class="pequeno" id="pl-hist">✏️ <span>Mudado</span> ${p.n_alteracoes}× · <span>a última por</span> <span class="sem-trad">${esc(p.alterado_nome || '')}</span> ${p.alterado_em ? fmtDataHora(p.alterado_em) : ''}${p.alterado_motivo ? `: <span class="sem-trad">${esc(p.alterado_motivo)}</span>` : ''}</p>` : '';
  if (!podeMudarPlano(p)) return hist;
  return `${hist}<div class="cartao" id="pl-mudar"><h2 style="margin:0 0 6px">✏️ <span>Mudar este plano</span></h2>
    <p class="pequeno"><span>Passe campos entre dias, mude a ordem, tire ou acrescente campos.</span>${p.estado === 'aprovado' ? ' <span>O plano continua aprovado.</span>' : ''}</p>
    <button class="btn" id="pl-editar-mapa" onclick="editarPlanoMapa('${esc(p.id)}')">🗺 <span>Mudar o plano no mapa</span></button>
    <button class="btn sec" id="pl-editar" onclick="ecraEditarPlano('${esc(p.id)}')">📋 <span>Mudar o plano na lista</span></button>
    ${p.pedido_novo_em ? `<div class="msg info pequeno" id="pl-pedido">🔄 <span>Plano novo pedido a</span> ${fmtDataHora(p.pedido_novo_em)}. <span>É preparado depois das 20:10 e vai para aprovação.</span></div>
      <button class="chip" onclick="cancelarPedidoPlano('${esc(p.id)}')">Cancelar o pedido</button>`
      : `<details class="ajuda"><summary>🔄 <span>Pedir um plano novo</span></summary><p class="pequeno"><span>A app prepara um plano novo para esta equipa depois das 20:10, com os dados de hoje. Vai primeiro ao supervisor e depois ao gestor.</span></p>
        <label>Porque pede um plano novo? (obrigatório)<textarea id="pl-novo-mot" rows="2"></textarea></label>
        <button class="btn sec" id="pl-pedir" onclick="pedirPlanoNovo('${esc(p.id)}')">🔄 <span>Pedir um plano novo</span></button></details>`}</div>`;
}
function fecharPlanoMapa() { S.planoMapa = false; S.planoEdMapa = false; S.planoIds = null; $('#sug-mapa')?.classList.remove('pm'); desenharMapa(); if (camadaPlano) { camadaPlano.clearLayers(); mapa.removeLayer(camadaPlano); } mostrarSugFixa(); }
// ---------- mudar o plano no mapa (v269, 27/11/2026, Valdo: "A ideia é remanejar o plano no mapa") ----------
// O mapa mostra os campos da equipa: os do plano com a cor do dia e o número dia·ordem, os outros a cinzento. Em baixo, os dias
// (plantas, % da meta, hora a que acaba). Escolhe-se o dia e cada campo tocado passa para esse dia, no lugar que acrescenta menos
// caminho (Valdo: "A app escolhe"); tocar num campo que já é desse dia tira-o do plano. «Ordem mais curta» refaz a ordem do dia.
// Grava-se com motivo, pela mesma RPC editar_plano (v264). Campos sem coordenada não aparecem no mapa: mudam-se na lista.
async function editarPlanoMapa(id) {
  const p = planos().find((x) => x.id === id); if (!p || !podeMudarPlano(p)) return;
  if (!S.edPlano || S.edPlano.id !== id) await ecraEditarPlanoIni(id);
  else S.edPlano.motivo = $('#ep-mot')?.value ?? S.edPlano.motivo;
  const E = S.edPlano; if (!E) return;
  E.desf = E.desf || [];
  if (E.diaAct == null || E.diaAct >= E.dias.length || E.fechados.has(E.dias[E.diaAct]?.n)) E.diaAct = Math.max(0, E.dias.findIndex((d) => !E.fechados.has(d.n)));
  fecharFolha(); mudar('mapa');
  S.planoMapa = true; S.planoEdMapa = true; S.planoIds = new Set(); desenharMapa();
  if (!camadaPlano) camadaPlano = L.layerGroup(); camadaPlano.addTo(mapa);
  desenharPlanoMapa(true);
}
async function ecraEditarPlanoIni(id) {
  S.edPlano = { id, dias: JSON.parse(JSON.stringify(planos().find((x) => x.id === id).dias || [])), fechados: new Set(), motivo: '' };
  const p = planos().find((x) => x.id === id);
  if (p.estado === 'aprovado' && navigator.onLine) {
    const r = await sb.rpc('itinerario_estado', { p_plano: id });
    if (!r.error && r.data) (r.data.fechos || []).forEach((f) => S.edPlano.fechados.add(f.dia_n));
  }
}
function camposPlanoMapa(p) {
  const E = S.edPlano, ids = new Set(S.areas.filter((a) => a.activista_id === p.activista_id).map((a) => a.id));
  E.dias.forEach((d) => d.campos.forEach((c) => ids.add(c.area_id)));
  return [...ids].map((i) => S.areas.find((a) => a.id === i)).filter(Boolean);
}
function diaDoCampo(id) {
  const D = S.edPlano.dias;
  for (let j = 0; j < D.length; j++) { const k = D[j].campos.findIndex((c) => c.area_id === id); if (k >= 0) return [j, k]; }
  return [-1, -1];
}
function desenharPlanoMapa(enquadrar) {
  const E = S.edPlano, p = planos().find((x) => x.id === E?.id); if (!p || !camadaPlano) return;
  camadaPlano.clearLayers(); E.dias.forEach((d) => recalcDiaPlano(p, d));
  const pts = [], A = camposPlanoMapa(p);
  E.dias.forEach((d, j) => {
    const ll = d.campos.map((c) => posPl(c.area_id)).filter(Boolean);
    if (ll.length > 1) L.polyline(ll, { color: CORES_DIA[j % CORES_DIA.length], weight: j === E.diaAct ? 4 : 2.5, opacity: j === E.diaAct ? .9 : .55, interactive: false }).addTo(camadaPlano);
  });
  for (const a of A) {
    if (a.latitude == null) continue;
    const q = [a.latitude, a.longitude], [j, k] = diaDoCampo(a.id); pts.push(q);
    const cor = j >= 0 ? CORES_DIA[j % CORES_DIA.length] : '#9e9e9e', fech = j >= 0 && E.fechados.has(E.dias[j].n);
    if (Array.isArray(a.poligono) && a.poligono.length > 2)
      L.polygon(a.poligono.map(([lo, la]) => [la, lo]), { color: cor, weight: 1.5, fillColor: cor, fillOpacity: j >= 0 ? .25 : .12, interactive: false }).addTo(camadaPlano);
    const txt = j >= 0 ? `${j + 1}·${k + 1}${fech ? '🔒' : ''}` : '+';
    const mk = L.marker(q, { icon: L.divIcon({ className: '', iconSize: [34, 22], iconAnchor: [17, 11],
      html: `<div class="pm-pt${j === E.diaAct ? ' act' : ''}" data-area="${esc(a.id)}" style="background:${cor}">${txt}</div>` }) });
    mk.on('click', (e) => { L.DomEvent.stopPropagation(e); tocarCampoPlano(a.id); });
    mk.addTo(camadaPlano);
  }
  if (enquadrar && pts.length) setTimeout(() => { mapa.invalidateSize(); const h = ($('#sug-mapa')?.offsetHeight || 160) + 30; mapa.fitBounds(pts, { paddingTopLeft: [40, 60], paddingBottomRight: [40, h], maxZoom: 16 }); }, 50);
  painelPlanoMapa(p, A);
}
function painelPlanoMapa(p, A) {
  const E = S.edPlano, meta = p.capacidade || 0, el = $('#sug-mapa'); if (!el) return;
  const chips = E.dias.map((d, j) => {
    const fech = E.fechados.has(d.n), pct = meta ? Math.round(100 * d.plantas / meta) : null, tarde = d.fim && minPl(d.fim) > 14 * 60;
    return `<button class="chip pm-dia${j === E.diaAct ? ' on' : ''}" data-j="${j}" ${fech ? 'disabled' : `onclick="escolherDiaPlanoMapa(${j})"`} style="border-color:${CORES_DIA[j % CORES_DIA.length]}${j === E.diaAct ? `;background:${CORES_DIA[j % CORES_DIA.length]};color:#fff` : ''}">
      <b>Dia ${j + 1}</b>${fech ? ' 🔒' : ''} · ${num(d.plantas)}${pct != null ? ` · ${pct}%` : ''}${d.fim ? ` · <span class="${tarde ? 'pm-tarde' : ''}">${d.fim}</span>` : ''}</button>`;
  }).join('');
  const dA = E.dias[E.diaAct], semCoord = A.filter((a) => a.latitude == null).length, fora = A.filter((a) => a.latitude != null && diaDoCampo(a.id)[0] < 0).length;
  const avisos = [];
  if (dA?.fim && minPl(dA.fim) > 14 * 60) avisos.push(`<span>Passa das 14:00</span> (${dA.fim})`);
  (dA?.campos || []).forEach((c, k) => { if (k) { const a = posPl(dA.campos[k - 1].area_id), b = posPl(c.area_id); if (a && b && metros(a, b) > 1500) avisos.push(`<span>Campo a</span> ${(metros(a, b) / 1000).toLocaleString(LOC, { maximumFractionDigits: 1 })} km <span>do campo anterior</span> (${E.diaAct + 1}·${k + 1})`); } });
  el.innerHTML = `<div class="lin"><b>✏️ <span>Mudar o plano no mapa</span></b><span class="sem-trad">${esc(p.activista)}</span></div>
    <div class="pm-dias" id="pm-dias">${chips}<button class="chip" id="pm-novo" onclick="novoDiaPlanoMapa()">➕ <span>Dia novo</span></button></div>
    <p class="pequeno" id="pm-dica">${dA ? `<span>Toque num campo para o passar para o</span> <b>Dia ${E.diaAct + 1}</b>. <span>Tocar num campo que já é deste dia tira-o do plano.</span>` : '<span>Todos os dias estão fechados pelo activista.</span>'}${fora ? ` <span>Cinzento: campos da equipa que não estão no plano</span> (${fora}).` : ''}${semCoord ? ` <span>Campos sem coordenada não aparecem no mapa: mude-os na lista.</span> (${semCoord})` : ''}</p>
    ${avisos.length ? `<div class="msg erro pequeno" id="pm-avisos">⚠️ ${avisos.join(' · ')}</div>` : ''}
    <div class="chips"><button class="chip" id="pm-ordem" ${dA && dA.campos.length > 2 ? '' : 'disabled'} onclick="ordemCurtaPlano()">↺ <span>Ordem mais curta</span></button>
      <button class="chip" id="pm-desf" ${E.desf.length ? '' : 'disabled'} onclick="desfazerPlanoMapa()">↶ <span>Desfazer</span></button>
      <button class="chip" id="pm-lista" onclick="planoMapaParaLista()">📋 <span>Ver na lista</span></button>
      <button class="chip" id="pm-gravar" onclick="gravarPlanoMapa()" style="background:var(--verde,#2e7d32);color:#fff">✓ <span>Gravar</span></button>
      <button class="chip" id="pm-sair" onclick="sairPlanoMapa()">Sair</button></div>`;
  el.classList.add('pm'); el.style.display = '';
}
function guardarDesfPlano() { const E = S.edPlano; E.desf.push(JSON.stringify(E.dias)); if (E.desf.length > 40) E.desf.shift(); }
function desfazerPlanoMapa() { const E = S.edPlano; if (!E.desf.length) return; E.dias = JSON.parse(E.desf.pop()); if (E.diaAct >= E.dias.length) E.diaAct = E.dias.length - 1; desenharPlanoMapa(); }
function escolherDiaPlanoMapa(j) { S.edPlano.diaAct = j; desenharPlanoMapa(); }
function novoDiaPlanoMapa() { const E = S.edPlano; guardarDesfPlano(); E.dias.push({ n: null, campos: [] }); E.diaAct = E.dias.length - 1; desenharPlanoMapa(); }
// lugar que acrescenta menos caminho no dia (os campos sem coordenada não contam)
function lugarMaisCurto(campos, q) {
  if (!q || !campos.length) return campos.length;
  let best = campos.length, custo = Infinity;
  for (let k = 0; k <= campos.length; k++) {
    const a = k > 0 ? posPl(campos[k - 1].area_id) : null, b = k < campos.length ? posPl(campos[k].area_id) : null;
    const c = a && b ? metros(a, q) + metros(q, b) - metros(a, b) : a ? metros(a, q) : b ? metros(q, b) : Infinity;
    if (c < custo) { custo = c; best = k; }
  }
  return best;
}
function tocarCampoPlano(id) {
  const E = S.edPlano, dA = E.dias[E.diaAct], a = S.areas.find((x) => x.id === id); if (!a) return;
  const [j, k] = diaDoCampo(id);
  if (j >= 0 && E.fechados.has(E.dias[j].n)) { aviso('Este campo está num dia já fechado pelo activista: não muda.', 'erro'); return; }
  if (!dA) return;
  guardarDesfPlano();
  if (j === E.diaAct) { dA.campos.splice(k, 1); aviso('Campo tirado do plano.', 'ok'); desenharPlanoMapa(); return; }
  let c;
  if (j >= 0) c = E.dias[j].campos.splice(k, 1)[0];
  else c = { area_id: id, produtor: a.produtor, plantas: plantasN(a), base: plantasN(a), sem_coordenada: a.latitude == null };
  dA.campos.splice(lugarMaisCurto(dA.campos, posPl(id)), 0, c);
  desenharPlanoMapa();
}
// ordem mais curta do dia: vizinho mais perto a partir de cada campo + 2-opt; os campos sem coordenada ficam no fim
function ordemCurtaPlano() {
  const E = S.edPlano, d = E.dias[E.diaAct]; if (!d || d.campos.length < 3) return;
  const com = d.campos.filter((c) => posPl(c.area_id)), sem = d.campos.filter((c) => !posPl(c.area_id)), P = com.map((c) => posPl(c.area_id));
  const n = com.length, M = P.map((a) => P.map((b) => metros(a, b))), comp = (o) => o.reduce((t, x, i) => t + (i ? M[o[i - 1]][x] : 0), 0);
  let melhor = null;
  for (let s = 0; s < n; s++) {
    const o = [s], usado = new Set([s]);
    while (o.length < n) { let nx = -1; for (let i = 0; i < n; i++) if (!usado.has(i) && (nx < 0 || M[o[o.length - 1]][i] < M[o[o.length - 1]][nx])) nx = i; o.push(nx); usado.add(nx); }
    let mel = true;
    while (mel) { mel = false; for (let i = 0; i < n - 1; i++) for (let k = i + 1; k < n; k++) { const t = o.slice(0, i).concat(o.slice(i, k + 1).reverse(), o.slice(k + 1)); if (comp(t) < comp(o) - 0.5) { o.splice(0, n, ...t); mel = true; } } }
    if (!melhor || comp(o) < comp(melhor)) melhor = o.slice();
  }
  guardarDesfPlano(); d.campos = melhor.map((i) => com[i]).concat(sem);
  aviso('Dia ordenado pelo caminho mais curto.', 'ok'); desenharPlanoMapa();
}
function planoMapaParaLista() { const id = S.edPlano.id; fecharPlanoMapa(); ecraEditarPlano(id, true); }
function gravarPlanoMapa() {
  const E = S.edPlano, p = planos().find((x) => x.id === E.id); if (!p) return;
  const D = E.dias.filter((d) => d.campos.length);
  folha(`<h2>✓ <span>Gravar as mudanças do plano</span></h2>
    <p class="pequeno"><span class="sem-trad">${esc(p.activista)}</span> · <span>Ronda ${p.ronda}</span></p>
    ${D.map((d, j) => `<div class="lin"><span><b>Dia ${j + 1}</b> · ${d.campos.length} <span>campos</span></span><span>${num(d.plantas)} <span>plantas</span>${d.fim ? ` · ${d.inicio} – ${d.fim}` : ''}</span></div>`).join('')}
    <label>Porque muda o plano? (obrigatório)<textarea id="ep-mot" rows="2">${esc(E.motivo || '')}</textarea></label>
    <button class="btn" id="ep-gravar" onclick="gravarEdicaoPlano()">✓ <span>Gravar as mudanças</span></button>
    <button class="btn sec" onclick="S.edPlano.motivo=$('#ep-mot').value; fecharFolha()">Voltar ao mapa</button>`);
}
function sairPlanoMapa() {
  const E = S.edPlano;
  const ids = (D) => JSON.stringify((D || []).filter((d) => d.campos.length).map((d) => d.campos.map((c) => c.area_id)));
  if (E && ids(E.dias) !== ids(planos().find((x) => x.id === E.id)?.dias) && !confirm('Sair sem gravar? As mudanças do plano perdem-se.')) return;
  const id = E?.id; S.edPlano = null; fecharPlanoMapa(); if (id) ecraPlano(id);
}


// ---------- manutenção das plantas em Quiwia e Farol (v96, 22/10/2026, pedido do Raul via Valdo) ----------
// À parte da rega, para não se confundir campos por regar com campos por fazer: interruptor "💧 Rega / 🌱 Manutenção" no Mapa
// e nos Campos, só para quem tem acesso (o gestor e o supervisor dessas comunidades registam; director e M&E vêem). Todos os
// campos das duas comunidades (na rega ou fora). O supervisor regista quantas plantas TÊM cava-roda e quantas TÊM mulching
// (totais do campo); 100% quando o número bate com as plantas do campo; "Feito" só quando o supervisor marca e as duas estão
// a 100% (Valdo). Funciona sem rede (fila "filaMan", fotografia no telefone até haver rede).
const COR_MAN = { por: '#9e9e9e', curso: '#f9a825', completo: '#8d6e63', feito: '#4e342e', sem: '#cfd8dc' };
const TXT_MAN = { por: 'Por fazer', curso: 'Em curso', completo: 'Completo, por confirmar', feito: 'Feito', sem: 'Sem plantas' };
const temManut = () => !!S.manut?.acesso;
const escreveManut = () => S.manut?.acesso === 'escreve';                 // supervisor das comunidades e gestor: registam e marcam "Feito"
const registaManut = () => ['escreve', 'regista'].includes(S.manut?.acesso);   // + técnico dessas equipas (v99)
// v239 (14/11/2026, Valdo): deixa de haver chefes de manutenção; em Quiwia e Farol a manutenção é registada pelo técnico e pelo supervisor
const modoManut = () => temManut() && S.modo === 'manut';
const filaMan = () => LS.get('filaMan', []);
// fase de teste até ao início (v98, 23/10/2026, Valdo: a manutenção começa a 02/11; até lá o Raul e o Guidion testam)
const avisoTesteManut = () => (S.manut?.teste && S.manut.inicio
  ? `<div class="msg info">🧪 <span>Fase de teste.</span> ${(R_TESTE_MAN(fmtData(S.manut.inicio)))}</div>` : '');
const R_TESTE_MAN = (d) => `<span>A manutenção começa a ${d}. O que se registar antes é teste e deixa de contar nesse dia.</span>`;
// medir a área na manutenção (v97): supervisor e gestor (escrevem) e o técnico dessas equipas; sem limite, ou o gestor de novo
const podeMedirManut = (c) => (registaManut() || (temManut() && S.perfil?.papel === 'tecnico')) && (!temPoligono(c) || S.perfil?.papel === 'gestor');
const pctMan = (v, n) => (!n ? 0 : (v || 0) >= n ? 100 : Math.min(99, Math.round((v || 0) * 100 / n)));
function camposManut() {   // campos do servidor com o que está na fila do telefone por cima
  const f = filaMan();
  return (S.manut?.campos || []).map((c0) => {
    const c = { ...c0 };
    for (const x of f) {
      if (x.area_id !== c.id) continue;
      if (x.tipo === 'reg' && (!c.ultima_em || x.em > c.ultima_em)) {
        c.cavaroda = x.cavaroda; c.mulching = x.mulching; c.ultima = x.data; c.ultima_em = x.em; c.n = (c.n || 0) + 1; c.pendente = true;
        if (x.cavaroda < c.plantas || x.mulching < c.plantas) c.feito = false;
      }
      if (x.tipo === 'feito') { c.feito = x.feito; c.feito_em = x.em; c.pendente = true; }
    }
    return c;
  });
}
function estadoMan(c) {
  if (c.feito) return 'feito';
  if (c.sem_plantas) return 'sem';                       // v208: campo sem plantas (ex.: PR693500-1, vandalizadas por macacos)
  if (c.cavaroda == null) return 'por';
  if (c.plantas > 0 && c.cavaroda >= c.plantas && c.mulching >= c.plantas) return 'completo';
  return 'curso';
}
async function carregarManut() {
  if (!S.perfil || !['gestor', 'supervisor', 'tecnico', 'director', 'me'].includes(S.perfil.papel)) { S.manut = null; LS.del('manut'); mostrarModo(); return; }
  const r = await sb.rpc('manutencao_campos');
  if (r.error) return;
  S.manut = r.data && r.data.acesso ? r.data : null;
  if (S.manut) LS.set('manut', S.manut); else LS.del('manut');
  mostrarModo();
  if (modoManut()) { desenharMapa(); if ($('#e-lista')?.classList.contains('on')) desenharLista(); }
}
function mostrarModo() {
  const tem = temManut() && regaOn(); if (!tem && S.modo === 'manut') S.modo = 'rega';   // v288: sem rega, uma só manutenção na ficha de cada campo
  document.querySelectorAll('.modo-sw').forEach((d) => { d.style.display = tem ? '' : 'none'; d.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b.dataset.m === (S.modo || 'rega')); if (b.dataset.m === 'rega') b.textContent = regaOn() ? '💧 Rega' : '🥥 Campos'; if (b.dataset.m === 'manut') b.textContent = '🌱 Manutenção Quiwia e Farol'; });   /* v287 (Valdo): diz de onde é a manutenção */ });
  const m = modoManut();
  if ($('#leg-rega')) { $('#leg-rega').style.display = m ? 'none' : ''; $('#leg-man').style.display = m ? '' : 'none'; }
  const fl = $('#e-lista .filtros'); if (fl) fl.style.display = m ? 'none' : '';
}
function setModo(m) {
  S.modo = m; LS.set('modo', m); mostrarModo();
  desenharMapa(true); desenharLista();
}
// número e % de campos em cada situação na legenda (v135, 28/10/2026, Valdo)
// v319 (03/12/2026, Valdo: «a percentagem de cada uma das cores. Em função do total»): nº e % de cada cor da legenda
function legendaContagem(c, n, sc) {
  for (const e of document.querySelectorAll('#leg-rega [data-c]')) {
    const k = c[e.dataset.c] || 0;
    e.textContent = n ? `${num(k)} (${Math.round(100 * k / n)}%)` : '';
  }
  const t = $('#leg-tot');
  if (t) t.innerHTML = n ? `<span>Total:</span> <span class="sem-trad">${num(n)}</span> <span>campos</span>` + (sc ? ` · <span class="sem-trad">${num(sc)}</span> <span>sem coordenada (só na lista)</span>` : '') : '';
}
function legendaManut() {
  const l = camposManut(), n = l.length, c = { por: 0, curso: 0, completo: 0, feito: 0, sem: 0 };
  for (const x of l) c[estadoMan(x)]++;
  for (const k of Object.keys(c)) { const e = $('#lm-' + k); if (e) e.textContent = n ? `${num(c[k])} (${Math.round(100 * c[k] / n)}%)` : ''; }
  const sc = l.filter((x) => x.latitude == null).length, t = $('#lm-total');
  if (t) t.innerHTML = n ? `<span>Total:</span> <span class="sem-trad">${num(n)}</span> <span>campos</span>` + (sc ? ` · <span class="sem-trad">${num(sc)}</span> <span>sem coordenada (só na lista)</span>` : '') : '';
}
function desenharMapaManut(enquadrar) {
  legendaManut();
  const pts = [];
  for (const c of camposManut()) {
    if (c.latitude == null) continue;
    const cor = COR_MAN[estadoMan(c)];
    if (temPoligono(c)) L.polygon(c.poligono.map(([x, y]) => [y, x]), { color: cor, weight: 3, fillColor: cor, fillOpacity: .3 }).on('click', (e) => clicarManut(e, c)).addTo(camada);
    L.circleMarker([c.latitude, c.longitude], { radius: temPoligono(c) ? 5 : 8, color: '#fff', weight: 2, fillColor: cor, fillOpacity: .95 }).on('click', (e) => clicarManut(e, c)).addTo(camada);
    pts.push([c.latitude, c.longitude]);
  }
  if (enquadrar && pts.length) mapa.fitBounds(pts, { padding: [30, 30], maxZoom: 15 });
  desenharRotulos();
  $('#ronda-info').style.display = 'none'; $('#b-filtro').style.display = 'none';
  $('#b-perc').style.display = podeVerPercursos() ? '' : 'none';
}
function clicarManut(e, c) {
  if (S.regua) { L.DomEvent.stopPropagation(e); pontoRegua([c.latitude, c.longitude], c.id); return; }
  L.DomEvent.stopPropagation(e); tocarCampo(c, abrirFichaManut);
}
const linhaManut = (c) => `<span>Cava-roda</span> ${num(c.cavaroda || 0)}/${num(c.plantas)} (${pctMan(c.cavaroda, c.plantas)}%) · <span>Mulching</span> ${num(c.mulching || 0)}/${num(c.plantas)} (${pctMan(c.mulching, c.plantas)}%)`;
function desenharListaManut() {
  const f = S.manFiltro ||= { com: '', est: '', txt: '' };
  if (!$('#man-lista')) {
    const coms = S.manut?.comunidades || [];
    $('#lista').innerHTML = `<div class="msg info" style="margin-top:0">🌱 <b>Manutenção</b> · <span>cava-roda e mulching</span> · <span>separada da rega</span></div>${avisoTesteManut()}
      <div class="chips" style="margin:8px 0"><select id="man-com" style="width:auto;margin:0;padding:8px"><option value="">Todas as comunidades</option>${coms.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
      <select id="man-est" style="width:auto;margin:0;padding:8px"><option value="">Todas as situações</option>${Object.entries(TXT_MAN).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}<option value="semcoord">Sem coordenada</option></select>
      <input id="man-txt" placeholder="Procurar produtor ou PR" style="flex:1;min-width:150px;margin:0;padding:8px"></div><div id="man-resumo"></div><div id="man-lista"></div>`;
    $('#man-com').value = f.com; $('#man-est').value = f.est; $('#man-txt').value = f.txt;
    $('#man-com').onchange = () => { f.com = $('#man-com').value; desenharListaManut(); };
    $('#man-est').onchange = () => { f.est = $('#man-est').value; desenharListaManut(); };
    $('#man-txt').oninput = () => { f.txt = $('#man-txt').value; desenharListaManut(); };
  }
  const todos = camposManut(), txt = f.txt.trim().toLowerCase();
  const base = todos.filter((c) => !f.com || c.comunidade === f.com);
  const L2 = base.filter((c) => (!f.est || (f.est === 'semcoord' ? c.latitude == null : estadoMan(c) === f.est)) && (!txt || (c.produtor || '').toLowerCase().includes(txt) || c.id.toLowerCase().includes(txt)))
    .map((c) => ({ c, s: estadoMan(c), d: S.pos && c.latitude != null ? metros(S.pos, [c.latitude, c.longitude]) : null }));
  const ORD = { por: 0, curso: 1, completo: 2, feito: 3, sem: 4 };
  L2.sort((x, y) => (S.pos ? (x.d ?? 1e12) - (y.d ?? 1e12) : ORD[x.s] - ORD[y.s] || String(x.c.produtor).localeCompare(String(y.c.produtor))));
  const cnt = (k) => base.filter((c) => estadoMan(c) === k).length;
  const pl = base.reduce((s, c) => s + (c.plantas || 0), 0), cr = base.reduce((s, c) => s + Math.min(c.cavaroda || 0, c.plantas || 0), 0), mu = base.reduce((s, c) => s + Math.min(c.mulching || 0, c.plantas || 0), 0);
  $('#man-resumo').innerHTML = `<p class="pequeno"><b>${num(cnt('feito'))}</b> <span>feitos</span> · <b>${num(cnt('completo'))}</b> <span>completos por confirmar</span> · <b>${num(cnt('curso'))}</b> <span>em curso</span> · <b>${num(cnt('por'))}</b> <span>por fazer</span>${cnt('sem') ? ` · <b>${num(cnt('sem'))}</b> <span>sem plantas</span>` : ''}${base.some((c) => c.latitude == null) ? ` · <b>${num(base.filter((c) => c.latitude == null).length)}</b> <span>sem coordenada</span>` : ''}<br>
    <span>Plantas com cava-roda</span> ${pctMan(cr, pl)}% · <span>com mulching</span> ${pctMan(mu, pl)}% (${num(pl)} <span>plantas</span>)</p>`;
  $('#man-lista').innerHTML = `<p class="pequeno">${L2.length} campos${S.pos ? ' · ordenados pela distância' : ''}</p>` + L2.slice(0, 300).map(({ c, s, d }) => `<div class="item" data-mid="${esc(c.id)}"><div>
      <div class="nome">${esc(c.produtor || '—')}</div><div class="sub">${esc(c.id)} · ${esc(c.comunidade)} · ${num(c.plantas)} <span>plantas</span>${d != null ? ' · ' + (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km') : ''}${c.latitude == null ? ' · <span>sem coordenada</span>' : ''}</div>
      <div class="sub">${linhaManut(c)}</div></div>${c.activa ? '' : '<span class="tag" style="background:#78909c;margin-right:4px">Fora da rega</span>'}<span class="tag" style="background:${COR_MAN[s]}">${TXT_MAN[s]}</span></div>`).join('');
}
const barraMan = (p, cor) => `<div style="height:10px;background:#eceee9;border-radius:5px;overflow:hidden;margin:4px 0 8px"><i style="display:block;height:100%;width:${p}%;background:${cor}"></i></div>`;
function abrirFichaManut(id, nota = '') {
  const c = camposManut().find((x) => x.id === id); if (!c) return;
  S.fichaAberta = id;
  const n = c.plantas, pc = pctMan(c.cavaroda, n), pm = pctMan(c.mulching, n), s = estadoMan(c), esc_ = escreveManut();
  folha(`${nota}<h2 style="margin-top:0">🌱 ${esc(c.produtor || c.id)}</h2>
    <p class="pequeno">${esc(c.id)} · ${esc(c.comunidade)}${c.activista ? ' · <span>activista:</span> ' + esc(c.activista) : ''}${c.activa ? '' : ' · <b>Fora da rega</b>'}</p>
    <div class="msg info" style="margin-top:6px"><span>Manutenção (cava-roda e mulching), separada da rega.</span></div>${avisoTesteManut()}
    <div class="cartao" style="margin:8px 0">
      <div class="lin"><span>Situação</span><b><span class="tag" style="background:${COR_MAN[s]}">${TXT_MAN[s]}</span></b></div>
      <div class="lin"><span>Plantas do campo</span><b>${num(n)}</b></div>
      <div style="margin-top:8px"><span>Com cava-roda</span>: <b>${num(c.cavaroda || 0)}</b> <span>de</span> ${num(n)} (${pc}%)</div>${barraMan(pc, '#8d6e63')}
      <div><span>Com mulching</span>: <b>${num(c.mulching || 0)}</b> <span>de</span> ${num(n)} (${pm}%)</div>${barraMan(pm, '#8d6e63')}
      ${c.ultima ? `<div class="lin"><span>Último registo</span><b>${fmtData(c.ultima)}</b></div>` : ''}
      ${c.feito ? `<div class="lin"><span>Marcado como feito</span><b>${c.feito_em ? fmtData(String(c.feito_em).slice(0, 10)) : ''}${c.feito_por ? ' · ' + esc(c.feito_por) : ''}</b></div>` : ''}
      ${c.pendente ? '<p class="pequeno">No telefone: é enviado quando houver rede.</p>' : ''}
      ${c.sem_plantas ? `<div class="msg info sem-trad">${esc(c.sem_plantas)}</div>` : ''}
    </div>
    ${registaManut() && !c.sem_plantas ? `<button class="btn" onclick="ecraRegManut('${esc(id)}')">➕ Registar o trabalho</button>` : ''}
    ${esc_ && s === 'completo' ? `<button class="btn" onclick="marcarFeitoManut('${esc(id)}', true)">✓ Marcar como feito</button>` : ''}
    ${esc_ && s !== 'completo' && s !== 'feito' && s !== 'sem' ? `<p class="pequeno">Para marcar como feito, todas as ${num(n)} plantas têm de ter cava-roda e mulching.</p>` : ''}
    ${esc_ && s === 'feito' ? `<button class="btn sec" onclick="marcarFeitoManut('${esc(id)}', false)">Desfazer «Feito»</button>` : ''}
    ${!esc_ && registaManut() && s === 'completo' ? '<p class="pequeno">Completo. Só o supervisor pode marcar como feito.</p>' : ''}
    <div id="man-conc"></div>
    ${podeMedirManut(c) && dentroExp(id) ? notaNavuna(id) : ''}
    ${podeMedirManut(c) && !dentroExp(id) ? `${c.latitude == null ? '<div class="msg info">Este campo ainda não tem coordenada. Vá ao campo com o produtor ou o activista e meça a área: o campo passa a aparecer no mapa.</div>' : ''}<button class="btn sec" onclick="ecraMedir('${esc(id)}')">📐 Medir a área (andar à volta do campo)</button>` : ''}
    ${c.latitude != null ? `<button class="btn sec" onclick="fecharFolha();mudar('mapa');mapa.setView([${c.latitude},${c.longitude}],18)">Ver no mapa</button>` : ''}
    <h3>Registos</h3><div id="man-regs" class="pequeno">${navigator.onLine ? 'A carregar…' : ''}</div>
    <button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
  regsManut(id); if (registaManut()) blocoConclusao(id, '#man-conc');
}
async function regsManut(id) {
  const loc = filaMan().filter((x) => x.tipo === 'reg' && x.area_id === id).map((x) => ({ ...x, local: true, quem: S.perfil?.nome }));
  let serv = (S.manRegs || {})[id] || [];
  if (navigator.onLine) { const r = await sb.rpc('manutencao_registos_campo', { p_area: id }); if (!r.error && Array.isArray(r.data)) { serv = r.data; (S.manRegs ||= {})[id] = serv; } }
  const el = $('#man-regs'); if (!el || S.fichaAberta !== id) return;
  const L2 = [...loc.sort((a, b) => (b.em > a.em ? 1 : -1)), ...serv];
  if (!L2.length) { el.innerHTML = '<span>Ainda sem registos.</span>'; return; }
  el.innerHTML = L2.map((x) => `<div class="lin" style="display:block;padding:6px 0;border-bottom:1px solid #eee">
    <div><b>${fmtData(x.data)}</b> · <span>cava-roda</span> ${num(x.cavaroda)} · <span>mulching</span> ${num(x.mulching)}${x.pessoas != null ? ` · ${num(x.pessoas)} <span>sazonais</span>` : ''}${x.quem ? ' · ' + esc(x.quem) : ''}${x.local ? ' · <span>no telefone</span>' : ''}</div>
    ${x.obs ? `<div class="sem-trad">${esc(x.obs)}</div>` : ''}
    <div class="chips" style="margin-top:4px">${x.foto_path ? `<button class="chip" onclick="verFoto(${String(x.foto_path).startsWith('rega-fotos:') ? `'rega-fotos', '${esc(x.foto_path.slice(11))}'` : `'manutencao-fotos', '${esc(x.foto_path)}'`}, '${esc(fmtData(x.data))}')">📷 <span>Fotografia</span></button>` : ''}
    ${escreveManut() || (registaManut() && (x.local || x.feito_por === S.perfil?.id)) ? `<button class="chip" onclick="removerRegManut('${esc(x.id)}', '${esc(id)}', ${x.local ? 'true' : 'false'})">Remover (engano)</button>` : ''}</div></div>`).join('');
}
function ecraRegManut(id) {
  const c = camposManut().find((x) => x.id === id); if (!c) return;
  const h = hojeISO(); S.manFoto = null;
  folha(`<h2>🌱 Registar o trabalho</h2><p class="pequeno">${esc(c.produtor || '')} · ${esc(c.id)} · ${esc(c.comunidade)} · ${num(c.plantas)} <span>plantas</span></p>
    <label>Data<input id="mn-data" type="date" max="${h}" value="${h}"></label>
    <label>Plantas que já têm cava-roda (total do campo)<input id="mn-cav" type="number" inputmode="numeric" min="0" max="${c.plantas}" value="${c.cavaroda ?? ''}" placeholder="de ${num(c.plantas)}"></label>
    <label>Plantas que já têm mulching (total do campo)<input id="mn-mul" type="number" inputmode="numeric" min="0" max="${c.plantas}" value="${c.mulching ?? ''}" placeholder="de ${num(c.plantas)}"></label>
    <p class="pequeno">Escreva o total de plantas do campo com cada actividade feita (não só as de hoje). Quando os dois números chegarem a ${num(c.plantas)}, o campo fica a 100%.</p>
    <label>Sazonais a trabalhar neste campo hoje (opcional)<input id="mn-pes" type="number" inputmode="numeric" min="0"></label>
    <textarea id="mn-obs" rows="2" placeholder="Observação (opcional)"></textarea>
    ${campoFoto('mn-foto', 'Fotografia do trabalho (obrigatória)')}
    <img id="mn-prev" alt="" style="display:none;width:100%;max-height:180px;object-fit:cover;border-radius:10px;margin-top:8px">
    <button class="btn" onclick="gravarRegManut('${esc(id)}')">Guardar</button><button class="btn sec" onclick="abrirFichaManut('${esc(id)}')">Cancelar</button>`);
  ligarFoto('mn-foto', null, (foto) => { S.manFoto = foto; const img = $('#mn-prev'); if (foto) { img.src = URL.createObjectURL(foto); img.style.display = ''; } else img.style.display = 'none'; });
}
async function gravarRegManut(id) {
  const c = camposManut().find((x) => x.id === id); if (!c) return;
  const data = $('#mn-data').value, n = c.plantas;
  const cav = $('#mn-cav').value === '' ? null : Math.round(+$('#mn-cav').value), mul = $('#mn-mul').value === '' ? null : Math.round(+$('#mn-mul').value);
  const pes = $('#mn-pes').value === '' ? null : Math.round(+$('#mn-pes').value);
  if (!data || data > hojeISO()) return alert('Escolha a data (hoje ou antes).');
  if (cav == null || mul == null) return alert('Escreva quantas plantas têm cava-roda e quantas têm mulching (0 se nenhuma).');
  if (cav < 0 || mul < 0 || (pes != null && pes < 0)) return alert('Os números não podem ser negativos.');
  if (n > 0 && (cav > n || mul > n)) return alert(`O campo tem ${num(n)} plantas. O número não pode passar as plantas do campo.`);
  if ((c.cavaroda != null && cav < c.cavaroda) || (c.mulching != null && mul < c.mulching)) {
    if (!confirm(`O registo anterior tinha ${num(c.cavaroda)} com cava-roda e ${num(c.mulching)} com mulching. Os novos números são mais baixos. Gravar mesmo assim?`)) return;
  }
  if (!S.manFoto) return alert('Tire a fotografia do trabalho.');
  const x = { tipo: 'reg', id: crypto.randomUUID(), area_id: id, data, cavaroda: cav, mulching: mul, pessoas: pes, obs: $('#mn-obs').value.trim() || null, lat: null, lon: null, precisao: null, em: new Date().toISOString() };
  if (S.fix && Date.now() - S.fix.t < 60000) { x.lat = S.fix.coords.latitude; x.lon = S.fix.coords.longitude; x.precisao = Math.round(S.fix.coords.accuracy); }
  try { await FOTOS.guardar('man-' + x.id, S.manFoto); } catch { S.fotosMem = { ...(S.fotosMem || {}), ['man-' + x.id]: S.manFoto }; }
  LS.set('filaMan', [...filaMan(), x]); actSync();
  aviso('Trabalho registado.', 'ok'); abrirFichaManut(id); desenharMapa(); if ($('#man-lista')) desenharListaManut(); sincronizar(true);
}
function marcarFeitoManut(id, v) {
  const c = camposManut().find((x) => x.id === id); if (!c) return;
  if (v && estadoMan(c) !== 'completo') return alert(`Ainda não está completo: todas as ${num(c.plantas)} plantas têm de ter cava-roda e mulching.`);
  if (v && !confirm(`Confirma que as ${num(c.plantas)} plantas do campo têm cava-roda e mulching?`)) return;
  LS.set('filaMan', [...filaMan().filter((y) => !(y.tipo === 'feito' && y.area_id === id)), { tipo: 'feito', id: crypto.randomUUID(), area_id: id, feito: v, em: new Date().toISOString() }]);
  actSync(); abrirFichaManut(id); desenharMapa(); if ($('#man-lista')) desenharListaManut(); sincronizar(true);
}
async function removerRegManut(rid, areaId, local) {
  if (!confirm('Remover este registo (feito por engano)?')) return;
  if (local) { LS.set('filaMan', filaMan().filter((x) => x.id !== rid)); try { await FOTOS.apagar('man-' + rid); } catch {} }
  else {
    if (!navigator.onLine) return aviso('Precisa de rede para remover um registo já enviado.', 'erro');
    const r = await sb.rpc('remover_manutencao', { p_id: rid }); if (r.error) return aviso(r.error.message, 'erro');
    await carregarManut();
  }
  actSync(); abrirFichaManut(areaId); desenharMapa(); if ($('#man-lista')) desenharListaManut();
}
async function enviarManut() {
  let mudou = false;
  for (const x of filaMan()) {
    let r;
    if (x.tipo === 'reg') {
      let foto = null; try { foto = await FOTOS.ler('man-' + x.id); } catch {} foto = foto || S.fotosMem?.['man-' + x.id] || null;
      if (!foto) { aviso('Um registo da manutenção ficou sem fotografia no telefone e não foi enviado. Registe de novo.', 'erro'); LS.set('filaMan', filaMan().filter((y) => y.id !== x.id)); continue; }
      const caminho = `${S.perfil.id}/${x.id}.jpg`;
      const up = await sb.storage.from('manutencao-fotos').upload(caminho, foto, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; marcarRecusa('filaMan', x, erroFoto(up.error), 'manutencao-fotos'); continue; }
      r = await sb.rpc('gravar_manutencao', { p_id: x.id, p_area: x.area_id, p_data: x.data, p_cavaroda: x.cavaroda, p_mulching: x.mulching, p_pessoas: x.pessoas, p_obs: x.obs, p_foto: caminho, p_lat: x.lat, p_lon: x.lon, p_precisao: x.precisao, p_em: x.em });
    } else if (x.tipo === 'feito') r = await sb.rpc('marcar_manutencao_feita', { p_area: x.area_id, p_feito: x.feito, p_em: x.em });
    else r = { error: null };
    if (r.error && erroPassageiro(r.error)) return r.error.message;
    if (r.error) { marcarRecusa('filaMan', x, r.error, 'manutencao'); continue; }
    LS.set('filaMan', filaMan().filter((y) => y.id !== x.id)); mudou = true;
    if (x.tipo === 'reg') try { await FOTOS.apagar('man-' + x.id); } catch {}
  }
  if (mudou) await carregarManut();
  return null;
}
// Hoje: resumo da manutenção (quem tem acesso)
function cartaoManutHoje() {
  if (!temManut() || !regaOn()) return '';   // v288
  const L0 = camposManut(), h = hojeISO(), coms = S.manut.comunidades || [];
  const hoje = L0.filter((c) => c.ultima === h).length;
  return `<div class="cartao"><h2>🌱 <span>Manutenção</span> · ${coms.map(esc).join(', ')}</h2>${avisoTesteManut()}` + coms.map((k) => {
    const b = L0.filter((c) => c.comunidade === k), pl = b.reduce((s, c) => s + (c.plantas || 0), 0);
    const cr = b.reduce((s, c) => s + Math.min(c.cavaroda || 0, c.plantas || 0), 0), mu = b.reduce((s, c) => s + Math.min(c.mulching || 0, c.plantas || 0), 0);
    return `<div class="lin"><span>${esc(k)}</span><b>${num(b.filter((c) => estadoMan(c) === 'feito').length)}/${num(b.length)} <span>feitos</span> · <span>cava-roda</span> ${pctMan(cr, pl)}% · <span>mulching</span> ${pctMan(mu, pl)}%</b></div>`;
  }).join('') + `<div class="lin"><span>Campos com registo hoje</span><b>${num(hoje)}</b></div>
    <button class="btn sec" onclick="setModo('manut');mudar('lista')">Abrir a manutenção</button></div>`;
}

// ---------- lista ----------
// campos sem activista que este utilizador pode atribuir (supervisor e técnico: só os que vê; gestor: todos)
const porAtribuir = () => (S.perfil && ['gestor', 'supervisor', 'tecnico'].includes(S.perfil.papel) ? S.areas.filter((a) => !a.activista_id && meuCampo(a)) : []);
const daMinhaEquipa = (id) => !S.visiveis || S.visiveis.includes(id);
// a proposta vem da base com o NOME do activista; devolve o id (null se não existir ou estiver desactivado)
function propostaId(a) {
  const p = a.activista_proposto; if (!p) return null;
  const t = S.activistas.find((x) => x.id === p || x.nome === p);
  return t && t.activo !== false ? t.id : null;
}
const activo = (t) => t.activo !== false;
function linhaAtribuir(a) {
  const prop = propostaId(a), ok = prop && daMinhaEquipa(prop);
  return `<div class="atrib">${prop ? `Proposta: <b>${esc(nomeAct(prop))}</b>${ok ? '' : ' <span class="pequeno">(fora da sua equipa)</span>'}` : '<span class="pequeno">Sem proposta</span>'}
    <div class="chips">${ok ? `<button class="chip on" data-acc="confirmar" data-id="${esc(a.id)}">✓ Confirmar proposta</button>` : ''}
    <button class="chip" data-acc="outro" data-id="${esc(a.id)}">Escolher outro</button></div></div>`;
}
function confirmarProposta(id) {
  const a = S.areas.find((x) => x.id === id), prop = a && propostaId(a); if (!prop) return;
  a.activista_id = prop; LS.set('areas', S.areas);
  porNaFilaAlt({ tipo: 'atrib', area_id: id, activista_id: a.activista_id });
  aviso(`${a.produtor}: atribuído a ${nomeAct(a.activista_id)}.`, 'ok'); desenharMapa(); desenharLista();
}
// v137 (29/10/2026, sugestão do Raul pelo 💡: "ver os campos que estão sem coordenadas (GPS) a partir da App… induzirmos as equipas a ir fazer"):
// técnico, supervisor e gestor vêem quantos campos da sua lista não têm limite (e quantos nem coordenada) e filtram por eles.
const verLimites = () => PODE_COORD.includes(S.perfil?.papel);
const semCoord = (a) => a.latitude == null && !temPoligono(a);
const soPonto = (a) => a.latitude != null && !temPoligono(a);
function avisoSemLimite(sit) {
  if (!verLimites() || sit === 'semcoord' || sit === 'semlimite') return '';
  const base = listaPropria() && $('#f-ambito').value === 'meus' ? meusCampos() : S.areas;
  const nc = base.filter(semCoord).length, np = base.filter(soPonto).length;
  if (!nc && !np) return '';
  return `<div class="msg info"><b>${num(nc + np)}</b> <span>campos sem limite medido</span>: <b>${num(nc)}</b> <span>sem coordenada</span> · <b>${num(np)}</b> <span>só com o ponto</span>.
    <span>Meça-os no campo: ficha do campo › «📐 Medir a área».</span>
    <div class="chips">${nc ? `<button class="chip" onclick="$('#f-sit').value='semcoord';desenharLista()">📍 Ver sem coordenada</button>` : ''}${np ? `<button class="chip" onclick="$('#f-sit').value='semlimite';desenharLista()">📐 Ver só com o ponto</button>` : ''}</div></div>`;
}
// v213 (07/11/2026, Valdo, proposta de visual C1–C5): procura + «Filtros» (as 4 listas abrem numa folha), filtros rápidos com o
// número, os avisos numa só linha que abre a lista, «Voltar a pôr na rega» e «Retirar vários» no menu ⋯, nome numa linha e
// etiquetas por baixo. Os <select> continuam os mesmos (#f-ambito, #f-com, #f-act, #f-sit): só mudam de sítio.
function devolverFiltros() { const m = $('#f-mais'), g = $('#f-guarda'); if (m && g && m.parentNode !== g) g.appendChild(m); }
function nFiltros() {
  let n = 0;
  if ($('#f-ambito').style.display !== 'none' && $('#f-ambito').value === 'todas') n++;
  if ($('#f-com').value) n++;
  if ($('#f-act').style.display !== 'none' && $('#f-act').value) n++;
  if ($('#f-sit').value && !RAPIDOS.includes($('#f-sit').value)) n++;
  return n;
}
function ecraFiltros() {
  folha(`<h2>Filtros</h2><div id="f-folha"></div>
    <button class="btn" id="f-ver" onclick="fecharFolha()">Ver os campos</button>
    <button class="btn sec" onclick="limparFiltros()">Limpar os filtros</button>`);
  $('#f-folha').appendChild($('#f-mais')); actVerFiltros();
}
function actVerFiltros() { const b = $('#f-ver'); if (b) b.innerHTML = `<span>Ver os campos</span> (${num(S.nLista ?? 0)})`; }
function limparFiltros() {
  $('#f-com').value = ''; $('#f-act').value = ''; $('#f-sit').value = ''; $('#f-txt').value = '';
  if ($('#f-ambito').style.display !== 'none' && listaPropria()) { S.filtro = 'meus'; LS.set('filtroSup', 'meus'); $('#f-ambito').value = 'meus'; desenharMapa(true); }
  desenharLista(); actVerFiltros();
}
const podeVoltarRega = () => ['supervisor', 'gestor', 'tecnico'].includes(S.perfil?.papel);
function ecraAccoesLista() {
  folha(`<h2>Campos · mais acções</h2>
    ${podeVoltarRega() ? `<button class="btn sec" onclick="ecraVoltarRega()">${regaOn() ? '➕ Voltar a pôr um campo na rega' : '➕ Voltar a pôr um campo no projecto'}</button>` : ''}
    ${podeAtribuirVarios() ? `<button class="btn sec" id="b-atr-varios" onclick="fecharFolha();atribuirVarios(true)">👤 Atribuir vários campos a um activista</button>` : ''}
    ${podeRetirarVarios() ? `<button class="btn sec" onclick="fecharFolha();retirarVarios(true)">🗑 ${regaOn() ? 'Retirar vários campos da rega' : 'Retirar vários campos do projecto'}</button>` : ''}`);
}
const RAPIDOS = ['por', 'nunca', 'terminar', 'nolim', 'crpor', 'crcurso', 'crfeito', 'pltpor', 'pltcurso', 'pltfeito', 'pltsob', 'mbfeito', 'mbsem', 'exdentro', 'sem'];
function filtroRapido(v) { $('#f-sit').value = v; desenharLista(); }
// avisos da lista: medições por aprovar, campos sem limite, campos por atribuir
function avisosLista(sit) {
  const r = [];
  if (porAprovar().length) r.push({ n: porAprovar().length, t: porAprovar().length === 1 ? 'medição por aprovar' : 'medições por aprovar', k: 'apr' });
  if (verLimites() && sit !== 'semcoord' && sit !== 'semlimite' && sit !== 'nolim') {
    const base = listaPropria() && $('#f-ambito').value === 'meus' ? meusCampos() : S.areas;
    const n = base.filter((a) => semCoord(a) || soPonto(a)).length; if (n) r.push({ n, t: 'sem limite medido', k: 'lim' });
  }
  if (porAtribuir().length && sit !== 'sem') r.push({ n: porAtribuir().length, t: 'por atribuir', k: 'atr' });
  return r;
}
function ecraAvisosLista() {
  const sit = $('#f-sit').value, r = avisosLista(sit);
  const passo = (k) => k === 'apr' ? `<button class="chip" onclick="ecraPorAprovar()">Ver</button>` : k === 'atr' ? `<button class="chip" onclick="fecharFolha();filtroRapido('sem')">Ver</button>${podeAtribuirVarios() ? `<button class="chip" id="av-atr-varios" onclick="fecharFolha();$('#f-sit').value='sem';atribuirVarios(true)">👤 Atribuir vários de uma vez</button>` : ''}` : '';
  folha(`<h2>Avisos</h2>` + r.map((x) => x.k === 'lim' ? avisoSemLimite('').replace(/onclick="\$\('#f-sit'\)/g, `onclick="fecharFolha();$('#f-sit')`) :
    `<div class="msg info"><b>${num(x.n)}</b> <span>${x.t}</span>. ${passo(x.k)}</div>`).join(''));
}
// v240 (15/11/2026, sugestão do Valdo pelo 💡: "mostrar um resumo por comunidade, por activista, por técnico, por supervisor. E se
// quiser-se ir ao detalhe entra-se no detalhe"): «Resumo por» na lista dos Campos. Com qualquer filtro (nunca recebeu água, por
// regar…), em vez da lista corrida aparece uma linha por grupo com os campos e as plantas vivas; tocar desce um nível:
// Técnico ou Supervisor → Comunidade → Equipa → Campos; Comunidade → Equipa → Campos; Activista → Campos. Um nível com um só
// grupo salta-se sozinho. Só muda a forma de ver; usa os campos que já estão no telefone (funciona sem rede).
const RESUMOS = { com: ['com', 'act'], act: ['act'], tec: ['tec', 'com', 'act'], sup: ['sup', 'com', 'act'] };
const RESUMO_NOME = { com: 'Comunidade', act: 'Activista', tec: 'Técnico', sup: 'Supervisor' };
const podeResumo = () => !!S.perfil && !souActivista() && S.perfil.papel !== 'oficial_me' && !S.selRet;
const chaveResumo = (niv, a) => niv === 'com' ? (a.comunidade || '') : niv === 'act' ? (a.activista_id || '') : niv === 'tec' ? tecDe(a) : supDe(a);
const nomeResumo = (niv, k) => k ? (niv === 'act' ? nomeAct(k) : k) : null;
const semResumo = { com: 'Sem comunidade', act: 'Sem equipa', tec: 'Sem técnico', sup: 'Sem supervisor' };
function setResumo(m) { S.resumo = m; S.resumoCam = []; LS.set('resumoLista', m); desenharLista(); $('#res-por')?.scrollIntoView({ block: 'start' }); }
function resumoAbrir(i) { const g = (S.resumoGrupos || [])[i]; if (!g) return; S.resumoCam = (S.resumoEf || []).concat([{ k: g.k, auto: false }]); desenharLista(); $('#res-por')?.scrollIntoView({ block: 'start' }); }
function resumoVoltar() { const c = (S.resumoEf || []).slice(); while (c.length) { const x = c.pop(); if (!x.auto) break; } S.resumoCam = c; desenharLista(); }
// devolve { html, linhas }: html = cabeçalho (+ grupos); linhas = campos a mostrar (null quando se mostram grupos)
function resumoLista(linhas) {
  if (!podeResumo()) return { html: '', linhas };
  const modo = RESUMOS[S.resumo] ? S.resumo : '';
  const bt = (m, t) => `<button class="${modo === m ? 'on' : ''}" onclick="setResumo('${m}')">${t}</button>`;
  let html = `<div class="res-por" id="res-por"><span class="res-lab">Resumo por</span><div class="res-bts">${bt('', 'Lista')}${Object.keys(RESUMOS).map((m) => bt(m, RESUMO_NOME[m])).join('')}</div></div>`;
  if (!modo) return { html, linhas };
  const niveis = RESUMOS[modo]; let L = linhas; const ef = [];
  const grupos = (niv, LL) => { const M = new Map(); for (const x of LL) { const k = chaveResumo(niv, x.a); if (!M.has(k)) M.set(k, []); M.get(k).push(x); } return M; };
  // caminho escolhido (se um filtro mudou e o grupo já não existe, o caminho corta-se aí)
  for (const passo of S.resumoCam || []) { if (ef.length >= niveis.length) break; const G = grupos(niveis[ef.length], L); if (!G.has(passo.k)) break; ef.push({ k: passo.k, auto: !!passo.auto }); L = G.get(passo.k); }
  // um nível (que não o primeiro) com um só grupo salta-se
  while (ef.length > 0 && ef.length < niveis.length) { const G = grupos(niveis[ef.length], L); if (G.size !== 1) break; const k = [...G.keys()][0]; ef.push({ k, auto: true }); L = G.get(k); }
  S.resumoEf = ef;
  const vivas = (LL) => LL.reduce((t, x) => t + (x.a.vivas || 0), 0);
  const nm = (niv, k) => nomeResumo(niv, k) != null ? `<span class="sem-trad">${esc(nomeResumo(niv, k))}</span>` : `<span>${semResumo[niv]}</span>`;
  if (ef.length) html += `<button class="res-volta" id="res-volta" onclick="resumoVoltar()">‹ ${ef.map((x, i) => (i === 0 ? `<span>${RESUMO_NOME[niveis[0]]}</span>: ` : '') + nm(niveis[i], x.k)).join(' › ')}</button>`;
  html += `<div class="res-tot" id="res-tot"><b>${num(L.length)}</b> <span>${L.length === 1 ? 'campo' : 'campos'}</span> · <b>${num(vivas(L))}</b> <span>plantas vivas</span></div>`;
  if (ef.length >= niveis.length) { S.resumoGrupos = []; return { html, linhas: L }; }
  const niv = niveis[ef.length], G = [...grupos(niv, L)].map(([k, LL]) => ({ k, LL, v: vivas(LL) })).sort((x, y) => y.LL.length - x.LL.length || y.v - x.v || String(x.k).localeCompare(String(y.k)));
  S.resumoGrupos = G.map((g) => ({ k: g.k }));
  const max = Math.max(1, ...G.map((g) => g.LL.length));
  const lista = (arr) => arr.slice(0, 4).map((c) => `<span class="sem-trad">${esc(c)}</span>`).join(' · ') + (arr.length > 4 ? ` · +${arr.length - 4}` : '');
  html += G.map((g, i) => {
    const eq = new Set(g.LL.map((x) => x.a.activista_id).filter(Boolean)), coms = [...new Set(g.LL.map((x) => x.a.comunidade || '').filter(Boolean))].sort();
    const det = niv === 'act' || !eq.size ? '' : ` · <b>${num(eq.size)}</b> <span>${eq.size === 1 ? 'equipa' : 'equipas'}</span>`;
    return `<button class="res-g" data-k="${esc(String(g.k))}" onclick="resumoAbrir(${i})"><span class="res-n"><span class="res-nome">${niv === 'com' ? '📍 ' : ''}${nm(niv, g.k)}</span><b class="res-c">${num(g.LL.length)}</b></span>
      <span class="res-d"><b>${num(g.v)}</b> <span>plantas vivas</span>${det}</span>${niv !== 'com' && coms.length ? `<span class="res-d">📍 ${lista(coms)}</span>` : ''}
      <span class="res-bar"><i style="width:${Math.max(3, Math.round(100 * g.LL.length / max))}%"></i></span></button>`;
  }).join('') + (G.length ? '' : '<p class="pequeno">Sem campos com estes filtros.</p>');
  return { html, linhas: null };
}
// v285: nomes das listas de campos sem a palavra «rega» quando a rega está desligada
function rotulosProj() {
  const f = $('#f-proj'); if (f) [...f.options].forEach((o) => { o.textContent = (o.value === 'rega' ? '' : '🗂 ') + PROJ_TXT[o.value]; });
  const b = $('#b-proj'); if (b) b.textContent = regaOn() ? '🗂 Campos fora da rega' : '🗂 Campos fora da lista activa';
}
function infoExpLista() {   // v309: cartão da área de expansão escolhida, por cima da lista
  const d = $('#exp-info'); if (!d) return;
  const e = !regaOn() && verAct() === 'exp' ? expSel() : null;
  if (!e) { d.style.display = 'none'; d.innerHTML = ''; return; }
  const C = e.campos || [], nr = C.filter((c) => c.na_rega).length;
  const ha = ((+e.area_m2 || areaPontos(e.poligono)) / 10000).toLocaleString(LOC, { maximumFractionDigits: (+e.area_m2 || 0) < 100000 ? 1 : 0 });
  d.style.display = '';
  d.innerHTML = `<div><b>${esc(nomeCurtoExp(e))}</b> · <span>${esc(e.comunidade || 'sem comunidade')}</span> · ${ha} ha</div>
    <div>${C.length} campos dentro da área (${nr} estavam na rega)</div>
    <div class="ex-acc"><a onclick="verExpNoMapa('${esc(e.id)}')">📍 Ver a área no mapa</a> · <a onclick="fichaExpansao('${esc(e.id)}')">Abrir a área de expansão</a></div>`;
}
// v327 (03/12/2026, Valdo: «O módulo de plantio é apenas para as mudas que vão ser plantadas em 2027»; opção 3: «mas os técnicos
// e supervisores têm de poder testar o módulo»): a vista fica sem campos até chegarem os de 2027; o teste faz-se na ficha de cada campo
function infoPltLista() {   // v326: aviso da vista «Plantio (teste)»
  const d = $('#plt-info'); if (!d) return;
  const on = !regaOn() && verAct() === 'plt' && pltVistaTeste();
  d.style.display = on ? '' : 'none';
  d.innerHTML = on ? '🧪 <span>Ainda não há campos da campanha de 2027. Chegam do NAVUNA; o plantio começa em Fevereiro.</span><br><span>Para testar o módulo, abra a ficha de qualquer campo › «🌳 Plantio (teste)». Os testes não contam para as equipas nem nos relatórios.</span>' : '';
}
function desenharLista() {
  infoExpLista(); infoPltLista();
  rotulosProj();
  if (modoManut()) return desenharListaManut();
  { const on = regaOn(), fs = $('#f-sit');   // v279: as situações da rega só com a rega ligada; sem rega, as da cava-roda
    const va = verAct();   // v289
    if (fs) { fs.querySelectorAll('.op-rega').forEach((o) => { o.hidden = !on; }); fs.querySelectorAll('.op-cr').forEach((o) => { o.hidden = on || va !== 'man'; });
      fs.querySelectorAll('.op-mb').forEach((o) => { o.hidden = on || va !== 'morb'; }); fs.querySelectorAll('.op-pl').forEach((o) => { o.hidden = on || va !== 'plt'; }); fs.querySelectorAll('.op-ex').forEach((o) => { o.hidden = on || va !== 'exp' || o.value === 'exfora'; });
      if (fs.selectedOptions[0]?.hidden) fs.value = ''; } }
  const amb = $('#f-ambito').value, com = $('#f-com').value, sit = $('#f-sit').value, txt = $('#f-txt').value.trim().toLowerCase();
  let L2 = (amb === 'meus' && S.perfil?.papel === 'activista') ? minhas() : (amb === 'meus' && listaPropria()) ? meusCampos() : S.areas;
  const pv = verProj() ? S.projVer : 'rega';   // v268: campos fora da rega (só o gestor principal)
  if (pv === 'ret' || pv === 'fora') L2 = projLista(pv); else if (pv === 'proj') L2 = [...L2, ...projLista('proj')];
  const fa = $('#f-act').value; if (fa) L2 = L2.filter((a) => (fa === '__sem' ? !a.activista_id : a.activista_id === fa));
  if (com) { const [c, z] = com.split('|'); L2 = L2.filter((a) => a.comunidade === c && (z === undefined || (a.zona || '') === z)); }
  if (!regaOn() && verAct() === 'plt') L2 = pltVistaTeste() ? [] : L2.filter(campoPlantio);   // v300: só os campos da campanha do plantio; v327: sem campos de 2027, nenhum
  if (!regaOn() && verAct() === 'exp') L2 = L2.filter((a) => naExp(a.id));   // v295 (Valdo, 30/11): só os campos que caem dentro das áreas de expansão
  if (txt) L2 = L2.filter((a) => (a.produtor || '').toLowerCase().includes(txt) || a.pr.toLowerCase().includes(txt));
  const todas = L2.map((a) => ({ a, s: situacao(a), d: S.pos ? distCampo(a, S.pos) : null }));
  const filtra = (v, L) => v === 'nunca' ? L.filter((x) => nuncaAgua(x.a))   // v204: nem na app, nem no WhatsApp
    : v === 'queimada' ? L.filter((x) => queimadaDe(x.a.id)) : v === 'plantas' ? L.filter((x) => nPlantas(x.a.id)) : v === 'morb' ? L.filter((x) => infoMorb(x.a.id))
    : v === 'semcoord' ? L.filter((x) => semCoord(x.a)) : v === 'semlimite' ? L.filter((x) => soPonto(x.a)) : v === 'nolim' ? L.filter((x) => semCoord(x.a) || soPonto(x.a))
    : v === 'teste' ? L.filter((x) => testeEm(x.a.id)) : v === 'testeq' ? L.filter((x) => testeEm(x.a.id) || testeEquipa(x.a.id))
    : v === 'sem' ? L.filter((x) => !x.a.activista_id && !x.a._proj)   // v288: sem rega, a situação é a da manutenção
    : v ? L.filter((x) => x.s.cod === v) : L;
  let linhas = filtra(sit, todas);
  // v204: primeiro os que nunca receberam água, depois os por terminar (v154), depois os há mais tempo sem água; regados no fim
  for (const x of linhas) { x.nun = regaOn() && !x.a._proj && x.s.cod !== 'feita' && nuncaAgua(x.a); x.ua = x.nun ? '' : ultimaAgua(x.a) || ''; }
  // v279: sem rega, primeiro a cava-roda em curso, depois a por fazer; concluídos no fim
  const ordem = (x) => (x.a._proj ? 4 : !regaOn() ? ({ crcurso: 0, crpor: 1, sem: 2, crfeito: 3, pltcurso: 0, pltsob: 1, pltpor: 1, pltfeito: 2, mbfeito: 0, mbsem: 1, exdentro: 0, exfora: 1 }[x.s.cod] ?? 2) : x.nun ? 0 : x.s.cod === 'terminar' ? 1 : x.s.cod === 'feita' ? 3 : 2);
  linhas.sort((x, y) => ordem(x) - ordem(y) || (regaOn() && ordem(x) === 2 ? x.ua.localeCompare(y.ua) : 0) || (x.d ?? 1e12) - (y.d ?? 1e12));
  if (S.selRet) S.ultLista = linhas.slice(0, 300).map((x) => x.a).filter(podeSel).map((a) => a.id);
  S.nLista = linhas.length; actVerFiltros();
  // C2: filtros rápidos com o número (o número conta com a procura e os outros filtros)
  // v286 (29/11/2026, Valdo): sem filtro nenhum botão fica a verde («Todos» não se marca); tocar de novo no botão escolhido tira o filtro
  const rap = [['', 'Todos']].concat(regaOn() ? [['por', 'Por regar'], ['nunca', 'Nunca recebeu água'], ['terminar', 'Por terminar']] : { campos: [['sem', 'Sem activista']], man: [['crcurso', 'Cava-roda em curso'], ['crpor', 'Por fazer'], ['crfeito', 'Concluídos']], plt: [['pltcurso', 'Em curso'], ['pltpor', 'Por começar'], ['pltfeito', 'Com plantio'], ['pltsob', 'Sobrepõe campo antigo']], morb: [['mbfeito', 'Com inventário'], ['mbsem', 'Sem inventário']], exp: [] }[verAct()]).concat(verLimites() ? [['nolim', 'Sem limite']] : []);   // v277: sem os filtros da rega com a rega desligada
  let hr = rap.map(([v, t]) => { const n = filtra(v, todas).length; return (!v || n || sit === v) ? `<button class="${v && sit === v ? 'on' : ''}" onclick="filtroRapido('${v && sit === v ? '' : v}')"><span>${t}</span><b>${num(n)}</b></button>` : ''; }).join('');
  if (sit && !RAPIDOS.includes(sit)) hr += `<button class="on" onclick="filtroRapido('')"><span class="sem-trad">${esc($('#f-sit').selectedOptions[0]?.textContent || '')}</span> ✕</button>`;
  $('#f-rap').innerHTML = hr;
  const nf = nFiltros(); $('#f-n').textContent = nf ? String(nf) : '';
  $('#f-acc').style.display = podeVoltarRega() || podeRetirarVarios() || podeAtribuirVarios() ? '' : 'none';
  // C3: os avisos numa só linha
  const av = avisosLista(sit);
  const res = resumoLista(linhas); if (res.linhas) linhas = res.linhas;   // v240: «Resumo por»
  $('#lista').innerHTML = (souActivista() && S.perfil.activista_id && regaOn() ? `<div class="msg info">${textoRonda()}</div>` : '') + (pv !== 'rega' ? avisoProj(pv) : '') +
    (av.length ? `<button class="av-linha" id="av-lista" onclick="ecraAvisosLista()"><span>${av.map((x) => `<b>${num(x.n)}</b> <span>${x.t}</span>`).join(' · ')}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>` : '') +
    (S.selRet && S.selAtr ? `<div class="msg info" id="sel-atr" style="background:#e8f4fd;color:#0b3d5c;position:sticky;top:0;z-index:5"><b>👤 Atribuir vários campos a um activista</b><br><span>Toque nos campos para os escolher. Todos passam para o mesmo activista.</span><br>
      <b>${S.selRet.size}</b> <span>campos escolhidos</span>
      <div class="chips" style="margin-top:6px"><button class="chip" onclick="retirarTodosMostrados()">Escolher todos os da lista</button>${S.selRet.size ? '<button class="chip" onclick="S.selRet=new Set();desenharLista()">Limpar</button>' : ''}</div>
      <button class="btn" id="sel-atr-ok" ${S.selRet.size ? '' : 'disabled'} onclick="ecraAtribuirVarios([...S.selRet])">Continuar</button><button class="btn sec" onclick="atribuirVarios(false)">Cancelar</button></div>` : '') +
    (S.selRet && !S.selAtr ? `<div class="msg info" id="sel-ret" style="background:#fff6e5;color:#5d3a00;position:sticky;top:0;z-index:5"><b>🗑 ${regaOn() ? 'Retirar vários campos da rega' : 'Retirar vários campos do projecto'}</b><br><span>Toque nos campos para os escolher. Todos ficam com o mesmo motivo e a mesma justificação.</span><br>
      <b>${S.selRet.size}</b> <span>campos escolhidos</span>
      <div class="chips" style="margin-top:6px"><button class="chip" onclick="retirarTodosMostrados()">Escolher todos os da lista</button>${S.selRet.size ? '<button class="chip" onclick="S.selRet=new Set();desenharLista()">Limpar</button>' : ''}</div>
      <button class="btn aviso" ${S.selRet.size ? '' : 'disabled'} onclick="ecraRetirar([...S.selRet])">Continuar</button><button class="btn sec" onclick="retirarVarios(false)">Cancelar</button></div>` : '') +
    res.html + (res.linhas ? `<p class="pequeno">${linhas.length} <span>campos</span> · <span>${regaOn() ? 'primeiro os que nunca receberam água, depois os que estão há mais tempo sem água' : ({ campos: 'os mais perto primeiro', man: 'primeiro a cava-roda em curso, depois a por fazer; os concluídos no fim', morb: 'primeiro os campos com inventário de plantas mórbidas', exp: 'primeiro os campos dentro das áreas de expansão' }[verAct()])}</span></p>` +
    linhas.slice(0, 300).map(({ a, s, d, nun }) => `<div class="item${S.selRet && S.selRet.has(a.id) ? ' sel-ret' : ''}" data-id="${esc(a.id)}">${S.selRet ? (podeSel(a) ? `<input type="checkbox" class="cx-ret" ${S.selRet.has(a.id) ? 'checked' : ''} tabindex="-1">` : '<span class="cx-ret-no" title="Fora da sua lista">—</span>') : ''}<div class="it-c">
      <div class="it-cab"><div class="nome">${esc(a.produtor)}</div><span class="tag t-${s.cod}">${s.txt}</span></div>
      <div class="sub">${esc(a.pr)} · ${esc(a.comunidade)}${a.zona ? ' › ' + esc(a.zona) : ''} · ${plantasTxt(a)}${d != null ? ' · ' + (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km') : ''}</div>
      <div class="it-tags">${nun ? '<span class="tag t-nunca">💧 <span>Nunca recebeu água</span></span>' : ''}${eNovo(a) ? '<span class="tag t-novo">Novo na rega</span>' : ''}${queimadaDe(a.id) ? '<span class="tag t-fogo">🔥 Queimada</span>' : ''}${apoioDoCampo(a.id) ? `<span class="tag t-outra">🤝 <span>Apoio de</span> <span class="sem-trad">${esc(nomeAct(apoioDoCampo(a.id).ajuda_activista_id))}</span></span>` : ''}${verLimites() && semCoord(a) ? '<span class="tag t-outra">📍 <span>sem coordenada</span></span>' : verLimites() && soPonto(a) ? '<span class="tag t-outra">📐 <span>sem limite</span></span>' : ''}${verPlantas() && nPlantas(a.id) ? `<span class="tag t-plantas">🌴 <span>${nPlantas(a.id) === 1 ? '1 planta' : num(nPlantas(a.id)) + ' plantas'}</span></span>` : ''}${tagMorb(a.id)}${!regaOn() && verAct() === 'exp' ? tagEstavaRega(a) : ''}${a._proj ? tagProj(a) : !meuCampo(a) ? `<span class="tag t-outra">${esc(equipaDe(a))}</span>` : ''}</div>
      </div>${s.cod === 'sem' && podeAtribuir(a) && meuCampo(a) ? linhaAtribuir(a) : ''}</div>`).join('') + (linhas.length > 300 ? '<p class="pequeno">Mostra os 300 mais próximos. Use os filtros.</p>' : '') : '');
}

// ---------- mapa de plantas (15/10/2026, pedido do Dalmar; teste com gestor/director, supervisores e técnicos) ----------
// Cada muda fica com a sua coordenada (média das leituras do GPS durante uns segundos) e o estado: viva / seca / morta,
// cava-roda, mulching. Funciona sem rede: as plantas ficam no telefone (rega.plantas) e vão pela fila de alterações.
// v82 (19/10/2026, Nuro: "30 a 40 segundos… marcação de cada muda em, no máximo, cerca de 5 segundos"): o GPS fica sempre
// ligado neste ecrã e guarda as leituras dos últimos segundos; ao tocar em «Marcar», usa logo as leituras boas (±10 m) dos
// últimos 3 s; se não houver, espera no máximo 4 s por uma; se mesmo assim não houver, marca com a melhor leitura e
// avisa "GPS fraco" (a precisão fica gravada na planta). O botão nunca fica bloqueado à espera do GPS.
const PL_JANELA_MS = 3000, PL_ESPERA_MS = 4000, PL_PREC = 10, PL_PERTO = 3;
const COR_PLANTA = { viva: '#2e7d32', seca: '#ef8f00', morta: '#c62828' };
let vigiaPlantas = null, travaPlantas = null;
const plantasLocais = (id) => ((LS.get('plantas', {}) || {})[id] || []);
// campos com plantas marcadas (v88, 20/10/2026, Valdo: "como vou saber qual o campo onde se marcou plantas?"): filtro na lista,
// etiqueta "🌴 N plantas" e 🌴 no mapa, para técnico, supervisor e gestor. Conta do servidor (plantas_por_campo) ou do telefone.
const nPlantas = (id) => Math.max(((S.nPlantas || {})[id] || {}).n ?? (S.nPlantas || {})[id] ?? 0, plantasLocais(id).length);
// resumo na ficha (v89): marcadas por estado, comparadas com as plantas vivas da base. Usa as plantas do telefone se forem mais
function resumoPlantas(a) {
  const loc = plantasLocais(a.id), sv = (S.nPlantas || {})[a.id] || {};
  const c = loc.length >= (sv.n || 0) ? { n: loc.length, v: loc.filter((p) => p.estado === 'viva').length, s: loc.filter((p) => p.estado === 'seca').length, m: loc.filter((p) => p.estado === 'morta').length } : sv;
  if (!c.n) return '';
  const d = a.vivas != null ? c.v - a.vivas : null;
  return `<div class="msg info">🌴 <span>Plantas marcadas no mapa:</span> <b>${num(c.n)}</b> (${num(c.v)} <span>vivas</span> · ${num(c.s)} <span>secas</span> · ${num(c.m)} <span>mortas</span>)${a.vivas != null ? `<br><span>Vivas na base:</span> ${num(a.vivas)} · <span>diferença:</span> ${d > 0 ? '+' : ''}${num(d)}` : ''}</div>`;
}
const verPlantas = () => PODE_COORD.includes(S.perfil?.papel);
async function carregarNPlantas() {
  if (!verPlantas()) return;
  const r = await sb.rpc('plantas_por_campo');
  if (!r.error && Array.isArray(r.data)) { S.nPlantas = Object.fromEntries(r.data.map((x) => [x.area_id, { n: x.n, v: x.v ?? 0, s: x.s ?? 0, m: x.m ?? 0 }])); LS.set('nPlantas', S.nPlantas); if ($('#e-lista')?.classList.contains('on')) desenharLista(); desenharMapa(); }
}
function guardarPlantasLocais(id, lista) { const t = LS.get('plantas', {}) || {}; t[id] = lista; LS.set('plantas', t); }
function pararPlantas() {
  if (vigiaPlantas != null) { navigator.geolocation.clearWatch(vigiaPlantas); vigiaPlantas = null; }
  if (travaPlantas) { travaPlantas.release().catch(() => {}); travaPlantas = null; }
}
async function carregarPlantas(id) {
  if (!navigator.onLine) return;
  const r = await sb.from('plantas').select('id,n,lat,lon,precisao_m,estado,cavaroda,mulching,marcada_em,actualizada_em').eq('area_id', id).eq('removida', false).order('n').range(0, 4999);
  if (r.error || !Array.isArray(r.data)) return;
  let lista = r.data;                                       // o que ainda está na fila do telefone fica por cima do servidor
  for (const x of LS.get('filaAlt', [])) {
    if (x.area_id !== id) continue;
    if (x.tipo === 'planta' && !lista.some((p) => p.id === x.planta.id)) lista.push(x.planta);
    if (x.tipo === 'planta_est') lista = lista.map((p) => (p.id === x.planta_id ? { ...p, estado: x.estado, cavaroda: x.cavaroda, mulching: x.mulching } : p));
    if (x.tipo === 'planta_rem') lista = lista.filter((p) => p.id !== x.planta_id);
  }
  guardarPlantasLocais(id, lista);
}
function ecraPlantas(id) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  pararVigia();
  S.pl = { id, pos: null, sel: null, lendo: false, hist: [] };
  // começa com a última posição do GPS da app (se for recente), para não esperar por uma leitura nova
  if (S.fix && Date.now() - S.fix.t < 20000) { S.pl.pos = { lat: S.fix.coords.latitude, lon: S.fix.coords.longitude, prec: Math.round(S.fix.coords.accuracy), t: S.fix.t }; S.pl.hist.push(S.pl.pos); }
  folha(`<h2>Mapa das plantas · ${esc(a.produtor)}</h2>
    <div class="msg info"><b>Teste.</b> Pare junto a cada muda e carregue em «Marcar planta aqui». Marcou por engano? Carregue em «↶ Apagar a última planta» ou toque no ponto do desenho e em «Remover este ponto». Para mudar o estado de uma muda, toque no ponto ou em «Planta mais perto de mim».</div>
    <div class="cartao"><div class="lin"><span>Precisão do GPS</span><b id="pl-prec">—</b></div><div id="pl-resumo"></div></div>
    <div id="pl-des" style="margin:8px 0"></div>
    <p class="pequeno" style="margin:0 0 6px"><span style="color:${COR_PLANTA.viva}">●</span> viva &nbsp; <span style="color:${COR_PLANTA.seca}">●</span> seca &nbsp; <span style="color:${COR_PLANTA.morta}">●</span> morta &nbsp; ◎ anel castanho = cava-roda e mulching (tracejado = só um) &nbsp; <span style="color:#1565c0">●</span> eu</p>
    <button class="btn" id="pl-marcar">📍 Marcar planta aqui</button>
    <button class="btn sec" id="pl-desfazer" style="display:none" onclick="apagarUltimaPlanta()">↶ Apagar a última planta</button>
    <button class="btn sec" id="pl-perto">Planta mais perto de mim</button>
    <div id="pl-sel"></div>
    <button class="btn sec" onclick="pararPlantas();abrirFicha('${esc(id)}')">Voltar à ficha</button>`);
  $('#pl-marcar').onclick = marcarPlanta;
  $('#pl-perto').onclick = () => {
    const p = S.pl.pos; if (!p) return aviso('Ainda sem posição do GPS.', 'erro');
    const l = plantasLocais(id); if (!l.length) return aviso('Ainda não há plantas marcadas neste campo.', 'info');
    let m = null, dm = Infinity; for (const x of l) { const d = metros([p.lat, p.lon], [x.lat, x.lon]); if (d < dm) { dm = d; m = x; } }
    selPlanta(m.id);
  };
  desenharPlantas(); mostrarGpsPlantas();
  carregarPlantas(id).then(() => { if (S.pl?.id === id && $('#pl-des')) desenharPlantas(); });
  (async () => { try { if (navigator.wakeLock) travaPlantas = await navigator.wakeLock.request('screen'); } catch {} })();
  if (!navigator.geolocation) return aviso('Este telefone não tem GPS disponível no navegador.', 'erro');
  vigiaPlantas = navigator.geolocation.watchPosition((p) => {
    if (!$('#pl-prec')) return pararPlantas();
    S.pl.pos = { lat: p.coords.latitude, lon: p.coords.longitude, prec: Math.round(p.coords.accuracy), t: Date.now() };
    S.pl.hist = [...S.pl.hist.filter((x) => Date.now() - x.t < 10000), S.pl.pos];
    mostrarGpsPlantas();
    desenharPlantas();
  }, (e) => { const el = $('#pl-prec'); if (el) el.textContent = e.code === 1 ? 'sem autorização de localização' : 'sem sinal de GPS'; },
  { enableHighAccuracy: true, maximumAge: 0, timeout: 60000 });
}
// precisão do GPS (verde ≤ 5 m, laranja ≤ 10 m, vermelho = fraco); o botão de marcar fica sempre activo
function mostrarGpsPlantas() {
  const p = S.pl?.pos, el = $('#pl-prec'), b = $('#pl-marcar'); if (!el || !p) return;
  el.textContent = p.prec <= PL_PREC ? `±${p.prec} m` : `±${p.prec} m (fraco)`; el.style.color = p.prec <= CFG.precisaoIdeal ? '#1b5e20' : p.prec <= PL_PREC ? '#ef8f00' : '#c62828';
  if (b && !S.pl.lendo) { b.disabled = false; b.textContent = '📍 Marcar planta aqui'; }
}
function desenharPlantas() {
  const P = S.pl; if (!P || !$('#pl-des')) return;
  const a = S.areas.find((x) => x.id === P.id) || {}, l = plantasLocais(P.id);
  const pol = temPoligono(a) ? a.poligono : [], todos = [...pol, ...l.map((x) => [x.lon, x.lat]), ...(P.pos ? [[P.pos.lon, P.pos.lat]] : [])];
  const v = { viva: 0, seca: 0, morta: 0 }; let cr = 0, mu = 0; for (const x of l) { v[x.estado] = (v[x.estado] || 0) + 1; if (x.cavaroda) cr++; if (x.mulching) mu++; }
  const bd = $('#pl-desfazer'); if (bd) { const u = l.reduce((m, x) => (!m || (x.n || 0) > (m.n || 0) ? x : m), null); bd.style.display = u ? '' : 'none'; if (u) bd.textContent = `↶ Apagar a última planta (nº ${u.n})`; }
  $('#pl-resumo').innerHTML = `<div class="lin"><span>Plantas marcadas</span><b>${num(l.length)}${a.instaladas ? ` <span class="pequeno">(base: ${num(a.instaladas)} plantadas)</span>` : ''}</b></div>
    <div class="lin"><span>Vivas · secas · mortas</span><b>${num(v.viva)} · ${num(v.seca)} · ${num(v.morta)}</b></div>
    <div class="lin"><span>Com cava-roda · com mulching</span><b>${num(cr)} · ${num(mu)}</b></div>`;
  if (!todos.length) { $('#pl-des').innerHTML = '<p class="pequeno">À espera do GPS…</p>'; return; }
  const m = emMetros(todos), xs = m.map((q) => q[0]), ys = m.map((q) => q[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(20, Math.max(...xs) - x0), h = Math.max(20, Math.max(...ys) - y0), k = 280 / Math.max(w, h);
  const W = Math.round(20 + w * k), H = Math.round(20 + h * k);
  const pt = (q) => [10 + (q[0] - x0) * k, H - 10 - (q[1] - y0) * k];
  const mp = m.slice(pol.length, pol.length + l.length), r = Math.max(3, Math.min(7, k * 1.2));
  const poly = pol.length ? `<polygon points="${m.slice(0, pol.length).map((q) => pt(q).map((z) => z.toFixed(1)).join(',')).join(' ')}" fill="rgba(46,125,50,.12)" stroke="#1f5130" stroke-width="1.5"/>` : '';
  const pts = l.map((x, i) => { const [cx, cy] = pt(mp[i]), sel = P.sel === x.id, cuid = x.cavaroda && x.mulching ? 'stroke="#5d4037" stroke-width="2.5"' : x.cavaroda || x.mulching ? 'stroke="#5d4037" stroke-width="2" stroke-dasharray="2 2"' : '';
    return `<g onclick="selPlanta('${x.id}')" style="cursor:pointer"><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r + 7).toFixed(1)}" fill="transparent"/>
      ${cuid ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r + 2.5).toFixed(1)}" fill="none" ${cuid}/>` : ''}
      <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${COR_PLANTA[x.estado] || '#777'}" ${sel ? 'stroke="#000" stroke-width="2"' : ''}/>
      ${sel ? `<text x="${(cx + r + 3).toFixed(1)}" y="${(cy - r - 2).toFixed(1)}" font-size="11" font-weight="700">${x.n}</text>` : ''}</g>`; }).join('');
  const eu = P.pos ? (() => { const [cx, cy] = pt(m[m.length - 1]); return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="#1565c0" stroke="#fff" stroke-width="1.5"/>`; })() : '';
  $('#pl-des').innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:340px;background:#eef4ea;border-radius:10px">${poly}${pts}${eu}</svg>`;
}
async function marcarPlanta() {
  const P = S.pl; if (!P || P.lendo) return;
  if (!P.pos) return aviso('Ainda sem posição do GPS. Espere uns segundos.', 'erro');
  const boasAgora = () => P.hist.filter((x) => Date.now() - x.t <= PL_JANELA_MS && x.prec <= PL_PREC);
  let boas = boasAgora();
  if (!boas.length) {                                       // espera no máximo 4 s por uma leitura boa
    P.lendo = true; const b = $('#pl-marcar'); b.disabled = true; b.textContent = 'A melhorar o GPS… fique parado';
    const fim = Date.now() + PL_ESPERA_MS;
    while (Date.now() < fim && !(boas = boasAgora()).length) await new Promise((ok) => setTimeout(ok, 250));
    P.lendo = false; mostrarGpsPlantas();
  }
  let fraco = false;
  if (!boas.length) {                                       // sem leitura boa: usa a melhor dos últimos 5 s
    const rec = P.hist.filter((x) => Date.now() - x.t <= 5000);
    const m = (rec.length ? rec : [P.pos]).reduce((u, v) => (v.prec < u.prec ? v : u));
    boas = [m]; fraco = true;
  }
  let sw = 0, la = 0, lo = 0; for (const x of boas) { const wgt = 1 / Math.max(1, x.prec) ** 2; sw += wgt; la += x.lat * wgt; lo += x.lon * wgt; }
  const pos = { lat: la / sw, lon: lo / sw, prec: Math.min(...boas.map((x) => x.prec)) };
  const l = plantasLocais(P.id);
  let perto = null, dp = Infinity; for (const x of l) { const d = metros([pos.lat, pos.lon], [x.lat, x.lon]); if (d < dp) { dp = d; perto = x; } }
  if (perto && dp < PL_PERTO && !confirm(`Já há a planta nº ${perto.n} a ${Math.round(dp)} m. Marcar outra planta aqui?`)) { selPlanta(perto.id); return; }
  const pl = { id: crypto.randomUUID(), n: l.reduce((mx, x) => Math.max(mx, x.n || 0), 0) + 1, lat: pos.lat, lon: pos.lon, precisao_m: pos.prec,
    estado: 'viva', cavaroda: false, mulching: false, marcada_em: new Date().toISOString() };
  l.push(pl); guardarPlantasLocais(P.id, l);
  porNaFilaAlt({ tipo: 'planta', area_id: P.id, planta: pl });
  P.sel = pl.id; desenharPlantas(); mostrarPlanta();
  aviso(fraco ? `Planta nº ${pl.n} marcada com GPS fraco (±${pl.precisao_m} m).` : `Planta nº ${pl.n} marcada (±${pl.precisao_m} m).`, fraco ? 'info' : 'ok');
}
// apagar a última planta marcada (19/10/2026, Nuro: "quando se clica por engano, não existe opção para apagar")
function apagarUltimaPlanta() {
  const P = S.pl; if (!P) return;
  const l = plantasLocais(P.id); if (!l.length) return;
  const u = l.reduce((m, x) => ((x.n || 0) > (m.n || 0) ? x : m));
  P.sel = u.id; removerPlanta();
}
function selPlanta(pid) { if (!S.pl) return; S.pl.sel = pid; desenharPlantas(); mostrarPlanta(); }
function mostrarPlanta() {
  const P = S.pl, x = plantasLocais(P.id).find((y) => y.id === P.sel), el = $('#pl-sel'); if (!el) return;
  if (!x) { el.innerHTML = ''; return; }
  const d = P.pos ? metros([P.pos.lat, P.pos.lon], [x.lat, x.lon]) : null;
  el.innerHTML = `<div class="cartao" style="margin:8px 0"><h2 style="margin:0">Planta nº ${x.n}</h2>
    <p class="pequeno">Marcada ${fmtData(x.marcada_em.slice(0, 10))} ${fmtHora(x.marcada_em)} · ±${x.precisao_m ?? '?'} m${d != null ? ` · a ${Math.round(d)} m de si` : ''}</p>
    <label>Estado</label><div class="chips" id="ps-est">${['viva', 'seca', 'morta'].map((e) => `<button class="chip${x.estado === e ? ' on' : ''}" data-v="${e}">${{ viva: 'Viva', seca: 'Seca', morta: 'Morta' }[e]}</button>`).join('')}</div>
    <label>Cuidados</label><div class="chips" id="ps-cuid"><button class="chip${x.cavaroda ? ' on' : ''}" data-k="cavaroda">Cava-roda</button><button class="chip${x.mulching ? ' on' : ''}" data-k="mulching">Mulching</button></div>
    <button class="btn" onclick="gravarPlanta()">Gravar o estado desta planta</button>
    ${S.perfil?.papel === 'gestor' ? `<button class="chip" onclick="ecraVara({tipo:'planta',alvo:'${x.id}',area:'${esc(P.id)}',nome:'Planta nº ${x.n}'})">📏 Medir com a vara · teste</button>` : ''}
    <button class="chip" onclick="removerPlanta()">Remover este ponto (marcado por engano)</button></div>`;
  document.querySelectorAll('#ps-est .chip').forEach((b) => b.onclick = () => document.querySelectorAll('#ps-est .chip').forEach((c) => c.classList.toggle('on', c === b)));
  document.querySelectorAll('#ps-cuid .chip').forEach((b) => b.onclick = () => b.classList.toggle('on'));
}
// muda a planta no telefone e na fila: se a planta ainda não foi enviada, muda o próprio pedido de criação
function mudarPlantaFila(pid, fn, tipoNovo) {
  const f = LS.get('filaAlt', []), cria = f.find((x) => x.tipo === 'planta' && x.planta.id === pid);
  if (cria) { const r = fn(cria); LS.set('filaAlt', r === null ? f.filter((x) => x !== cria && x.planta_id !== pid) : f); actSync(); return; }
  porNaFilaAlt(tipoNovo);
}
function gravarPlanta() {
  const P = S.pl, l = plantasLocais(P.id), x = l.find((y) => y.id === P.sel); if (!x) return;
  x.estado = document.querySelector('#ps-est .chip.on')?.dataset.v || 'viva';
  x.cavaroda = !!document.querySelector('#ps-cuid .chip.on[data-k=cavaroda]'); x.mulching = !!document.querySelector('#ps-cuid .chip.on[data-k=mulching]');
  const em = new Date().toISOString(); x.actualizada_em = em; guardarPlantasLocais(P.id, l);
  mudarPlantaFila(x.id, (c) => { Object.assign(c.planta, { estado: x.estado, cavaroda: x.cavaroda, mulching: x.mulching }); },
    { tipo: 'planta_est', area_id: P.id, planta_id: x.id, estado: x.estado, cavaroda: x.cavaroda, mulching: x.mulching, em });
  desenharPlantas(); mostrarPlanta(); aviso(`Planta nº ${x.n} gravada.`, 'ok');
}
function removerPlanta() {
  const P = S.pl, l = plantasLocais(P.id), x = l.find((y) => y.id === P.sel); if (!x) return;
  if (!confirm(`Remover o ponto da planta nº ${x.n}?`)) return;
  guardarPlantasLocais(P.id, l.filter((y) => y.id !== x.id));
  mudarPlantaFila(x.id, () => null, { tipo: 'planta_rem', area_id: P.id, planta_id: x.id, em: new Date().toISOString() });
  P.sel = null; desenharPlantas(); mostrarPlanta();
}

// ---------- medir a área andando à volta do campo (15/10/2026, Valdo) ----------
// Técnico (campos sem limite), supervisor e gestor. O GPS marca um ponto a cada 3 m andados (só com precisão até
// CFG.precisaoCoord); também se pode marcar à mão. Os pontos ficam no telefone (rascunho) e a medição envia-se
// pela fila de alterações quando houver rede.
const PASSO_MEDIR = 3;               // metros entre pontos automáticos
let vigiaMedir = null, travaEcra = null;
function pararMedicao() {
  if (vigiaMedir != null) { navigator.geolocation.clearWatch(vigiaMedir); vigiaMedir = null; }
  if (travaEcra) { travaEcra.release().catch(() => {}); travaEcra = null; }
}
const centroPontos = (P) => [P.reduce((s, p) => s + p[0], 0) / P.length, P.reduce((s, p) => s + p[1], 0) / P.length];
function emMetros(P) { const lat0 = centroPontos(P)[1] * Math.PI / 180; return P.map(([lo, la]) => [lo * Math.cos(lat0) * 111320, la * 110540]); }
function areaPontos(P) {
  if (!Array.isArray(P) || P.length < 3) return 0;
  const m = emMetros(P); let s = 0;
  for (let i = 0; i < m.length; i++) { const [x1, y1] = m[i], [x2, y2] = m[(i + 1) % m.length]; s += x1 * y2 - x2 * y1; }
  return Math.abs(s) / 2;
}
function perimetroPontos(P, fechar) {
  const m = emMetros(P); let s = 0;
  for (let i = 1; i < m.length; i++) s += Math.hypot(m[i][0] - m[i - 1][0], m[i][1] - m[i - 1][1]);
  if (fechar && m.length > 2) s += Math.hypot(m[0][0] - m[m.length - 1][0], m[0][1] - m[m.length - 1][1]);
  return s;
}
const textoArea = (m2) => m2 >= 10000 ? `${(m2 / 10000).toLocaleString(LOC, { maximumFractionDigits: 2 })} ha (${num(Math.round(m2))} m²)` : `${num(Math.round(m2))} m²`;
// simplifica o traçado (Douglas-Peucker, tolerância em metros) para não guardar milhares de pontos
function simplificar(P, tol = 1) {
  if (P.length < 4) return P;
  const m = emMetros(P), manter = new Array(P.length).fill(false); manter[0] = manter[P.length - 1] = true;
  const pilha = [[0, P.length - 1]];
  while (pilha.length) {
    const [i, j] = pilha.pop(); let dmax = 0, k = -1;
    const [x1, y1] = m[i], [x2, y2] = m[j], L = Math.hypot(x2 - x1, y2 - y1) || 1e-9;
    for (let t = i + 1; t < j; t++) { const d = Math.abs((x2 - x1) * (y1 - m[t][1]) - (x1 - m[t][0]) * (y2 - y1)) / L; if (d > dmax) { dmax = d; k = t; } }
    if (dmax > tol) { manter[k] = true; pilha.push([i, k], [k, j]); }
  }
  return P.filter((_, i) => manter[i]);
}
function desenhoPontos(P, pos) {
  const todos = pos ? [...P, pos] : P; if (!todos.length) return '';
  const m = emMetros(todos), xs = m.map((p) => p[0]), ys = m.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(10, Math.max(...xs) - x0), h = Math.max(10, Math.max(...ys) - y0), k = 180 / Math.max(w, h);
  const pt = ([x, y]) => `${(10 + (x - x0) * k).toFixed(1)},${(190 - (y - y0) * k).toFixed(1)}`;
  const linha = m.slice(0, P.length).map(pt).join(' ');
  return `<svg viewBox="0 0 200 200" width="100%" style="max-height:220px;background:#eef4ea;border-radius:10px" aria-hidden="true">
    ${P.length > 2 ? `<polygon points="${linha}" fill="rgba(46,125,50,.25)" stroke="#1f5130" stroke-width="2"/>` : `<polyline points="${linha}" fill="none" stroke="#1f5130" stroke-width="2"/>`}
    ${P.length ? `<circle cx="${pt(m[0]).split(',')[0]}" cy="${pt(m[0]).split(',')[1]}" r="5" fill="#d84315"/>` : ''}
    ${pos ? `<circle cx="${pt(m[m.length - 1]).split(',')[0]}" cy="${pt(m[m.length - 1]).split(',')[1]}" r="5" fill="#1565c0"/>` : ''}</svg>`;
}
// v97 (22/10/2026, Valdo): também mede campos da manutenção que não estão na rega (não vêm em S.areas), p. ex. os sem coordenada
const areaMedir = (id) => (String(id).startsWith('expm:') ? areaMedirExp(id) : S.areas.find((x) => x.id === id) || (S.manut?.campos || []).find((x) => x.id === id) || null);
const voltarFichaMedir = (id) => (String(id).startsWith('expm:') ? ecraRegExp(id.split(':')[1], rascLer('rascExp')) : S.areas.some((x) => x.id === id) && !modoManut() ? abrirFicha(id) : abrirFichaManut(id));
function ecraMedir(id, r) {
  const a = areaMedir(id); if (!a) return;
  if (!String(id).startsWith('expm:') && dentroExp(id)) { if (rascLer('rascMedir')?.area_id === id) LS.del('rascMedir'); aviso('A área deste campo mede-se no NAVUNA e depois passa para a app.', 'info'); return; }   // v338
  pararVigia();
  const rr = r && r.area_id === id ? r : (rascLer('rascMedir')?.area_id === id && rascLer('rascMedir')?.perfil === S.perfil?.id ? rascLer('rascMedir') : null);
  S.medir = { id, pts: rr?.pts || [], prec: null, pos: null, a_andar: false, melhor: rr?.melhor || null };
  const continuar = !!(r && r.a_andar);
  folha(`<h2>Medir a área · ${esc(a.produtor)}</h2>
    ${rr?.pts?.length ? `<div class="msg info">Medição recuperada: ${rr.pts.length} pontos já marcados. Continue de onde parou.</div>` : ''}
    <div class="msg info"><b>Como medir:</b> vá a um canto do campo e carregue em «Começar». Ande devagar pela borda, à volta do campo todo, até voltar ao ponto vermelho. O telefone marca pontos sozinho a cada ${PASSO_MEDIR} m. Nos cantos pode carregar em «Marcar canto». Mantenha a app aberta e o ecrã ligado.</div>
    <div class="cartao"><div class="lin"><span>Precisão do GPS</span><b id="md-prec">—</b></div>
      <div class="lin"><span>Pontos</span><b id="md-n">0</b></div>
      <div class="lin"><span>Distância andada</span><b id="md-per">0 m</b></div>
      <div class="lin"><span>Área até agora</span><b id="md-area">—</b></div></div>
    <div id="md-des" style="margin:8px 0"></div>
    <button class="btn" id="md-ir">▶ Começar</button>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0"><button class="chip" id="md-canto">📍 Marcar canto</button><button class="chip" id="md-desf">↶ Desfazer último ponto</button><button class="chip" id="md-limpar">Recomeçar</button></div>
    <button class="btn" id="md-fim" disabled>✓ Terminar e gravar a área</button>
    <button class="btn sec" onclick="pausarMedicao();pararMedicao();voltarFichaMedir('${esc(id)}')">Sair (os pontos ficam guardados no telefone)</button>`);
  $('#md-ir').onclick = () => (S.medir.a_andar ? pausarMedicao() : comecarMedicao());
  $('#md-canto').onclick = () => { const p = S.medir.pos; if (!p) return aviso('Ainda sem posição do GPS.', 'erro'); if (p.prec > CFG.precisaoCoord) return aviso(`Precisão fraca (±${p.prec} m). Espere uns segundos.`, 'erro'); juntarPonto(p, true); };
  $('#md-desf').onclick = () => { S.medir.pts.pop(); guardarMedicao(); mostrarMedicao(); };
  $('#md-limpar').onclick = () => { if (S.medir.pts.length && !confirm('Apagar os pontos marcados e recomeçar?')) return; S.medir.pts = []; S.medir.melhor = null; guardarMedicao(); mostrarMedicao(); };
  $('#md-fim').onclick = terminarMedicao;
  if (window.DEMO && !String(id).startsWith('expm:')) DEMO.cantoMedir(id);                    // v156: na apresentação, o GPS vai para um canto do campo e anda à volta ao «Começar»
  mostrarMedicao();
  if (!navigator.geolocation) return aviso('Este telefone não tem GPS disponível no navegador.', 'erro');
  if (continuar) comecarMedicao();
  vigiaMedir = navigator.geolocation.watchPosition((p) => {
    if (!$('#md-prec')) return pararMedicao();
    const ponto = { lon: p.coords.longitude, lat: p.coords.latitude, prec: Math.round(p.coords.accuracy) };
    S.medir.pos = ponto;
    if (S.medir.a_andar && ponto.prec <= CFG.precisaoCoord) {
      const u = S.medir.pts[S.medir.pts.length - 1];
      if (!u || metros([u[1], u[0]], [ponto.lat, ponto.lon]) >= PASSO_MEDIR) juntarPonto(ponto, false);
    }
    mostrarMedicao();
  }, (e) => { const el = $('#md-prec'); if (el) el.textContent = e.code === 1 ? 'sem autorização de localização' : 'sem sinal de GPS'; },
  { enableHighAccuracy: true, maximumAge: 0, timeout: 60000 });
}
async function comecarMedicao() {
  S.medir.a_andar = true; guardarMedicao(); $('#md-ir').textContent = '⏸ Pausar';
  if (window.DEMO && !String(S.medir.id).startsWith('expm:')) DEMO.andarMedir(S.medir.id);
  try { if (navigator.wakeLock) travaEcra = await navigator.wakeLock.request('screen'); } catch {}
  const p = S.medir.pos; if (p && p.prec <= CFG.precisaoCoord && !S.medir.pts.length) juntarPonto(p, true);
}
function pausarMedicao() { if (window.DEMO) DEMO.pararAndar(); S.medir.a_andar = false; guardarMedicao(); $('#md-ir').textContent = '▶ Continuar'; if (travaEcra) { travaEcra.release().catch(() => {}); travaEcra = null; } }
function juntarPonto(p, manual) {
  S.medir.pts.push([+p.lon.toFixed(7), +p.lat.toFixed(7)]);
  S.medir.melhor = Math.max(S.medir.melhor || 0, p.prec);         // pior precisão usada (para registo)
  guardarMedicao(); mostrarMedicao();
  if (manual && navigator.vibrate) navigator.vibrate(60);
}
const guardarMedicao = () => rascGuardar('rascMedir', { area_id: S.medir.id, perfil: S.perfil?.id, pts: S.medir.pts, melhor: S.medir.melhor, a_andar: !!S.medir.a_andar });
function mostrarMedicao() {
  const M = S.medir; if (!M || !$('#md-n')) return;
  const el = $('#md-prec');
  if (M.pos) { el.textContent = `±${M.pos.prec} m`; el.style.color = M.pos.prec <= CFG.precisaoIdeal ? '#1b5e20' : M.pos.prec <= CFG.precisaoCoord ? '#ef8f00' : '#c62828'; }
  $('#md-n').textContent = M.pts.length;
  $('#md-per').textContent = `${num(Math.round(M.pts.length > 1 ? perimetroPontos(M.pts, false) : 0))} m`;
  $('#md-area').textContent = M.pts.length >= 3 ? textoArea(areaPontos(M.pts)) : '—';
  $('#md-des').innerHTML = desenhoPontos(M.pts, M.pos ? [M.pos.lon, M.pos.lat] : null);
  $('#md-fim').disabled = M.pts.length < 4;
}
function terminarMedicao() {
  const M = S.medir; if (M.pts.length < 4) return;
  pausarMedicao();
  const P = simplificar(M.pts, 1), area = areaPontos(P), a = areaMedir(M.id);
  const fim = M.pts[M.pts.length - 1], dFecho = metros([fim[1], fim[0]], [M.pts[0][1], M.pts[0][0]]);
  folha(`<h2>Área medida · ${esc(a.produtor)}</h2>
    ${dFecho > 20 ? `<div class="msg erro">O último ponto está a ${Math.round(dFecho)} m do início. Se não deu a volta completa, volte e continue a medir.</div>` : ''}
    <div class="cartao"><div class="lin"><span>Área</span><b>${textoArea(area)}</b></div>
      <div class="lin"><span>Perímetro</span><b>${num(Math.round(perimetroPontos(P, true)))} m</b></div>
      <div class="lin"><span>Pontos</span><b>${P.length}</b></div>
      ${a.vivas ? `<div class="lin"><span>Plantas vivas na base</span><b>${num(a.vivas)} (${(a.vivas / (area / 10000)).toLocaleString(LOC, { maximumFractionDigits: 0 })} por ha)</b></div>` : ''}</div>
    ${desenhoPontos(P)}
    <button class="btn" onclick="gravarMedicao()">Gravar esta área</button>
    <button class="btn sec" onclick="ecraMedir('${esc(M.id)}')">Voltar e continuar a medir</button>`);
  S.medir.final = P;
}
function gravarMedicao() {
  const M = S.medir, P = M.final, a = areaMedir(M.id); if (!P || !a) return;
  if (a.exp) return gravarMedicaoExp(M, P);                     // v311: área de expansão (parte limpa ou área total)
  const area = Math.round(areaPontos(P) * 10) / 10, proposta = S.perfil.papel === 'activista', quando = new Date().toISOString();
  if (proposta) { a.poligono_proposto = P; a.area_m2_proposta = area; a.proposta_em = quando; }   // activista: fica por aprovar
  else { a.poligono = P; a.area_m2 = area; a.limites_abertos = false; a.poligono_proposto = null; if (a.latitude == null) { const c = centroPontos(P); a.latitude = c[1]; a.longitude = c[0]; } }
  LS.set('areas', S.areas);
  const cm = (S.manut?.campos || []).find((x) => x.id === a.id);   // o mesmo campo na manutenção fica com o limite e a coordenada
  if (cm && !proposta) { if (cm !== a) { cm.poligono = P; if (cm.latitude == null) { const c = centroPontos(P); cm.latitude = c[1]; cm.longitude = c[0]; } } LS.set('manut', S.manut); }
  porNaFilaAlt({ tipo: 'poligono', area_id: a.id, pontos: P, area_m2: area, precisao: M.melhor || null, medido_em: quando, proposta });
  LS.del('rascMedir'); S.medir = null;
  desenharMapa(true); desenharLista();
  (S.areas.some((x) => x.id === a.id) && !modoManut() ? abrirFicha : abrirFichaManut)(a.id, `<div class="msg ok">${proposta ? 'Área enviada para aprovação' : 'Área gravada'}: ${textoArea(area)}${navigator.onLine ? '' : ' (no telefone; é enviada quando houver rede)'}.</div>`);
}
// ---------- campos fora do plano que voltam à rega (14/10/2026, Nuro / Valdo) ----------
// O servidor tem as áreas do Controlo_Rega_Areas com REGA = NÃO (e as retiradas a 12/10) com activa = false.
// Não vêm para o telefone: só se procuram quando o supervisor, o gestor ou o técnico (v136) abre este ecrã (precisa de rede).
const eNovo = (a) => a.reactivada_em && Date.now() - new Date(a.reactivada_em) < 14 * 864e5;
function ecraVoltarRega() {
  folha(`<h2>${regaOn() ? 'Voltar a pôr um campo na rega' : 'Voltar a pôr um campo no projecto'}</h2>
    <p class="pequeno">Procure pelo nome do produtor ou pelo PR (pelo menos 3 letras). Aparecem os campos fora do plano de rega e também os que já estão na rega. Os campos fora do plano precisam de rede.</p>
    <input id="vr-txt" type="search" placeholder="Nome do produtor ou PR" autocomplete="off">
    <div id="vr-res" style="margin-top:8px"></div>
    <button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
  let t; $('#vr-txt').oninput = () => { clearTimeout(t); t = setTimeout(procurarForaPlano, 400); };
  $('#vr-txt').focus();
}
// v94 (22/10/2026, sugestão do Nuro pelo 💡): mostra também os campos que já estão na rega (o Nuro procurou aqui um campo que já estava na rega e não o encontrou).
function cartaoJaNaRega(a) {
  const noTel = S.areas.some((x) => x.id === a.id);
  return `<div class="cartao" style="margin:6px 0;padding:10px 12px;border-left:4px solid var(--ok,#2e7d32)">
    <div class="nome"><b>${esc(a.produtor || '—')}</b> <span class="tag">Já está na rega</span></div>
    <div class="sub pequeno">${esc(a.id)} · ${esc(a.comunidade || '')}${a.zona ? ' › ' + esc(a.zona) : ''} · ${a.vivas != null ? num(a.vivas) + ' vivas' : '—'}${a.activista ? ' · activista: ' + esc(a.activista) : ' · sem activista'}</div>
    ${noTel ? `<button class="chip" style="margin-top:6px" onclick="abrirFicha('${esc(a.id)}')">Abrir a ficha</button>`
      : `<div class="sub pequeno">Não está nos seus campos${a.supervisor ? ' (supervisor: ' + esc(a.supervisor) + ')' : ''}.</div>`}</div>`;
}
async function procurarForaPlano() {
  const q = $('#vr-txt').value.trim(), el = $('#vr-res'); if (!el) return;
  if (q.length < 3) { el.innerHTML = ''; return; }
  const t = q.toLowerCase();
  const locais = S.areas.filter((a) => (a.produtor || '').toLowerCase().includes(t) || (a.pr || '').toLowerCase().includes(t) || a.id.toLowerCase().includes(t)).slice(0, 20)
    .map((a) => ({ id: a.id, produtor: a.produtor, comunidade: a.comunidade, zona: a.zona, vivas: a.vivas, activista: a.activista_id ? nomeAct(a.activista_id) : null }));
  const naRega = (L) => L.length ? `<p class="pequeno" style="margin-top:8px"><b>Já estão na rega (${L.length})</b></p>` + L.map(cartaoJaNaRega).join('') : '';
  if (!navigator.onLine) { el.innerHTML = naRega(locais) + '<div class="msg info">Sem rede. Os campos fora do plano aparecem quando houver internet.</div>'; return; }
  el.innerHTML = naRega(locais) + '<p class="pequeno">A procurar…</p>';
  const r = await sb.rpc('areas_fora_plano2', { p_txt: q });
  if ($('#vr-txt')?.value.trim() !== q) return;
  if (r.error) { el.innerHTML = naRega(locais) + `<div class="msg erro">${esc(r.error.message)}</div>`; return; }
  const L = r.data?.fora || [], N = r.data?.na_rega || locais;
  S.foraPlano = L;
  const fora = L.length ? `<p class="pequeno" style="margin-top:8px"><b>Fora do plano de rega</b> · ${L.length === 40 ? 'primeiros 40 resultados. Escreva mais letras para afinar.' : L.length === 1 ? '1 campo' : L.length + ' campos'}</p>` + L.map((a, i) => `<div class="cartao" style="margin:6px 0;padding:10px 12px">
    <div class="nome"><b>${esc(a.produtor || '—')}</b></div>
    <div class="sub pequeno">${esc(a.id || a.pr)} · ${esc(a.comunidade)}${a.zona ? ' › ' + esc(a.zona) : ''} · ${a.vivas != null ? num(a.vivas) + ' vivas' : '—'}${a.instaladas != null ? ' de ' + num(a.instaladas) + ' plantadas' : ''}${a.data_plantio ? ' · plantio ' + fmtData(a.data_plantio) : ''}</div>
    <div class="sub pequeno">${a.agua_origem === 'COM' ? 'Na base: tinha água' : a.agua_origem === 'SEM' ? 'Na base: sem água' : ''}${a.n_regas_origem ? ` · ${a.n_regas_origem} regas antes${a.ultima_rega_origem ? ' (última ' + fmtData(a.ultima_rega_origem) + ')' : ''}` : ''}${a.activista_origem ? ' · activista: ' + esc(a.activista_origem) : ''}${a.tem_coord ? '' : ' · <b>sem coordenada</b>'}</div>
    ${a.motivo_saida ? `<div class="sub pequeno">Saiu da rega: ${esc(a.motivo_saida)}</div>` : ''}
    ${a.pode === false ? '<div class="sub pequeno">Não é da comunidade das suas equipas: só o supervisor pode pôr este campo na rega.</div>' : `<button class="chip" style="margin-top:6px" onclick="confirmarVoltaRega(${i})">Voltar a regar</button>`}</div>`).join('') : '';
  el.innerHTML = (!L.length && !N.length) ? '<div class="msg info">Nenhum campo com esse nome ou PR, nem na rega nem fora do plano. Se o campo existe, envie o PR ao gestor.</div>' : naRega(N) + fora;
}
function confirmarVoltaRega(i) {
  const a = S.foraPlano[i];
  const tec = S.perfil.papel === 'tecnico';   // v136 (29/10/2026, Valdo): o técnico também põe na rega, com motivo obrigatório
  folha(`<h2>${esc(a.produtor || a.pr)}</h2><p class="pequeno">${esc(a.id || a.pr)} · ${esc(a.comunidade)} · ${a.vivas != null ? num(a.vivas) + ' vivas' : '—'}${a.instaladas != null ? ' de ' + num(a.instaladas) + ' plantadas' : ''}</p>
    <p>Este campo volta à lista de rega a partir de agora.</p>
    <div class="chips" style="margin:6px 0"><button class="chip${a.agua_origem === 'COM' ? ' on' : ''}" onclick="$('#vr-motivo').value='Fonte de água secou: o produtor já não consegue regar'">💧 <span>Fonte de água secou</span></button></div>
    ${a.agua_origem === 'COM' ? '<p class="pequeno">Na base este campo tinha água perto: o produtor regava sozinho.</p>' : ''}
    <label>${tec ? 'Motivo (obrigatório)' : 'Motivo (opcional)'}<textarea id="vr-motivo" rows="2" placeholder="Ex.: o poço secou"></textarea></label>
    <button class="btn" id="vr-ok" onclick="voltarRega(${i})">Voltar a regar</button><button class="btn sec" onclick="ecraVoltarRega()">Cancelar</button>`);
  if (a.agua_origem === 'COM') $('#vr-motivo').value = 'Fonte de água secou: o produtor já não consegue regar';   // v235: o motivo fica em português
}
async function voltarRega(i) {
  const a = S.foraPlano[i]; if (!navigator.onLine) return aviso('Sem rede. Tente quando houver rede.', 'erro');
  if (S.perfil.papel === 'tecnico' && $('#vr-motivo').value.trim().length < 3) return aviso('Escreva o motivo (pelo menos 3 letras).', 'erro');
  $('#vr-ok').disabled = true;
  const r = await sb.rpc('voltar_a_regar', { p_area: a.id, p_motivo: $('#vr-motivo').value.trim() || null });
  if (r.error) { $('#vr-ok').disabled = false; return aviso(r.error.message, 'erro'); }
  await recarregarAreas(); await carregarEstado().catch(() => {});
  aviso(`${a.produtor || a.pr} voltou à rega.${r.data?.activista_id ? '' : ' Falta atribuir o activista.'}`, 'ok');
  if (S.areas.some((x) => x.id === a.id)) abrirFicha(a.id); else fecharFolha();
  desenharLista(); desenharMapa(true);
}
// ---------- ficha do campo ----------
function folha(html) {
  if (S.trocaObrig && !html.includes('id="ts-nova"')) return;   // escolher a senha/PIN vem primeiro (18/10/2026)
  devolverFiltros(); S.trocaAberta = false; $('#folha-x').style.display = ''; $('#folha-c').innerHTML = html; $('#folha').classList.add('on');
}
function fecharFolha() { pararVigia(); $('#folha').classList.remove('on'); devolverFiltros(); }
// ---------- coordenada e atribuição de campos (técnico, supervisor, gestor) ----------
const PODE_COORD = ['tecnico', 'supervisor', 'gestor'];
const podeAtribuir = () => ['gestor', 'supervisor', 'tecnico'].includes(S.perfil.papel);   // técnico: com motivo se o campo já tem activista (24/10/2026, Valdo)
// v214 (07/11/2026, Valdo, proposta de visual F3–F5): «Regar pela equipa» e «Navegar» lado a lado; os registos em quadrados
// (Acompanhei, Queimada, Recontagem, Mapa das plantas, Medir a área); «Gerir o campo» numa lista, «Retirar da rega» a vermelho no fim
function parFicha(a, pelaBtn) {
  const nav = a.latitude != null || temPoligono(a) ? `<button class="btn sec" onclick="navegarCampo('${esc(a.id)}')">🧭 <span>Navegar até ao campo</span></button>` : '';
  const b = [pelaBtn, nav].filter(Boolean);
  return b.length ? `<div class="fi-par${b.length === 1 ? ' um' : ''}">${b.join('')}</div>` : '';
}
const quadro = (onclick, ic, txt, extra = '') => `<button class="fi-q" onclick="${onclick}"><span class="fi-ic">${ic}</span><span>${txt}</span>${extra}</button>`;
const itemGerir = (onclick, txt, cls = '') => `<button class="fi-g${cls ? ' ' + cls : ''}" onclick="${onclick}"><span>${txt}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;
function botoesCampo(a) {
  let h = '';
  const id = esc(a.id), papel = S.perfil.papel, coord = PODE_COORD.includes(papel);
  // depois de gravadas, coordenada e área ficam fechadas; só o gestor corrige ou volta a abrir (15/10/2026, Nuro/Valdo)
  const gestor = papel === 'gestor', aberto = gestor || a.limites_abertos;
  // área medida pelo activista à espera de aprovação (técnico, supervisor ou gestor aprovam; 15/10/2026, Valdo)
  if (a.poligono_proposto && coord) h += cartaoProposta(a);
  if ((coord || papel === 'activista') && !a.poligono_proposto) h += linhaRecusaMed(a);
  if (coord) h += resumoPlantas(a);
  // quadrados «Registar»
  const q = [];
  if (PODE_ACOMP.includes(papel) && a.activista_id) q.push(quadro(`ecraAcompanhar('${id}')`, '👁', 'Acompanhei a actividade'));   // v277   // v218: também contas de testes (fica como teste)
  if (PODE_REGAR.includes(papel)) q.push(quadro(`ecraQueimada('${id}')`, '🔥', queimadaDe(a.id) ? 'Registar outra queimada' : 'Marcar queimada'));
  if (podePedirRecCampo(a)) q.push(quadro(`ecraPedirRecontagem('${id}')`, '📋', 'Pedir recontagem'));
  if (podeMorb()) q.push(quadro(`ecraMorbidas('${id}')`, '🩺', 'Inventário de plantas mórbidas'));
  if (coord) { const np = plantasLocais(a.id).length; q.push(quadro(`ecraPlantas('${id}')`, '🌴', 'Mapa das plantas', `<small>${np ? `(${np}) · ` : ''}<span>teste</span></small>`)); }
  const navuna = dentroExp(a.id);   // v338
  if (papel === 'activista' && a.activista_id === S.perfil.activista_id && (!temPoligono(a) || a.limites_abertos || a.poligono_proposto)) {
    if (a.poligono_proposto) h += `<div class="msg info">Área medida: ${textoArea(a.area_m2_proposta || areaPontos(a.poligono_proposto))}. À espera de aprovação do técnico ou do supervisor.${a.proposta_em ? `<br><span>Medida em</span> <b>${fmtDataHora(a.proposta_em)}</b>` : ''}</div>`;
    else if (navuna) h += notaNavuna(a.id);
    else q.push(quadro(`ecraMedir('${id}')`, '📐', temPoligono(a) ? 'Medir a área de novo' : 'Medir a área', '<small>andar à volta do campo</small>'));
  }
  if (coord && navuna) h += notaNavuna(a.id);
  else if (coord && (!temPoligono(a) || aberto)) q.push(quadro(`ecraMedir('${id}')`, '📐', temPoligono(a) ? 'Medir a área de novo' : 'Medir a área', '<small>andar à volta do campo</small>'));
  if (q.length) h += `<div class="fi-tit">Registar</div><div class="fi-reg">${q.join('')}</div>`;
  // «Gerir o campo»
  const g = [];
  if (podeAtribuir(a)) g.push(itemGerir(`ecraAtribuir('${id}')`, `👤 ${a.activista_id ? 'Mudar o activista deste campo' : 'Atribuir a um activista'}`));
  if (['gestor', 'supervisor', 'tecnico'].includes(papel)) g.push(itemGerir(`ecraComunidade('${id}')`, '🏘 Mudar a comunidade'));
  if (['gestor', 'supervisor'].includes(papel) && zonasDe(a.comunidade).length) g.push(itemGerir(`ecraZona('${id}')`, `🗂 ${a.zona ? 'Mudar a zona' : 'Definir a zona'}`));
  if (coord && (a.latitude == null || aberto)) g.push(itemGerir(`ecraCoordenada('${id}')`, `📍 ${a.latitude == null ? 'Gravar a coordenada deste campo' : 'Corrigir a coordenada (estou no campo)'}`));
  if (podeAbrirLimites(a) && (a.latitude != null || temPoligono(a)))
    g.push(a.limites_abertos ? itemGerir(`mudarLimites('${id}', false)`, '🔒 Fechar a correcção da coordenada e da área')
      : itemGerir(`ecraAbrirLimites('${id}')`, '🔓 Abrir a correcção da coordenada e da área (medir de novo)'));
  if (podeRetirar(a)) g.push(itemGerir(`ecraRetirar('${id}')`, regaOn() ? '🗑 Retirar da rega' : '🗑 Retirar do projecto', 'vermelho'));   // v279
  if (g.length) h += `<div class="fi-tit">Gerir o campo</div><div class="fi-ger">${g.join('')}</div>`;
  return h;
}
// v205 (05/11/2026, Valdo: "vou habilitar-lhes a removerem campos da rega com motivo de… todas as mudas mortas e falta de
// acesso para o campo"): técnico, supervisor e gestor retiram um campo da sua lista com um destes dois motivos; funciona sem
// rede (fila filaAlt tipo 'retirar' → RPC retirar_da_rega). Volta pela lista: «➕ Voltar a pôr um campo na rega».
// v208 (06/11/2026, Valdo): também «O campo não existe» (sugestão do Raul: PR973938 tem um só campo) e «Outro motivo» (Nuro)
const MOTIVOS_RETIRAR = [['mudas_mortas', '🥀 Todas as mudas mortas'], ['sem_acesso', '🚧 Sem acesso ao campo'], ['nao_existe', '❓ O campo não existe'], ['outro', '✏️ Outro motivo']];
const podeRetirar = (a) => !!(a && !a._proj && PODE_COORD.includes(S.perfil?.papel) && !S.perfil?.so_teste && meuCampo(a) && LS.get('emCurso')?.area_id !== a.id);
function ecraRetirar(id) {
  // v207 (06/11/2026, Valdo: "selecionar múltiplos campos que tenham a mesma justificação"): aceita um campo ou uma lista
  const ids = Array.isArray(id) ? id : [id];
  const L = ids.map((x) => S.areas.find((a) => a.id === x)).filter(podeRetirar);
  if (!L.length) return;
  const um = L.length === 1, a = L[0];
  let mot = null;
  folha(`<h2>${um ? (regaOn() ? 'Retirar este campo da rega' : 'Retirar este campo do projecto') : `Retirar ${L.length} campos da rega`}</h2>
    ${um ? `<p><b class="sem-trad">${esc(a.produtor)} · ${esc(a.pr)}</b>${a.activista_id ? ` · <span>equipa de</span> <span class="sem-trad">${esc(nomeAct(a.activista_id))}</span>` : ''}</p>`
      : `<div class="cartao pequeno sem-trad" style="max-height:30vh;overflow:auto">${L.map((x) => `${esc(x.produtor)} · ${esc(x.pr)}${x.activista_id ? ' · ' + esc(nomeAct(x.activista_id)) : ''}`).join('<br>')}</div>`}
    <p class="pequeno">${um ? (regaOn() ? 'O campo sai da lista de rega.' : 'O campo sai da lista de campos.') : 'Os campos saem da lista de rega, todos com o mesmo motivo e a mesma justificação.'} Escolha o motivo:</p>
    <div class="chips" id="rt-mot">${MOTIVOS_RETIRAR.map(([k, t]) => `<button class="chip" data-k="${k}">${t}</button>`).join('')}</div>
    <label>Justificação (obrigatória)<textarea id="rt-obs" rows="2" placeholder="Ex.: o caminho ficou cortado; as mudas secaram todas"></textarea></label>
    <p class="pequeno">Diga o que viu no campo, para o supervisor e o gestor perceberem porque o campo saiu da rega.</p>
    <p class="pequeno" id="rt-nx" style="display:none">«O campo não existe»: o campo não volta à rega sem o gestor, e o pagamento de incentivo é avisado para confirmar se o campo existe na base de incentivo.</p>
    <p class="pequeno">${regaOn() ? 'Para voltar a pôr o campo na rega: Campos › «➕ Voltar a pôr um campo na rega».' : 'Para o voltar a pôr: Campos › ⋯ › «➕ Voltar a pôr um campo no projecto».'}</p>
    <div id="rt-msg"></div>
    <button class="btn aviso" id="rt-ok">🗑 ${um ? (regaOn() ? 'Retirar da rega' : 'Retirar do projecto') : `Retirar os ${L.length} campos da rega`}</button><button class="btn sec" onclick="${um ? `abrirFicha('${esc(a.id)}')` : 'fecharFolha()'}">Cancelar</button>`);
  document.querySelectorAll('#rt-mot .chip').forEach((b) => (b.onclick = () => { mot = b.dataset.k; document.querySelectorAll('#rt-mot .chip').forEach((c) => c.classList.toggle('on', c === b)); $('#rt-nx').style.display = mot === 'nao_existe' ? '' : 'none'; }));
  $('#rt-ok').onclick = () => {
    if (!mot) return ($('#rt-msg').innerHTML = '<div class="msg erro">Escolha o motivo.</div>');
    if ($('#rt-obs').value.trim().length < 3) return ($('#rt-msg').innerHTML = '<div class="msg erro">Escreva a justificação.</div>');
    if (!confirm(um ? 'Retirar este campo da rega?' : `Retirar ${L.length} campos da rega?`)) return;
    const obs = $('#rt-obs').value.trim(), em = new Date().toISOString(), f = LS.get('filaAlt', []);
    for (const x of L) f.push({ id: crypto.randomUUID(), tipo: 'retirar', area_id: x.id, motivo: mot, obs, em });
    LS.set('filaAlt', f);
    const fora = new Set(L.map((x) => x.id));
    S.areas = S.areas.filter((x) => !fora.has(x.id)); LS.set('areas', S.areas);
    S.selRet = null;
    fecharFolha(); desenharMapa(); desenharLista(); if ($('#e-hoje').classList.contains('on')) desenharHoje();
    actSync(); sincronizar(true);
    const n = L.length;
    aviso(n === 1 ? (!regaOn() ? (navigator.onLine ? 'Campo retirado do projecto.' : 'Campo retirado do projecto. Será enviado quando houver rede.') : navigator.onLine ? 'Campo retirado da rega.' : 'Campo retirado da rega. Será enviado quando houver rede.')
      : (navigator.onLine ? `${n} campos retirados da rega.` : `${n} campos retirados da rega. Serão enviados quando houver rede.`), 'ok');
  };
}
// v207: escolher vários campos na lista (Campos) para os retirar com o mesmo motivo e a mesma justificação
const podeRetirarVarios = () => PODE_COORD.includes(S.perfil?.papel) && !S.perfil?.so_teste;
function retirarVarios(on) { S.selRet = on ? new Set() : null; S.selAtr = false; desenharLista(); }
// v314 (02/12/2026, Valdo; sugestão do Essumaila de 02/12: 71 campos de Maganja por atribuir, um a um): escolher vários campos e passá-los ao mesmo activista
const podeAtribuirVarios = () => !!S.perfil && podeAtribuir() && !S.perfil.so_teste;
const podeAtribuirCampo = (a) => !!(a && !a._proj && podeAtribuirVarios() && LS.get('emCurso')?.area_id !== a.id);
const podeSel = (a) => (S.selAtr ? podeAtribuirCampo(a) : podeRetirar(a));
function atribuirVarios(on) { S.selRet = on ? new Set() : null; S.selAtr = !!on; desenharLista(); }
function ecraAtribuirVarios(ids) {
  const L = ids.map((id) => S.areas.find((x) => x.id === id)).filter(podeAtribuirCampo); if (!L.length) return;
  const daEquipa = (t) => !S.visiveis || S.visiveis.includes(t);
  const prox = activistasProximos(L.find((a) => a.latitude != null) || L[0]).filter((p) => daEquipa(p.id)).slice(0, 3);
  const km = (d) => d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km';
  const resto = S.activistas.filter((t) => activo(t) && daEquipa(t.id) && !prox.some((p) => p.id === t.id));
  const comAct = L.filter((a) => a.activista_id).length, outra = L.filter((a) => listaPropria() && a.activista_id && !daEquipa(a.activista_id)).length;
  const pl = L.reduce((s, a) => s + (Number(a.vivas) || 0), 0);
  folha(`<h2>👤 Atribuir vários campos</h2>
    <p class="pequeno"><b>${L.length}</b> <span>campos escolhidos</span> · <span>${num(pl)} plantas vivas</span></p>
    <div class="pequeno" style="max-height:140px;overflow:auto;margin-bottom:8px">${L.map((a) => `<div><span class="sem-trad">${esc(a.produtor)}</span> · ${esc(a.pr)} · ${esc(a.comunidade)}${a.activista_id ? ` · <span>agora:</span> <span class="sem-trad">${esc(nomeAct(a.activista_id))}</span>` : ''}</div>`).join('')}</div>
    <label>Atribuir a<select id="ta-act"><option value="">— Escolha o activista —</option>
      ${prox.length ? `<optgroup label="Mais próximos (campo da lista mais perto)">${prox.map((p) => `<option value="${p.id}">${esc(nomeAct(p.id))} — ${km(p.d)} (${esc(p.com)})</option>`).join('')}</optgroup>` : ''}
      <optgroup label="Todos">${resto.map((t) => `<option value="${t.id}">${esc(t.nome)} — ${esc(t.comunidade_principal || '')}</option>`).join('')}</optgroup>
    </select></label>
    ${outra ? `<div class="msg erro" id="ta-outra">${outra === 1 ? '1 campo é de outra equipa' : `${outra} campos são de outras equipas`}: ao gravar passam para a sua equipa.</div>` : ''}
    <label><span id="ta-mot-l">${comAct ? 'Porque muda o activista destes campos? (obrigatório)' : 'Motivo (opcional)'}</span><textarea id="ta-motivo" rows="2" placeholder="Escreva o motivo"></textarea></label>
    <p class="pequeno">Regra: rega o activista da comunidade onde o campo está. Confirme antes de gravar.</p>
    <div id="ta-msg"></div>
    <button class="btn" id="ta-ok">Gravar</button>
    <button class="btn sec" onclick="fecharFolha()">Cancelar</button>`);
  $('#ta-ok').onclick = () => {
    const novo = $('#ta-act').value, motivo = $('#ta-motivo').value.trim();
    if (!novo) return ($('#ta-msg').innerHTML = '<div class="msg erro">Escolha o activista.</div>');
    const mudam = L.filter((a) => a.activista_id !== novo);
    if (!mudam.length) return ($('#ta-msg').innerHTML = '<div class="msg erro">Estes campos já são deste activista.</div>');
    if (mudam.some((a) => a.activista_id) && motivo.length < 3) return ($('#ta-msg').innerHTML = '<div class="msg erro">Escreva o motivo.</div>');
    if (!confirm(`Atribuir ${mudam.length} campos a ${nomeAct(novo)}?`)) return;
    const f = LS.get('filaAlt', []);
    for (const a of mudam) { a.activista_id = novo; f.push({ id: crypto.randomUUID(), tipo: 'atrib', area_id: a.id, activista_id: novo, motivo: motivo || null }); }
    LS.set('filaAlt', f); LS.set('areas', S.areas);
    S.selRet = null; S.selAtr = false;
    fecharFolha(); desenharMapa(); desenharLista(); if ($('#e-hoje').classList.contains('on')) desenharHoje();
    actSync(); sincronizar(true);
    aviso(`${mudam.length} campos atribuídos a ${nomeAct(novo)}.${navigator.onLine ? '' : ' Serão enviados quando houver rede.'}`, 'ok');
  };
}
function marcarRetirar(id) {
  if (!S.selRet) return; const a = S.areas.find((x) => x.id === id); if (!podeSel(a)) return;
  S.selRet.has(id) ? S.selRet.delete(id) : S.selRet.add(id); desenharLista();
}
function retirarTodosMostrados() { if (!S.selRet) return; for (const id of S.ultLista || []) S.selRet.add(id); desenharLista(); }
function cartaoProposta(a) {
  return `<div class="cartao" style="border-left:4px solid #0b6e8a"><h3 style="margin:0 0 6px;font-size:15px">Área medida pelo activista — por aprovar</h3>
    <div class="lin"><span>Área</span><b>${textoArea(a.area_m2_proposta || areaPontos(a.poligono_proposto))}</b></div>
    ${a.proposta_em ? `<div class="lin"><span>Medida em</span><b>${fmtDataHora(a.proposta_em)}</b></div>` : ''}
    ${a.vivas ? `<div class="lin"><span>Plantas vivas na base</span><b>${num(a.vivas)} (${(a.vivas / ((a.area_m2_proposta || areaPontos(a.poligono_proposto)) / 10000)).toLocaleString(LOC, { maximumFractionDigits: 0 })} por ha)</b></div>` : ''}
    ${desenhoPontos(a.poligono_proposto)}
    <div style="display:flex;gap:8px;margin-top:8px"><button class="btn" style="margin:0" onclick="aprovarMedicao('${esc(a.id)}', true)">✓ Aprovar</button><button class="btn sec" style="margin:0" onclick="aprovarMedicao('${esc(a.id)}', false)">✗ Recusar</button></div>
    ${temPoligono(a) && !a.limites_abertos ? '<p class="pequeno">Este campo já tem limite. Para o substituir, abra antes a correcção em «Gerir o campo» › «🔓 Abrir a correcção da coordenada e da área».</p>' : ''}</div>`;
}
// v210 (07/11/2026, Valdo: "Deve passar a pedir motivo de recusa"): recusar a medição pede o motivo; o activista vê-o na ficha
function linhaRecusaMed(a) {
  if (!a.recusa_medicao_em) return '';
  return `<div class="msg erro"><b>Medição recusada</b> · <span>${fmtData(String(a.recusa_medicao_em).slice(0, 10))}</span>${a.recusa_medicao_por ? ` · <span>por</span> <span class="sem-trad">${esc(a.recusa_medicao_por)}</span>` : ''}<br>
    <span class="sem-trad">${esc(a.recusa_medicao_motivo || '')}</span><br><span>Meça a área de novo.</span></div>`;
}
function ecraRecusarMedicao(id) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  folha(`<h2>Recusar a medição da área</h2>
    <p class="pequeno"><span class="sem-trad">${esc(a.produtor)} · ${esc(a.pr)}-${esc(a.area_n)}</span></p>
    <label>Porque recusa esta medição? (obrigatório)</label>
    <textarea id="rm-mot" rows="3" placeholder="Ex.: o limite não é deste produtor; faltou um lado do campo"></textarea>
    <p class="pequeno">O activista vê este motivo na ficha do campo e mede de novo.</p>
    <div id="rm-msg"></div>
    <button class="btn" id="rm-ok">✗ Recusar a medição</button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Cancelar</button>`);
  $('#rm-ok').onclick = () => {
    const m = $('#rm-mot').value.trim();
    if (m.replace(/\s/g, '').length < 3) { $('#rm-msg').innerHTML = '<div class="msg erro">Escreva o motivo da recusa.</div>'; return; }
    aprovarMedicao(id, false, m);
  };
}
function aplicarAprovacao(a, sim, motivo) {
  if (sim) { a.recusa_medicao_motivo = null; a.recusa_medicao_em = null; a.recusa_medicao_por = null; }
  else if (motivo && a.poligono_proposto) { a.recusa_medicao_motivo = motivo; a.recusa_medicao_em = new Date().toISOString(); a.recusa_medicao_por = S.perfil.nome || null; }
  if (sim && a.poligono_proposto) {
    a.poligono = a.poligono_proposto; a.area_m2 = a.area_m2_proposta || areaPontos(a.poligono_proposto); a.limites_abertos = false;
    if (a.latitude == null) { const c = centroPontos(a.poligono); a.latitude = c[1]; a.longitude = c[0]; }
  }
  a.poligono_proposto = null; a.area_m2_proposta = null; a.proposta_em = null;
}
function aprovarMedicao(id, sim, motivo) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  if (sim && temPoligono(a) && !a.limites_abertos && S.perfil.papel !== 'gestor') return aviso('Este campo já tem limite. Para o substituir, abra antes a correcção em «Gerir o campo» › «🔓 Abrir a correcção da coordenada e da área».', 'erro');
  if (!sim && !motivo) return ecraRecusarMedicao(id);
  aplicarAprovacao(a, sim, motivo); LS.set('areas', S.areas);
  porNaFilaAlt({ tipo: 'aprovar', area_id: id, aprovar: sim, motivo: sim ? null : motivo });
  desenharMapa(true); desenharLista(); actHoje();   // v192 (02/11/2026, Nuro): a medição aprovada sai logo do «O meu dia»
  abrirFicha(id, `<div class="msg ok">${sim ? 'Medição aprovada: o limite do campo já vale.' : 'Medição recusada.'}</div>`);
}
const porAprovar = () => (S.perfil && PODE_COORD.includes(S.perfil.papel) ? S.areas.filter((a) => a.poligono_proposto) : []);
function ecraPorAprovar() {
  const L = porAprovar();
  folha(`<h2>Medições de área por aprovar</h2>${L.length ? L.map((a) => `<div class="item" onclick="abrirFicha('${esc(a.id)}')"><div><div class="nome">${esc(a.produtor)}</div>
    <div class="sub">${esc(a.pr)} · ${esc(a.comunidade)} · ${esc(nomeAct(a.activista_id))} · ${textoArea(a.area_m2_proposta || areaPontos(a.poligono_proposto))}</div></div></div>`).join('') : '<p class="pequeno">Nada por aprovar.</p>'}
    <button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
}
// v220 (09/11/2026, Valdo: "para que o técnico e o supervisor consigam habilitar que o ativista meça a área, não apenas o gestor,
// mesmo de um campo que já tem polígono feito"): técnico e supervisor abrem a correcção nos campos da sua lista, com motivo
// obrigatório (o gestor pode deixar vazio); fecha sozinho quando alguém grava a coordenada ou a área. Funciona sem rede.
const podeAbrirLimites = (a) => !!(a && !S.perfil?.so_teste && (S.perfil?.papel === 'gestor' || (['tecnico', 'supervisor'].includes(S.perfil?.papel) && meuCampo(a))));
function ecraAbrirLimites(id) {
  const a = S.areas.find((x) => x.id === id); if (!a || !podeAbrirLimites(a)) return;
  const obrig = S.perfil.papel !== 'gestor';
  folha(`<h2>Abrir a correcção da coordenada e da área</h2>
    <p class="pequeno"><span class="sem-trad">${esc(a.produtor)} · ${esc(a.pr)}-${esc(a.area_n)}</span></p>
    <p class="pequeno">O activista, o técnico e o supervisor passam a poder corrigir a coordenada e medir a área deste campo de novo. A medição do activista fica por aprovar pelo técnico ou pelo supervisor. Fecha sozinho depois de gravarem.</p>
    <label>${obrig ? 'Porque é preciso medir de novo? (obrigatório)' : 'Porque é preciso medir de novo? (opcional)'}</label>
    <textarea id="al-mot" rows="3" placeholder="Ex.: o limite não é deste campo; o ponto está fora do campo"></textarea>
    <div id="al-msg"></div>
    <button class="btn" id="al-ok">🔓 Abrir a correcção</button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Cancelar</button>`);
  $('#al-ok').onclick = () => {
    const m = $('#al-mot').value.trim();
    if (obrig && m.replace(/\s/g, '').length < 3) { $('#al-msg').innerHTML = '<div class="msg erro">Escreva o motivo.</div>'; return; }
    mudarLimites(id, true, m);
  };
}
function mudarLimites(id, abrir, motivo) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  a.limites_abertos = abrir; LS.set('areas', S.areas); porNaFilaAlt({ tipo: 'limites', area_id: id, abrir, motivo: abrir ? (motivo || null) : null });
  abrirFicha(id, `<div class="msg ok">${abrir ? 'O activista, o técnico e o supervisor já podem corrigir a coordenada e medir a área deste campo. Fecha sozinho depois de gravarem.' : 'Correcção fechada.'}</div>`);
}
// mudar a comunidade do campo (15/10/2026, Nuro/Valdo): técnico, supervisor e gestor; a zona volta a "por definir"
function ecraComunidade(id) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  const lista = [...new Set([...(S.comunidades || []), ...S.areas.map((x) => x.comunidade)].filter(Boolean))].sort((x, y) => x.localeCompare(y));
  folha(`<h2>${esc(a.produtor)}</h2><p class="pequeno">${esc(a.pr)} · comunidade actual: <b>${esc(a.comunidade)}</b>${a.zona ? ' › ' + esc(a.zona) : ''}</p>
    <label>Nova comunidade<select id="cm-com">${lista.map((c) => `<option ${c === a.comunidade ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
    <p class="pequeno">Mude só se o campo fica noutra comunidade. ${zonasDe(a.comunidade).length || lista.some((c) => zonasDe(c).length) ? 'A zona volta a ficar por definir.' : ''}</p>
    <button class="btn" onclick="gravarComunidade('${esc(id)}')">Gravar</button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Cancelar</button>`);
}
function gravarComunidade(id) {
  const a = S.areas.find((x) => x.id === id), c = $('#cm-com').value; if (!a || !c) return;
  if (c === a.comunidade) return abrirFicha(id);
  a.comunidade = c; a.zona = null; LS.set('areas', S.areas);
  porNaFilaAlt({ tipo: 'comunidade', area_id: id, comunidade: c });
  desenharLista(); desenharMapa(true);
  if (zonasDe(c).length) return ecraZona(id);
  abrirFicha(id, `<div class="msg ok">Comunidade mudada para ${esc(c)}.</div>`);
}
// zonas dentro de uma comunidade (ex.: Palma › Incularino)
const zonasDe = (com) => (Array.isArray(S.zonas) ? S.zonas : []).filter((z) => z.comunidade === com).map((z) => z.zona);
function ecraZona(id) {
  const a = S.areas.find((x) => x.id === id);
  folha(`<h2>${esc(a.produtor)}</h2><p class="pequeno">${esc(a.pr)} · ${esc(a.comunidade)} · activista: <b>${esc(nomeAct(a.activista_id))}</b></p>
    <label>Zona<select id="z-zona"><option value="">(por definir)</option>${zonasDe(a.comunidade).map((z) => `<option ${z === a.zona ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select></label>
    <button class="btn" onclick="gravarZona('${esc(id)}')">Gravar</button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Cancelar</button>`);
}
function gravarZona(id) {
  const a = S.areas.find((x) => x.id === id), z = $('#z-zona').value || null;
  a.zona = z; LS.set('areas', S.areas);
  porNaFilaAlt({ tipo: 'zona', area_id: id, zona: z }); desenharLista();
  abrirFicha(id, `<div class="msg ok">Zona ${z ? 'definida: ' + esc(z) : 'retirada'}.${navigator.onLine ? '' : ' Será enviada quando houver rede.'}</div>`);
}
function porNaFilaAlt(x) { const f = LS.get('filaAlt', []); f.push({ id: crypto.randomUUID(), ...x }); LS.set('filaAlt', f); actSync(); sincronizar(true); }
// leitura contínua do GPS: mostra a precisão a melhorar e só deixa gravar abaixo do limite
let vigiaCoord = null;
function pararVigia() { if (vigiaCoord != null) { navigator.geolocation.clearWatch(vigiaCoord); vigiaCoord = null; } pararMedicao(); pararPlantas(); }
function ecraCoordenada(id) {
  const a = S.areas.find((x) => x.id === id);
  pararVigia(); S.coordPendente = null;
  folha(`<h2>${esc(a.produtor)}</h2>
    <div class="msg info"><b>Onde ficar:</b> no centro do campo, longe de árvores grandes, casas e viaturas.
      Telefone parado, à altura do peito, ecrã para cima. Espere 30 a 60 segundos até a precisão baixar.</div>
    <div class="cartao"><div class="lin"><span>Precisão agora</span><b id="c-prec">a ler…</b></div>
      <div class="lin"><span>Coordenada</span><b id="c-pos">—</b></div></div>
    <div id="c-lim"></div>
    <p class="pequeno">Só pode gravar com precisão de ${CFG.precisaoCoord} m ou melhor. O ideal é ${CFG.precisaoIdeal} m ou menos.</p>
    <button class="btn" id="c-gravar" disabled onclick="gravarCoordenada()">Gravar esta coordenada</button>
    <button class="btn sec" onclick="pararVigia();abrirFicha('${esc(id)}')">Cancelar</button>`);
  if (!navigator.geolocation) return aviso('Este telefone não tem GPS disponível no navegador.', 'erro');
  vigiaCoord = navigator.geolocation.watchPosition((p) => {
    const prec = Math.round(p.coords.accuracy), el = $('#c-prec');
    if (!el) return pararVigia();                                    // saiu do ecrã
    const melhor = S.coordPendente && S.coordPendente.precisao <= prec ? S.coordPendente : { area_id: id, lat: p.coords.latitude, lon: p.coords.longitude, precisao: prec };
    S.coordPendente = melhor;                                       // guarda a melhor leitura até agora
    el.textContent = `±${prec} m` + (melhor.precisao < prec ? ` (melhor até agora: ±${melhor.precisao} m)` : '');
    el.style.color = melhor.precisao <= CFG.precisaoIdeal ? '#1b5e20' : melhor.precisao <= CFG.precisaoCoord ? '#ef8f00' : '#c62828';
    $('#c-pos').textContent = `${melhor.lat.toFixed(6)}, ${melhor.lon.toFixed(6)}`;
    $('#c-gravar').disabled = melhor.precisao > CFG.precisaoCoord;
    avisoLimiteLonge(a, melhor);
  }, (e) => { const el = $('#c-prec'); if (el) el.textContent = e.code === 1 ? 'sem autorização de localização' : 'sem sinal de GPS'; },
  { enableHighAccuracy: true, maximumAge: 1000, timeout: 60000 });
}
// v238 (14/11/2026, sugestão do Shella pelo 💡): com limite, a entrada usa o limite e não a coordenada. Se a pessoa está
// longe do limite, corrigir só a coordenada não resolve: a app diz para medir a área.
const kmOuM = (d) => d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1).replace('.', ',') + ' km';
function limiteLonge(a, x) { return temPoligono(a) && x ? distPoligono(x.lat, x.lon, a.poligono) : 0; }
function avisoLimiteLonge(a, x) {
  const el = $('#c-lim'); if (!el) return;
  const d = limiteLonge(a, x);
  if (d <= CFG.margemPoligono) { el.innerHTML = ''; return; }
  if (el.dataset.d === String(Math.round(d / 10))) return;
  el.dataset.d = String(Math.round(d / 10));
  el.innerHTML = `<div class="msg erro"><b>⚠️ O limite deste campo fica longe daqui.</b> Distância ao limite: <b>${kmOuM(d)}</b>.<br>
    A entrada no campo usa o limite, não a coordenada: corrigir só a coordenada não resolve. Meça a área a andar à volta do campo.</div>
    <button class="btn" id="c-medir" onclick="pararVigia();ecraMedir('${esc(a.id)}')">📐 Medir a área (andar à volta do campo)</button>`;
}
function gravarCoordenada() {
  const x = S.coordPendente; if (!x || x.precisao > CFG.precisaoCoord) return;
  pararVigia();
  const a = S.areas.find((y) => y.id === x.area_id);
  const longe = limiteLonge(a, x) > CFG.margemPoligono;
  a.latitude = x.lat; a.longitude = x.lon; a.limites_abertos = false; LS.set('areas', S.areas);    // aparece já no mapa deste telefone
  porNaFilaAlt({ tipo: 'coord', ...x }); S.coordPendente = null; desenharMapa(); desenharLista();
  if (!a.activista_id && podeAtribuir(a)) return ecraAtribuir(a.id, '<div class="msg ok">Coordenada gravada. Agora atribua o campo a um activista.</div>');
  abrirFicha(a.id, '<div class="msg ok">Coordenada gravada.</div>' + (longe ? '<div class="msg erro" id="c-lim-ficha">A entrada continua a usar o limite antigo, que fica longe deste ponto. Para o corrigir: «Gerir o campo» › «🔓 Abrir a correcção da coordenada e da área» e depois «📐 Medir a área de novo».</div>' : ''));
}
// activistas ordenados pela distância do campo mais próximo que já têm na lista
function activistasProximos(a) {
  if (a.latitude == null) return [];
  const melhor = {};
  for (const b of S.areas) {
    if (!b.activista_id || b.id === a.id || b.latitude == null) continue;
    const d = metros([a.latitude, a.longitude], [b.latitude, b.longitude]);
    if (!(b.activista_id in melhor) || d < melhor[b.activista_id].d) melhor[b.activista_id] = { d, com: b.comunidade };
  }
  return Object.entries(melhor).map(([id, o]) => ({ id, ...o })).sort((x, y) => x.d - y.d);
}
// nome do supervisor do activista do campo, e texto curto da equipa de um campo fora da lista
const supDe = (a) => (S.activistas.find((t) => t.id === a.activista_id) || {}).supervisor || '';
const tecDe = (a) => (S.activistas.find((t) => t.id === a.activista_id) || {}).tecnico || '';
const equipaDe = (a) => (a.activista_id ? `equipa de ${nomeAct(a.activista_id)}${supDe(a) ? ' · ' + supDe(a) : ''}` : 'sem activista, fora das comunidades da sua equipa');
function botaoPassar(a) {
  return podeAtribuir(a) ? `<button class="btn sec" onclick="ecraAtribuir('${esc(a.id)}')">➡️ Passar para a minha equipa</button>` : '';
}
function ecraAtribuir(id, nota = '') {
  const a = S.areas.find((x) => x.id === id), daEquipa = (t) => !S.visiveis || S.visiveis.includes(t);
  const outra = listaPropria() && a.activista_id && !daEquipa(a.activista_id);
  const pedeMotivo = outra || (S.perfil.papel === 'tecnico' && a.activista_id);
  const prox = activistasProximos(a).filter((p) => daEquipa(p.id)).slice(0, 3);
  const km = (d) => d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km';
  const resto = S.activistas.filter((t) => activo(t) && daEquipa(t.id) && !prox.some((p) => p.id === t.id));
  folha(`${nota}<h2>${esc(a.produtor)}</h2><p class="pequeno">${esc(a.pr)} · ${esc(a.comunidade)} · activista actual: <b>${esc(nomeAct(a.activista_id))}</b></p>
    ${propostaId(a) ? `<div class="msg info">Proposta da base: <b>${esc(nomeAct(propostaId(a)))}</b></div>` : ''}
    <label>Atribuir a<select id="t-act">
      ${prox.length ? `<optgroup label="Mais próximos (campo da lista mais perto)">${prox.map((p) => `<option value="${p.id}">${esc(nomeAct(p.id))} — ${km(p.d)} (${esc(p.com)})</option>`).join('')}</optgroup>` : ''}
      <optgroup label="Todos">${resto.map((t) => `<option value="${t.id}">${esc(t.nome)} — ${esc(t.comunidade_principal || '')}</option>`).join('')}</optgroup>
    </select></label>
    ${outra ? `<div class="msg erro">Este campo é da equipa de ${esc(nomeAct(a.activista_id))}. Ao gravar passa para a sua equipa e sai da lista dessa equipa.</div>` : ''}
    ${pedeMotivo ? `<label>${outra ? 'Porque passa este campo para a sua equipa?' : 'Porque muda o activista deste campo?'}<textarea id="t-motivo" rows="2" placeholder="Escreva o motivo"></textarea></label>` : ''}
    <p class="pequeno">Regra: rega o activista da comunidade onde o campo está. Confirme antes de gravar.</p>
    <button class="btn" onclick="gravarAtribuicao('${esc(id)}')">Gravar</button>
    <button class="btn sec" onclick="abrirFicha('${esc(id)}')">Cancelar</button>`);
  if (propostaId(a) && daEquipa(propostaId(a))) $('#t-act').value = propostaId(a);
}
function gravarAtribuicao(id) {
  const a = S.areas.find((x) => x.id === id), novo = $('#t-act').value;
  if (!novo) return;
  const motivo = $('#t-motivo') ? $('#t-motivo').value.trim() : '';
  if ($('#t-motivo') && motivo.length < 3) { alert('Escreva o motivo.'); return; }
  a.activista_id = novo; LS.set('areas', S.areas);
  porNaFilaAlt({ tipo: 'atrib', area_id: id, activista_id: novo, motivo: motivo || null }); desenharMapa(); desenharLista();
  abrirFicha(id, `<div class="msg ok">Campo atribuído a ${esc(nomeAct(novo))}.${navigator.onLine ? '' : ' Será enviado quando houver rede.'}</div>`);
}
async function recarregarAreas() {
  const ar = await lerAreas();
  if (ar.error) return;
  S.areas = aplicarPendentes(semNulos(ar.data)); LS.set('areas', S.areas);
}
function aplicarPendentes(lista) {                          // o que ainda não foi enviado continua a valer neste telefone
  for (const x of LS.get('filaAlt', [])) { const a = lista.find((y) => y.id === x.area_id); if (!a) continue; if (x.tipo === 'coord') { a.latitude = x.lat; a.longitude = x.lon; } else if (x.tipo === 'zona') a.zona = x.zona;
    else if (x.tipo === 'comunidade') { a.comunidade = x.comunidade; a.zona = null; }
    else if (x.tipo === 'limites') a.limites_abertos = x.abrir;
    else if (x.tipo === 'recontagem') {}                            // tipo antigo (v64–v66): já não muda nada
    else if (x.tipo === 'aprovar') aplicarAprovacao(a, x.aprovar, x.motivo);
    else if (x.tipo === 'poligono' && x.proposta) { a.poligono_proposto = x.pontos; a.area_m2_proposta = x.area_m2; a.proposta_em = x.medido_em; }
    else if (x.tipo === 'poligono') { a.limites_abertos = false; a.poligono = x.pontos; a.area_m2 = x.area_m2; if (a.latitude == null) { const c = centroPontos(x.pontos); a.latitude = c[1]; a.longitude = c[0]; } }
    else if (x.tipo === 'plantas_rega' || x.tipo === 'tuk_rega') {}                          // correcção das plantas de uma rega: não muda o campo
    else if (['aval_sug', 'com_act', 'justif', 'dia_sem_rega', 'dia_sem_rega_rem', 'retirar'].includes(x.tipo)) {}           // resposta a uma sugestão, comunidade do activista: não mudam o campo
    else if (!String(x.tipo).startsWith('planta')) a.activista_id = x.activista_id; }
  for (const x of LS.get('filaRecG', [])) if (x.op === 'validar' && x.sim) { const a = lista.find((y) => y.id === x.area_id); if (a) a.vivas = x.vivas; }   // validação por enviar
  const fora = new Set(LS.get('filaAlt', []).filter((x) => x.tipo === 'retirar').map((x) => x.area_id));   // v205: retirados por enviar
  return fora.size ? lista.filter((a) => !fora.has(a.id)) : lista;
}

function abrirFicha(id, nota = '') {
  const a = S.areas.find((x) => x.id === id); if (!a) return LS.get('emCurso')?.area_id !== id && projCampo(id) ? fichaCampoProj(id) : fichaEmCursoFora(id, nota);
  S.fichaAberta = id;
  const s = situacao(a), emCurso = LS.get('emCurso');
  const d = S.pos ? distCampo(a, S.pos) : null;
  const podeRegar = PODE_REGAR.includes(S.perfil.papel) && (S.perfil.papel === 'activista' || a.activista_id);
  let acc = '', pelaBtn = '';
  const ac = actCurso(), pc = pltCurso();
  if (pc && pc.area_id === a.id) acc = fichaPltCurso(pc);   // v300
  else if (pc) acc = `<div class="msg info">🌳 <span>Tem o plantio de outro campo em curso. Termine primeiro.</span></div><button class="btn sec" onclick="abrirFicha('${esc(pc.area_id)}')">Abrir o campo em curso</button>`;
  else if (ac && ac.area_id === a.id) acc = fichaActCurso(ac);
  else if (ac) acc = `<div class="msg info">🌱 <span>Tem a cava-roda e o mulching de outro campo em curso. Termine primeiro.</span></div><button class="btn sec" onclick="abrirFicha('${esc(ac.area_id)}')">Abrir o campo em curso</button>`;
  else if (emCurso && emCurso.area_id === a.id) acc = (emCurso.motivo_tecnico ? `<div class="msg info">🤝 <span>Rega pela equipa: conta na ronda da equipa de</span> <b class="sem-trad">${esc(nomeAct(a.activista_id))}</b>.</div>` : '') + (emCurso.agua_em
      ? `<div class="msg ok">Água (tuk-tuk) no campo às ${fmtHora(emCurso.agua_em)}.</div>${emCurso.tuk ? `<div class="msg info"><span>🛺 Tuk-tuk:</span> <b class="sem-trad">${esc(tukNome(emCurso.tuk))}</b></div>` : ''}${linhaVoltas(emCurso)}${(S.tuks || []).length ? `<button class="btn sec" id="b-mais-agua" onclick="pedirMaisAgua()">💧 <span>Chegou mais água (outra volta do tuk-tuk)</span></button>` : ''}`
      : emCurso.sem_vivas
      ? `<div class="msg info">🥀 <span>Sem plantas vivas para regar: tire a fotografia das plantas mortas ou secas e marque a saída com 0 plantas regadas.</span></div>
         <button class="btn sec" onclick="semVivas(false)">Afinal há plantas vivas para regar</button>`
      : `<button class="btn" onclick="pedirTuk(false)">💧 Chegou a água (tuk-tuk) agora</button>
         <button class="btn sec" onclick="pedirTuk(true)">A água já estava no campo quando chegámos</button>
         <button class="btn sec" onclick="semVivas(true)">🥀 Não há plantas vivas para regar (mudas mortas ou secas)</button>`) + cartaoFotosRega(emCurso) +
    `<button class="btn aviso" onclick="ecraSaida()">Terminei — marcar saída</button>
     <button class="btn sec" onclick="ecraNaoRegou()">🚫 Não houve rega neste campo</button>` +
    (!emCurso.fotos?.rega && Date.now() - new Date(emCurso.entrada_em) < 3600e3 ? `<button class="btn sec" onclick="entradaEngano()">↩️ Marquei a entrada no campo errado</button>` : '');
  else if (emCurso) acc = `<div class="msg info">Tem a rega de outro campo em curso. Termine-a primeiro.</div><button class="btn sec" onclick="abrirFicha('${esc(emCurso.area_id)}')">Abrir o campo em curso</button>`;
  else if (!regaOn() && ((podeRegar && meuCampo(a)) || podeSemEquipa(a))) {   // v288: também nos campos sem activista             // v277: rega desligada: só a cava-roda e o mulching
    S.motTec = null;
    acc = (podeAct(a) && !dentroHora() && horasExtras(actDe(a)) ? `<p class="pequeno" style="margin:4px 0 0;text-align:center">${textoHorasExtras(horasExtras(actDe(a)))}</p>` : '') + (campoPlantio(a) ? botoesPlt(a) : botaoAct(a));   // v300: campos da campanha do plantio
  }
  else if (podeRegar && meuCampo(a)) {
    S.motTec = null;                                             // v166: a escolha «pela equipa» faz-se de novo a cada entrada
    const sem = porEquipa(a), pela = !sem && podeTecEquipa(a);
    const bl = (souActivista() && a.activista_id === S.perfil.activista_id) || sem ? bloqueioAgua(a) : null;   // v204
    acc = (sem ? `<div class="msg info">📵 <span>${esc(nomeAct(a.activista_id))} não tem telemóvel: a rega que registar aqui conta a sério para a equipa dele.</span></div>` : '') +
      (bl ? `<div class="msg erro">💧 <span>Este campo já recebeu água. A equipa ainda tem</span> <b>${bl.length}</b> <span>campos que nunca receberam água: regue esses primeiro. Para regar este campo, o supervisor tem de autorizar (pode ser já para hoje).</span></div>
        <button class="btn" onclick="ecraBloqueioAgua('${esc(a.id)}')">💧 Ver os campos que nunca receberam água</button>`
        : apoioMeu(a.id)?.so_actividade ? `<div class="msg info" id="ap-so-ficha">🤝 <span>Apoio só para a cava-roda e o mulching. A rega deste campo é da equipa de</span> <b class="sem-trad">${esc(nomeAct(a.activista_id))}</b>.</div>`
        : (souActivista() || sem) && !podeComecar(actDe(a)) ? `<div class="msg info" id="aviso-depois">⏰ <span>${MSG_DEPOIS}</span></div>`
        : `<button class="btn principal" onclick="marcarEntrada('${esc(a.id)}')">Cheguei — marcar entrada</button>`) +
      ((souActivista() || sem) && !dentroHora() && horasExtras(actDe(a)) ? `<p class="pequeno" style="margin:4px 0 0;text-align:center">${textoHorasExtras(horasExtras(actDe(a)))}</p>` : '') +
      (pela ? `<p class="pequeno" style="margin:4px 0 0;text-align:center">Rega de teste: não conta para a equipa.</p>` : '') + botaoAct(a);
    if (pela) pelaBtn = `<button class="btn sec" onclick="ecraRegaPelaEquipa('${esc(a.id)}')">🤝 Regar pela equipa (conta na ronda)</button>`;
  }
  // horas extras (15/11/2026, Valdo: também o gestor): na ficha, para a equipa deste campo, depois das 15:30
  if (podeActivarHE() && a.activista_id && meuCampo(a) && !dentroHora()) {
    const h = horasExtras(a.activista_id);
    acc += h ? `<p class="pequeno" id="he-ficha">${textoHorasExtras(h)}${botaoCancelarHE(a.activista_id)}</p>`
      : `<button class="btn sec" id="he-ficha" onclick="activarHorasExtras('${esc(a.activista_id)}');abrirFicha('${esc(a.id)}')">⏰ <span>Activar horas extras hoje para a equipa de</span> <span class="sem-trad">${esc(nomeAct(a.activista_id))}</span></button>`;
  }
  if (!pc && !ac && !emCurso && pltTeste(a)) acc += botoesPltTeste(a);   // v301: plantio em teste
  const alheio = !meuCampo(a); S.soVer = alheio;
  folha(`${nota}<h2 style="margin:0">${esc(a.produtor)}</h2>
   <p class="pequeno" style="margin:2px 0 6px">${esc(a.pr)}-${a.area_n ?? '—'} · ${esc(a.comunidade)}${a.zona ? ' › ' + esc(a.zona) : ''}</p>
   <div class="it-tags" style="margin:0 0 8px">${regaOn() || !['por', 'feita', 'terminar', 'teste', 'plt27'].includes(s.cod) ? `<span class="tag t-${s.cod}">${s.txt}</span>` : ''}${nuncaAgua(a) && regaOn() ? '<span class="tag t-nunca">💧 <span>Nunca recebeu água</span></span>' : ''}${eNovo(a) && regaOn() ? '<span class="tag t-novo">Novo na rega</span>' : ''}${tagEstavaRega(a)}${campoPlantio(a) ? `<span class="tag t-novo">🌳 <span>Campanha</span> ${a.campanha} · <span>plantio</span></span>` : ''}${campoPlantio(a) && sobrepoe(a).length ? '<span class="tag t-pltsob">⚠️ <span>Sobrepõe campo antigo</span></span>' : ''}</div>
   <div class="cartao fi-res" style="margin:0 0 8px">
    <div class="lin"><span>Activista</span><b>${esc(nomeAct(a.activista_id))}</b></div>
    <div class="lin"><span>Plantas vivas</span><b>${a.vivas != null ? num(a.vivas) : '—'}${a.instaladas != null ? ` <span>de</span> ${num(a.instaladas)}` : ''}</b></div>
    ${regaOn() ? `<div class="lin"><span>Última rega</span><b>${fmtData(ultimaAgua(a) || s.u)}</b></div>` : campoPlantio(a) ? `<div class="lin"><span>Plantio</span><b>${esc(situacaoPlt(a).txt)}</b></div>` : linhaCrFicha(a)}
    ${d != null ? `<div class="lin"><span>Distância${temPoligono(a) ? ' (à borda)' : ''}</span><b>${d === 0 ? 'dentro do campo' : (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km') + (a.latitude != null ? ' · ' + rumo(S.pos, [a.latitude, a.longitude]) : '')}</b></div>` : ''}
    <details class="fi-mais" ${window.__TAR_ABERTAS ? 'open' : ''}><summary><span>${regaOn() ? 'Ver todos os dados (técnico, supervisor, área, regas…)' : 'Ver todos os dados (técnico, supervisor, plantas, área…)'}</span></summary>
    <div class="lin"><span>PR · área</span><b>${esc(a.pr)} · ${a.area_n ?? '—'}</b></div>
    <div class="lin"><span>Comunidade</span><b>${esc(a.comunidade)}</b></div>
    ${zonasDe(a.comunidade).length ? `<div class="lin"><span>Zona</span><b>${a.zona ? esc(a.zona) : '<span class="pequeno">por definir</span>'}</b></div>` : ''}
    ${a.activista_id ? `<div class="lin"><span>Técnico</span><b class="sem-trad">${esc(tecDe(a) || '—')}</b></div><div class="lin"><span>Supervisor</span><b class="sem-trad">${esc(supDe(a) || '—')}</b></div>` : ''}
    ${a.instaladas != null ? `<div class="lin"><span>Plantas instaladas</span><b>${num(a.instaladas)}</b></div>` : ''}<div class="lin"><span>Plantas vivas</span><b>${a.vivas != null ? num(a.vivas) : '—'}</b></div>${a.instaladas != null && a.vivas != null && a.instaladas >= a.vivas ? `<div class="lin"><span>Plantas mortas</span><b>${num(a.instaladas - a.vivas)}</b></div>` : ''}
    ${a.wa_ultima && regaOn() ? `<div class="lin"><span>Registo do WhatsApp</span><b>${a.wa_por_pr ? '<span>só por produtor (não diz o campo)</span>' : `${fmtData(a.wa_ultima)} · ${a.wa_n || 1} ${a.wa_n > 1 ? '<span>regas</span>' : '<span>rega</span>'}`}</b></div>` : ''}
    ${regaOn() ? linhasRegasCampo(a) : ''}
    ${eNovo(a) && regaOn() ? `<div class="lin"><span>Na rega desde</span><b>${fmtData(a.reactivada_em.slice(0, 10))} <span class="tag t-novo">Novo na rega</span></b></div>` : ''}
    <div class="lin"><span>Limite do campo</span><b>${temPoligono(a) ? 'polígono' : '<span class="pequeno">só ponto (sem polígono)</span>'}</b></div>
    ${temPoligono(a) ? `<div class="lin"><span>Área</span><b>${textoArea(a.area_m2 || areaPontos(a.poligono))}${a.area_m2 ? ' <span class="pequeno">(medida no campo)</span>' : ''}</b></div>` : ''}
    </details>
   </div>
    ${linhaOutraEquipa(a, s)}
    ${s.pt ? `<div class="msg info">⏳ <span>Rega a meio nesta ronda: regadas</span> ${num(s.pt.regadas)} <span>de</span> ${num(plantasN(a))} <span>plantas</span>${s.pt.data ? ` (${fmtData(s.pt.data)})` : ''}. <span>O campo só fecha quando regarem as que faltam, ou se as que faltam forem mudas secas ou mortas.</span></div>` : ''}
    ${a.latitude == null ? '<div class="msg erro">Este campo não tem coordenada na base. A entrada fica registada sem validação de GPS.</div>' : ''}
   ${alheio ? `<div class="msg info"><div>Este campo não está na sua lista. Só pode ver.</div><div class="pequeno">${esc(equipaDe(a))}</div></div>` : ''}${campoPlantio(a) ? avisoSobrepoe(a) : ''}${cartaoApoioCampo(a)}${cartaoQueimada(a)}${cartaoRecontagem(a, true)}${avisoCampo(a.id)}${cartaoAutorizacao(a, alheio)}${acc}${window.DEMO && a.latitude != null ? `<button class="chip" style="border-color:#6a1b9a;color:#6a1b9a;margin:6px 0" onclick="DEMO.irPara('${esc(a.id)}')">🎬 Pôr-me neste campo (simulação)</button><p class="pequeno" style="margin:0 0 6px">Só na simulação: a app faz de conta que está dentro deste campo, para poder marcar a entrada aqui. No terreno a app usa o GPS do telefone e este botão não aparece.</p>` : ''}${parFicha(a, pelaBtn)}${alheio ? '' : botaoMonitoria(a)}${alheio ? botaoPassar(a) + (podeMorb() ? `<button class="btn sec" onclick="ecraMorbidas('${esc(a.id)}')">🩺 <span>Inventário de plantas mórbidas</span></button>` : '') : botoesCampo(a)}${campoPlantio(a) || pltTeste(a) ? '<div id="f-plt"></div>' : ''}<div id="f-morb"></div><div id="f-regas"></div><div id="f-cav"></div><div id="f-mon"></div>`);
  S.soVer = false;
  if (campoPlantio(a) || pltTeste(a)) plantioDoCampo(a.id);   // v300; v301: registos de teste
  if (navigator.onLine) { regasDoCampo(a.id); monitoriasDoCampo(a.id); }
  morbidasDoCampo(a.id);
  actividadesDoCampo(a.id);   // também sem rede (as do telefone)   // a pedido, não atrasa a ficha
}

// ---------- entrada ----------
async function validarPosicao(a) {
  const margem = temPoligono(a) ? CFG.margemPoligono : CFG.margemGPS, temSitio = a.latitude != null || temPoligono(a);
  const c = await lerGPSBom(25, 20000, temSitio ? (k) => distCampo(a, [k.latitude, k.longitude]) <= margem + Math.min(k.accuracy, 50) : () => true);
  const precisao = Math.round(c.accuracy);
  if (a.latitude == null && !temPoligono(a)) return { lat: c.latitude, lon: c.longitude, precisao, dist: null, valido: null };
  const dist = Math.round(distCampo(a, [c.latitude, c.longitude]));
  const valido = dist <= (temPoligono(a) ? CFG.margemPoligono : CFG.margemGPS) + Math.min(precisao, 50);
  return { lat: c.latitude, lon: c.longitude, precisao, dist, valido, poligono: temPoligono(a) };
}
// ---------- início do dia: pessoas presentes na equipa ----------
const jornadaHoje = () => { const j = LS.get('jornada'); return j && j.data === hojeISO() ? j : null; };
// Pessoas da equipa por nome (v135, 28/10/2026, Valdo: lista do RH com os sazonais de cada activista). O activista marca quem
// veio; as faltas passam a ter nome. Sem lista de nomes, continua o número. Pessoas = activista + marcados + outras pessoas.
const VER_MEMBROS = ['activista', 'tecnico', 'supervisor', 'gestor', 'director', 'me'];
const membrosDe = (act) => (S.membros || []).filter((m) => m.activista_id === act);
// v171 (01/11/2026, Valdo): o activista não apareceu — o técnico/supervisor regista quem da equipa veio (presTec, no telefone)
const presTec = (act) => { const p = LS.get('presTec', {})[act]; return p && p.data === hojeISO() ? p : null; };
const activistaAusente = (act) => !!presTec(act)?.ausente || (() => { const a = LS.get('ausentes', null); return !!(a && a.data === hojeISO() && (a.ids || []).includes(act)); })();
function faltaramHoje(act) {                              // nomes de quem não veio hoje (do telefone ou do servidor)
  const aus = activistaAusente(act) ? [nomeAct(act) + ' (activista)'] : [];
  const l = membrosDe(act); if (!l.length) return aus.length ? aus : null;
  const pt = presTec(act); if (pt) return [...aus, ...l.filter((m) => !pt.presentes.includes(m.id)).map((m) => m.nome)];
  const j = souActivista() && act === S.perfil?.activista_id ? jornadaHoje() : null;
  if (j && Array.isArray(j.presentes)) return l.filter((m) => !j.presentes.includes(m.id)).map((m) => m.nome);
  if (!l.some((m) => m.presente_hoje != null)) return aus.length ? aus : null;
  return [...aus, ...l.filter((m) => m.presente_hoje === false).map((m) => m.nome)];
}
const linhaFaltaram = (act) => { const f = faltaramHoje(act);
  return f && f.length ? `<div class="pequeno" style="color:var(--crit,#b42318)"><span>Faltou:</span> <span class="sem-trad">${f.map(esc).join(', ')}</span></div>` : ''; };
function ecraJornada(depois = '') {
  const j = jornadaHoje(), l = membrosDe(S.perfil.activista_id), dep = JSON.stringify(depois).replace(/"/g, '&quot;');
  if (!l.length) return folha(`<h2>${j ? 'Alterar pessoas presentes' : 'Início do dia'}</h2>
    <label>Quantas pessoas estão hoje na rega com a equipa (incluindo o activista)?
      <input id="j-pessoas" type="number" inputmode="numeric" min="1" max="30" value="${j ? j.pessoas : ''}"></label>
    <button class="btn" onclick="guardarJornada(${dep})">Guardar</button>`);
  const pres = j && Array.isArray(j.presentes) ? j.presentes : [];
  folha(`<h2>${j ? 'Alterar pessoas presentes' : 'Início do dia'}</h2>
    <p>${regaOn() ? 'Quem veio hoje trabalhar na rega? Toque no nome de cada pessoa que está presente.' : 'Quem veio hoje trabalhar? Toque no nome de cada pessoa que está presente.'}</p>
    <div id="j-lista">${l.map((m) => `<label class="sem-trad" style="display:flex;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--linha,#ddd);font-size:17px"><input type="checkbox" value="${esc(m.id)}" style="width:24px;height:24px" ${pres.includes(m.id) ? 'checked' : ''} onchange="contaJornada()"> ${esc(m.nome)}</label>`).join('')}</div>
    <label>Outras pessoas que vieram e não estão na lista<span class="pequeno" style="display:block;font-weight:normal">Não conte aqui as pessoas que marcou acima nem o activista: a app já as conta.</span><input id="j-outros" type="number" inputmode="numeric" min="0" max="30" value="${j ? j.outros || 0 : 0}" oninput="contaJornada()"></label>
    <div class="msg info" id="j-total"></div>
    <p class="pequeno">Se a lista estiver errada (pessoa que saiu ou mudou de equipa), diga ao técnico ou ao supervisor: eles corrigem na app.</p>
    <button class="btn" onclick="guardarJornada(${dep})">Guardar</button>`);
  contaJornada();
}
function contaJornada() {
  const n = 1 + document.querySelectorAll('#j-lista input:checked').length + (parseInt($('#j-outros')?.value, 10) || 0), e = $('#j-total');
  if (!e) return;
  // v230 (Biena pelo 💡, 10/11/2026): marcou as 2 pessoas e escreveu-as também em «Outras pessoas»; o total passava a equipa.
  const k = document.querySelectorAll('#j-lista input:checked').length, o = n - 1 - k, tam = tamanhoEquipa(S.perfil?.activista_id);
  e.innerHTML = `<span>Pessoas hoje (com o activista):</span> <b>${n}</b>
    <div class="pequeno"><span>Activista:</span> 1 · <span>marcadas na lista:</span> ${k} · <span>outras pessoas:</span> ${o}</div>`
    + (o > 0 && tam && n > tam ? `<div id="j-acima" style="margin-top:6px;color:var(--crit,#b42318)"><span>São mais pessoas do que a equipa tem</span> (${tam}). <span>Em «Outras pessoas» escreva só quem veio e não está na lista; se não veio mais ninguém, ponha 0.</span></div>` : '');
}
function guardarJornada(depois) {
  const comLista = !!$('#j-lista');
  const presentes = comLista ? [...document.querySelectorAll('#j-lista input:checked')].map((x) => x.value) : null;
  const outros = comLista ? (parseInt($('#j-outros').value, 10) || 0) : 0;
  if (comLista && (outros < 0 || outros > 30)) { alert('Escreva um número entre 0 e 30.'); return; }
  const n = comLista ? 1 + presentes.length + outros : parseInt($('#j-pessoas').value, 10);
  if (!(n >= 1 && n <= 30)) { alert('Escreva um número entre 1 e 30.'); return; }
  if (comLista && n === 1 && !confirm('Ninguém da lista veio hoje? Só o activista está a trabalhar?')) return;
  let j = jornadaHoje();
  if (j) { j.pessoas = n; if (comLista) { j.presentes = presentes; j.outros = outros; } LS.set('jornada', j); }   // vale para os próximos campos de hoje
  else {
    j = { id: crypto.randomUUID(), activista_id: S.perfil.activista_id, data: hojeISO(), pessoas: n, inicio_em: new Date().toISOString(), teste: !souActivista() };
    const f = LS.get('filaJ', []); f.push({ ...j }); LS.set('filaJ', f);
    if (comLista) { j.presentes = presentes; j.outros = outros; }
    LS.set('jornada', j);
  }
  if (comLista && souActivista()) {                       // quem veio, por nome: vai pela fila (funciona sem rede)
    j.presId ||= crypto.randomUUID(); LS.set('jornada', j);
    const f = LS.get('filaAlt', []).filter((y) => !(y.tipo === 'presencas' && y.activista_id === j.activista_id && y.data === j.data));
    f.push({ id: crypto.randomUUID(), tipo: 'presencas', pres_id: j.presId, activista_id: j.activista_id, data: j.data, presentes, outros }); LS.set('filaAlt', f);
  }
  actSync(); sincronizar(true);
  if (typeof depois === 'string' && depois.startsWith('act:')) actEntrada(depois.slice(4));
  else if (typeof depois === 'string' && depois.startsWith('plt:')) pltEntrada(depois.slice(4));   // v300
  else if (depois) marcarEntrada(depois); else { fecharFolha(); if ($('#e-hoje').classList.contains('on')) desenharHoje(); }
}

// v164 (Julia Jaime 30/10 e Martins 31/10: "não sai a marcação de entrada"): estavam a 440 e 520 m do campo, junto de outro campo.
// Agora a recusa diz de que campo da lista está perto e mostra no mapa onde fica o campo escolhido.
function campoJunto(id, g) {
  if (g.lat == null || g.lon == null) return '';
  // v209 (Rotina Carlos pelo 💡, 07/11/2026): mediu o campo e está dentro da área medida, mas a entrada usa o limite antigo
  // (a ~1 km) enquanto a medição não for aprovada. A recusa passa a dizer isso em vez de "confirme que está no campo certo".
  const ap = (S.areas || []).find((x) => x.id === id);
  if (ap && Array.isArray(ap.poligono_proposto) && ap.poligono_proposto.length >= 3) {
    const dp = distPoligono(g.lat, g.lon, ap.poligono_proposto);
    if (dp != null && dp <= CFG.margemPoligono + Math.min(g.precisao || 0, 50))
      return `<div class="msg info" id="aviso-proposta"><span>Está na área medida pelo activista neste campo, que ainda está à espera de aprovação. A entrada usa o limite antigo do campo.</span>
        <div class="pequeno" style="margin-top:4px">${PODE_COORD.includes(S.perfil?.papel) ? 'Aprove a medição no cartão «Área medida pelo activista — por aprovar» desta ficha; depois a entrada fica aceite.' : 'Peça ao técnico ou ao supervisor para aprovar a sua medição deste campo. Depois de aprovada, pode marcar a entrada.'}</div></div>`;
  }
  let m = null;
  for (const b of S.areas || []) { if (b.id === id) continue; const d = distCampo(b, [g.lat, g.lon]); if (d != null && d <= 100 && (!m || d < m.d)) m = { a: b, d }; }
  const ver = `<button class="chip" onclick="fecharFolha();verNoMapaCampo('${esc(id)}')">🗺 Ver no mapa onde fica este campo</button>`;
  if (!m) return `<div class="msg info"><span>Confirme que está no campo certo. Se tem a certeza de que está no campo deste produtor, a coordenada pode estar errada: diga ao técnico ou ao supervisor.</span><div style="margin-top:6px">${ver}</div></div>`;
  return `<div class="msg info"><span>Está junto do campo de</span> <b class="sem-trad">${esc(m.a.produtor || '')} · ${esc(m.a.id)}</b>. <span>É este o campo onde está?</span>
    <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><button class="chip" onclick="abrirFicha('${esc(m.a.id)}')">Abrir a ficha deste campo</button>${ver}</div>
    <div class="pequeno" style="margin-top:4px">Se tem a certeza de que está no campo deste produtor, a coordenada pode estar errada: diga ao técnico ou ao supervisor.</div></div>`;
}
function verNoMapaCampo(id) {
  const a = campoQualquer(id); if (!a) return;
  if (a._proj && S.projVer === 'rega') { S.projVer = 'proj'; if ($('#f-proj')) $('#f-proj').value = 'proj'; desenharMapa(); }   // v268: campo fora da rega
  fecharFolha(); mudar('mapa');
  setTimeout(() => {
    mapa.invalidateSize();
    const pts = temPoligono(a) ? a.poligono.map(([lo, la]) => [la, lo]) : a.latitude != null ? [[a.latitude, a.longitude]] : [];
    if (S.pos) pts.push([S.pos[0], S.pos[1]]);
    if (pts.length > 1) mapa.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 18 }); else if (pts.length) mapa.setView(pts[0], 17);
  }, 60);
}
async function marcarEntrada(id, motivoIt = null, motivoSug = null) {
  if (!regaOn()) return aviso('A rega está desligada. Para a voltar a ligar: Gestão › Configurações (gestor).', 'erro');   // v277
  if (actCurso()) return abrirFicha(id, '<div class="msg erro">🌱 <span>Tem a cava-roda e o mulching em curso. Marque primeiro o fim.</span></div>');
  if ((LS.get('semMotivo', []) || []).length) return ecraSemMotivo();   // v115: primeiro o motivo das regas fora da lista
  const a = S.areas.find((x) => x.id === id);
  const minha = souActivista() && a.activista_id === S.perfil.activista_id, apoio = apoioMeu(id);
  if (apoio?.so_actividade) return abrirFicha(id, '<div class="msg erro">🤝 <span>Este apoio é só para a cava-roda e o mulching: a rega deste campo é da equipa dona do campo.</span></div>');
  if ((souActivista() || porEquipa(a)) && !podeComecar(actDe(a))) {        // 15:30 (14/11/2026, Valdo); o servidor também recusa
    await carregarHorasExtras();                                         // talvez o técnico já tenha activado: pergunta ao servidor
    if (!podeComecar(actDe(a))) return abrirFicha(id, `<div class="msg erro" id="msg-depois">${MSG_DEPOIS}</div>`);
  }
  if (apoio && situacao(a).cod === 'feita') return abrirFicha(id, `<div class="msg erro">Este campo já foi regado nesta ronda da equipa de ${esc(nomeAct(a.activista_id))}.</div>`);
  if ((souActivista() && minha) || porEquipa(a)) {             // v204: primeiro os campos que nunca receberam água
    const bl = bloqueioAgua(a); if (bl) return ecraBloqueioAgua(id);
  }
  if ((souActivista() && minha) || porEquipa(a)) {             // regra da ronda: não repetir antes de acabar a lista
    const ri = rondaInfo(a.activista_id);
    if (ri.feitas.has(id) && S.motRep?.id !== id) return ecraMotivoRepetir(id, ri);   // v164: pode voltar a regar, com motivo
  }
  const motRep = S.motRep?.id === id ? S.motRep.m : null;
  if (souActivista() && S.perfil.activista_id && !jornadaHoje()) return ecraJornada(id);
  const it = minha ? itinerarioHoje() : null;               // plano da equipa aprovado (23/10/2026, Valdo): sugestão; fora dele, diz porquê
  if (motRep && motivoIt == null) motivoIt = motRep;          // v164: o motivo de voltar a regar já explica; não pergunta de novo
  if (motRep && motivoSug == null) motivoSug = motRep;
  if (it && !it.campos.includes(id) && motivoIt == null && nuncaAgua(a)) motivoIt = 'Campo que nunca recebeu água (prioridade)';   // v204
  if (it && !it.campos.includes(id) && motivoIt == null) return ecraMotivoItinerario(id, it);
  const sh = minha && !it ? sugHoje() : null, sa = sh && sh.area_id !== id ? S.areas.find((x) => x.id === sh.area_id) : null;
  if (sa && situacao(sa).cod !== 'feita' && motivoSug == null) return ecraMotivoSugestao(id, sa, motivoIt);
  folha(FOLHA_GPS('A confirmar que está no campo.'));
  let g; try { g = await validarPosicao(a); } catch (e) { return abrirFicha(id, `<div class="msg erro">${esc(e.message)}</div>`); }
  if (g.valido === false) return abrirFicha(id, `<div class="msg erro">Está a ${g.dist} m do campo (precisão ±${g.precisao} m). Só pode marcar a entrada até ${g.poligono ? CFG.margemPoligono + ' m da borda' : CFG.margemGPS + ' m'} do campo.${dicaGpsFraco(g)}</div>${campoJunto(id, g)}`);
  const ent = { area_id: id, produtor: (S.areas.find((x) => x.id === id) || {}).produtor || null, entrada_em: new Date().toISOString(), entrada_lat: g.lat, entrada_lon: g.lon, gps_precisao_m: g.precisao, distancia_area_m: g.dist, gps_valido: g.valido };
  if (it) { ent.plano_id = it.plano.id; ent.plano_dia = it.dia.n; ent.fora_itinerario = !it.campos.includes(id); ent.motivo_itinerario = ent.fora_itinerario ? motivoIt : null; }
  const sug = LS.get('sugestao');
  if (sug) { ent.area_sugerida_id = sug.area_id; ent.seguiu_sugestao = sug.area_id === id; ent.motivo_sugestao = ent.seguiu_sugestao ? null : motivoSug; LS.del('sugestao'); mostrarSugFixa(); }
  if (motRep) { ent.motivo_repetir = motRep; S.motRep = null; }
  if (S.motTec?.id === id) { ent.motivo_tecnico = S.motTec.m; S.motTec = null; }   // v166: rega do técnico que conta para a equipa
  if (apoio) ent.apoio_id = apoio.id;                           // v149: campo em apoio (activado pelo técnico/supervisor)
  if (souActivista() && !minha && !apoio) {                     // campo de outra equipa ou sem activista
    LS.set('pendenteAlerta', ent);
    return folha(`<h2>Atenção: campo fora da sua lista</h2>
      <div class="msg erro">Este campo é de ${esc(nomeAct(a.activista_id))}. Não conta para a sua ronda.</div>
      <label>Porque vai regar este campo?<textarea id="a-motivo" rows="3" placeholder="Escreva o motivo"></textarea></label>
      <button class="btn aviso" onclick="confirmarAlerta()">Regar mesmo assim</button>
      <button class="btn sec" onclick="LS.del('pendenteAlerta');abrirFicha('${esc(id)}')">Não regar este campo</button>`);
  }
  ent.reg_id = crypto.randomUUID();
  LS.set('emCurso', ent); ecraFotoRega('entrada', `<div class="msg ok">Entrada marcada às ${fmtHora(ent.entrada_em)}${g.dist === 0 ? ' · dentro do campo' : g.dist != null ? ` · a ${g.dist} m do campo` : ''}.</div>`);
}
function confirmarAlerta() {
  const m = $('#a-motivo').value.trim();
  if (m.length < 3) { alert('Escreva o motivo.'); return; }
  const ent = LS.get('pendenteAlerta'); ent.alerta = 'fora_da_lista'; ent.motivo_alerta = m;
  ent.reg_id ||= crypto.randomUUID();
  LS.del('pendenteAlerta'); LS.set('emCurso', ent);
  ecraFotoRega('entrada', `<div class="msg ok">Entrada marcada às ${fmtHora(ent.entrada_em)} (campo fora da lista).</div>`);
}
// ---------- Tuk-tuk em cada chegada da água (v241, 15/11/2026, Valdo: "tem de ficar registado, todos os dias, que tuk-tuk serviu que
// equipa"; "O código do tuk-tuk vem escrito no tuk-tuk. Tendo uma lista dropdown facilita") ----------
// Os códigos vêm da tabela tuktuks (do painel operacional do Dalmar) e ficam no telefone (funciona sem rede). Cada «Chegou a água
// agora» é uma viagem do tuk-tuk; não conta como viagem nova: «a água já estava no campo» e o mesmo tuk-tuk com a mesma água do
// campo anterior da equipa (a app pergunta). Sem lista no telefone (servidor antigo), a água marca-se como antes, sem tuk-tuk.
async function carregarTuks() {
  try { const r = await sb.from('tuktuks').select('codigo').eq('activo', true).order('ordem'); if (!r.error && Array.isArray(r.data) && r.data.length) { S.tuks = r.data.map((x) => x.codigo); LS.set('tuks', S.tuks); } } catch {}
}
const tukNome = (t) => (t && (t.codigo || t.outro)) || '';
// v242 (15/11/2026, Valdo: cada equipa trabalha com um só telefone, mas o técnico ou o supervisor às vezes regista pela equipa no
// telefone dele, que não sabe qual foi o último tuk-tuk dessa equipa): com rede, a última chegada de hoje de cada equipa vem do
// servidor (tuks_hoje) e usa-se a mais recente entre a do telefone e a do servidor.
async function carregarTuksHoje() {
  if (!navigator.onLine || !['activista', 'tecnico', 'supervisor', 'gestor'].includes(S.perfil?.papel)) return;
  try { const r = await sb.rpc('tuks_hoje'); if (!r.error && Array.isArray(r.data)) LS.set('tuksHoje', { data: hojeISO(), l: r.data }); } catch {}
}
const tukDeHoje = (act) => {
  const u = LS.get('tukUlt'), loc = u && u.data === hojeISO() && u.act === (act || '') ? u : null;
  const h = LS.get('tuksHoje'), srv = h && h.data === hojeISO() ? (h.l || []).find((x) => x.activista_id === (act || '') && x.codigo) : null;
  if (loc && srv) return (loc.em || '') >= (srv.em ? new Date(srv.em).toISOString() : '') ? loc.codigo : srv.codigo;
  return loc ? loc.codigo : srv ? srv.codigo : null;
};
function opcoesTuk() {
  const rec = (LS.get('tukRec', []) || []).filter((c) => (S.tuks || []).includes(c)), resto = (S.tuks || []).filter((c) => !rec.includes(c));
  const op = (c) => `<option value="${esc(c)}">${esc(c)}</option>`;
  return `<option value="">— Escolha o tuk-tuk —</option>` + (rec.length ? `<optgroup label="Usados por esta equipa">${rec.map(op).join('')}</optgroup><optgroup label="Todos">${resto.map(op).join('')}</optgroup>` : resto.map(op).join(''))
    + `<option value="?">Não sei o código / outro</option>`;
}
function campoTuk(jaEstava, act) {
  return `<label>${jaEstava ? 'Que tuk-tuk deixou a água? (o código está escrito no tuk-tuk)' : 'Que tuk-tuk trouxe a água? (o código está escrito no tuk-tuk)'}<select id="tk-cod" data-ja="${jaEstava ? 1 : 0}" data-act="${esc(act || '')}" onchange="mudouTuk()">${opcoesTuk()}</select></label>
    <label id="tk-out-l" style="display:none">Escreva o que sabe do tuk-tuk (ou «não sei»)<input id="tk-out" type="text" maxlength="60"></label>
    <div id="tk-mesmo" hidden><div class="msg info"><span>É o mesmo tuk-tuk do campo anterior.</span> <b>Trouxe água nova ou é a mesma água do campo anterior?</b></div>
      <div class="chips"><button type="button" class="chip" data-v="nova" onclick="escolheTanque(this)">Trouxe água nova (viagem nova)</button><button type="button" class="chip" data-v="mesmo_tanque" onclick="escolheTanque(this)">É a mesma água do campo anterior</button></div></div>`;
}
function mudouTuk() {
  const el = $('#tk-cod'); if (!el) return; const v = el.value, ja = el.dataset.ja === '1';
  $('#tk-out-l').style.display = v === '?' ? '' : 'none';
  $('#tk-mesmo').hidden = ja || !v || v === '?' || tukDeHoje(el.dataset.act) !== v;
}
function escolheTanque(b) { document.querySelectorAll('#tk-mesmo .chip').forEach((x) => x.classList.toggle('on', x === b)); }
function lerTuk() {                                              // null = falta escolher (já avisou)
  const el = $('#tk-cod'); if (!el) return undefined; const v = el.value, ja = el.dataset.ja === '1';
  if (!v) { alert('Escolha o tuk-tuk. O código está escrito no tuk-tuk.'); el.focus(); return null; }
  let outro = null;
  if (v === '?') { outro = $('#tk-out').value.trim(); if (outro.length < 2) { alert('Escreva o que sabe do tuk-tuk (ou «não sei»).'); $('#tk-out').focus(); return null; } }
  let chegada = ja ? 'ja_estava' : 'nova';
  if (!ja && !$('#tk-mesmo').hidden) { const on = document.querySelector('#tk-mesmo .chip.on'); if (!on) { alert('Diga se o tuk-tuk trouxe água nova ou se é a mesma água do campo anterior.'); return null; } chegada = on.dataset.v; }
  return { codigo: v === '?' ? null : v, outro, chegada };
}
function guardarTukUsado(t, act) {
  if (!t || !t.codigo) return;
  LS.set('tukRec', [t.codigo, ...(LS.get('tukRec', []) || []).filter((c) => c !== t.codigo)].slice(0, 5));
  if (t.chegada !== 'ja_estava') LS.set('tukUlt', { data: hojeISO(), act: act || '', codigo: t.codigo, em: new Date().toISOString() });
}
const TUK_ESPERA_MS = 3000;                                       // espera no máximo 3 s pela última chegada no servidor
async function pedirTuk(jaEstava) {
  const ent = LS.get('emCurso'); if (!ent) return;
  if (!(S.tuks || []).length) return marcarAgua(jaEstava);
  if (!jaEstava && navigator.onLine) await Promise.race([carregarTuksHoje(), new Promise((r) => setTimeout(r, TUK_ESPERA_MS))]);
  const a = S.areas.find((x) => x.id === ent.area_id) || {}, act = S.perfil.activista_id || a.activista_id || '';
  folha(`<h2>${jaEstava ? 'A água já estava no campo' : '💧 Chegou a água'}</h2><p class="pequeno sem-trad">${esc(a.produtor || '')}</p>${campoTuk(jaEstava, act)}
    <button class="btn" onclick="confirmarTuk(${jaEstava ? 'true' : 'false'})">Confirmar</button>
    <button class="btn sec" onclick="abrirFicha('${esc(ent.area_id)}')">Voltar</button>`);
}
function confirmarTuk(jaEstava) { const t = lerTuk(); if (t === null) return; marcarAgua(jaEstava, t); }
// v242 (15/11/2026, Valdo: "Sim"; Shella: nas comunidades dele o tuk-tuk leva 350 L e 140 mudas pedem duas voltas): durante a rega,
// «Chegou mais água» regista outra volta do tuk-tuk ao mesmo campo (hora e código). Cada volta é uma viagem. Não é obrigatório.
const MAX_VOLTAS = 20;
const linhaVoltas = (ent) => (ent.tuk_extra || []).length ? `<div class="msg info" id="tk-voltas">💧 <span>Mais água:</span> ${ent.tuk_extra.map((x) => `${fmtHora(x.em)} 🛺 <b class="sem-trad">${esc(x.codigo || x.outro || '')}</b>`).join(' · ')}
  <div style="margin-top:4px"><button class="chip" onclick="apagarVolta()">↶ <span>Apagar a última (engano)</span></button></div></div>` : '';
function pedirMaisAgua() {
  const ent = LS.get('emCurso'); if (!ent || !ent.agua_em || ent.sem_vivas || !(S.tuks || []).length) return;
  if ((ent.tuk_extra || []).length >= MAX_VOLTAS) return aviso('Já registou muitas voltas neste campo.', 'erro');
  const a = S.areas.find((x) => x.id === ent.area_id) || {}, ult = (ent.tuk_extra || []).slice(-1)[0] || ent.tuk || {};
  folha(`<h2>💧 Chegou mais água</h2><p class="pequeno sem-trad">${esc(a.produtor || '')}</p>
    <p class="pequeno">Outra volta do tuk-tuk a este campo. Conta como mais uma viagem.</p>
    <label>Que tuk-tuk trouxe a água? (o código está escrito no tuk-tuk)<select id="tk-cod" data-ja="1" onchange="$('#tk-out-l').style.display = this.value === '?' ? '' : 'none'">${opcoesTuk()}</select></label>
    <label id="tk-out-l" style="display:none">Escreva o que sabe do tuk-tuk (ou «não sei»)<input id="tk-out" type="text" maxlength="60"></label>
    <button class="btn" onclick="confirmarMaisAgua()">Confirmar</button>
    <button class="btn sec" onclick="abrirFicha('${esc(ent.area_id)}')">Voltar</button>`);
  if (ult.codigo && (S.tuks || []).includes(ult.codigo)) $('#tk-cod').value = ult.codigo;
}
function confirmarMaisAgua() {
  const t = lerTuk(); if (!t) return;
  const ent = LS.get('emCurso'); if (!ent) return;
  ent.tuk_extra = [...(ent.tuk_extra || []), { em: new Date().toISOString(), codigo: t.codigo, outro: t.outro }];
  LS.set('emCurso', ent);
  const a = S.areas.find((x) => x.id === ent.area_id) || {}; guardarTukUsado({ codigo: t.codigo, chegada: 'nova' }, S.perfil.activista_id || a.activista_id || '');
  abrirFicha(ent.area_id, '<div class="msg ok">💧 <span>Mais água registada.</span></div>');
}
function apagarVolta() {
  const ent = LS.get('emCurso'); if (!ent || !(ent.tuk_extra || []).length) return;
  if (!confirm('Apagar a última chegada de mais água registada neste campo?')) return;
  ent.tuk_extra = ent.tuk_extra.slice(0, -1); LS.set('emCurso', ent); abrirFicha(ent.area_id);
}
function marcarAgua(jaEstava, tuk) {
  const ent = LS.get('emCurso'); if (!ent) return;
  if (tuk) { ent.tuk = tuk; const a = S.areas.find((x) => x.id === ent.area_id) || {}; guardarTukUsado(tuk, S.perfil.activista_id || a.activista_id || ''); }
  ent.agua_em = jaEstava ? ent.entrada_em : new Date().toISOString();
  let nota = '';
  if (!jaEstava && ent.fotos?.rega && ent.fotos.rega < ent.agua_em) { delete ent.fotos.rega; if (ent.fotos_meta) delete ent.fotos_meta.rega; nota = `<div class="msg erro">A fotografia da rega foi tirada antes de chegar a água. Tire-a outra vez, agora com água.</div>`; }
  LS.set('emCurso', ent);
  abrirFicha(ent.area_id, nota);
}

// v200 (03/11/2026, Valdo: "Corrigir a app"; sugestões do Selemane de 03/11): campo com todas as mudas mortas ou secas.
// Sem água nem rega: a 2.ª fotografia é a das plantas mortas, a saída grava 0 plantas regadas com «Mudas secas ou mortas»
// e o número de mortas; o campo fecha na ronda e o servidor pede a recontagem ao M&E (gatilho recontagem_mudas_mortas).
function semVivas(v) {
  const ent = LS.get('emCurso'); if (!ent || ent.agua_em) return;
  if (v && !confirm('Confirma que neste campo não há nenhuma planta viva para regar? A saída fica com 0 plantas regadas e a app pede ao M&E uma recontagem deste campo.')) return;
  ent.sem_vivas = !!v;
  if (ent.fotos?.rega) { delete ent.fotos.rega; if (ent.fotos_meta) delete ent.fotos_meta.rega; }
  if (ent.rascSaida) delete ent.rascSaida; delete ent.plantas_escritas;
  LS.set('emCurso', ent); abrirFicha(ent.area_id);
}
const tituloFotoRega = (tipo, ent) => (tipo === 'rega' && ent?.sem_vivas ? 'Fotografia das plantas mortas ou secas' : FOTOS_REGA[tipo]);

// ---------- fotografias da rega (15/10/2026, Valdo): entrada, evidência da rega e saída, todas obrigatórias ----------
// Cada fotografia fica logo no telefone (IndexedDB) com o id do registo; vai para o bucket rega-fotos com o registo.
const FOTOS_REGA = { entrada: 'Fotografia da entrada', rega: 'Fotografia da rega (evidência)', saida: 'Fotografia da saída' };
const FALTA_FOTO = { entrada: 'Tire a fotografia da entrada.', rega: 'Tire a fotografia da rega (evidência).', saida: 'Tire a fotografia da saída.' };
async function guardarFotoRega(tipo, foto, meta) {
  const ent = LS.get('emCurso'); if (!ent || !foto) return false;
  ent.reg_id ||= crypto.randomUUID();
  const k = `${ent.reg_id}-${tipo}`;
  const m = meta || { origem: null, tirada: null, fonte: null };
  try { foto = await carimbarFoto(foto, m); } catch {}                 // sem carimbo se o telefone não conseguir desenhar
  try { await FOTOS.guardar(k, foto); } catch { S.fotosMem = { ...(S.fotosMem || {}), [k]: foto }; }
  ent.fotos = { ...(ent.fotos || {}), [tipo]: new Date().toISOString() };
  ent.fotos_meta = { ...(ent.fotos_meta || {}), [tipo]: m }; LS.set('emCurso', ent); LS.del('rascFotoRega');
  return true;
}
function cartaoFotosRega(ent) {
  const f = ent.fotos || {};
  return `<div class="cartao" style="margin:8px 0"><div class="lin"><span><b>Fotografias</b></span><span class="pequeno">obrigatórias</span></div>` +
    ['entrada', 'rega'].map((t) => `<div class="lin"><span>📷 ${tituloFotoRega(t, ent)}</span><b>${t === 'rega' && !ent.agua_em && !ent.sem_vivas && !f[t]
      ? `<span class="pequeno">Depois da chegada da água</span>`
      : f[t]
      ? `<span style="color:var(--ok,#2e7d32)">✓ ${fmtHora(f[t])}</span> <button class="chip" onclick="ecraFotoRega('${t}')">Tirar outra</button>`
      : `<button class="chip" onclick="ecraFotoRega('${t}')">Tirar</button>`}</b></div>`).join('') +
    `<p class="pequeno" style="margin:4px 0 0">A fotografia da saída tira-se ao marcar a saída.</p></div>`;
}
function ecraFotoRega(tipo, nota = '', r = null) {
  const ent = LS.get('emCurso'); if (!ent) return;
  // v173 (01/11/2026, Valdo): a rega começa quando há água; a fotografia da rega só depois de marcar a chegada da água (tuk-tuk)
  if (tipo === 'rega' && !ent.agua_em && !ent.sem_vivas) { alert('Marque primeiro a chegada da água (tuk-tuk). A rega só começa quando há água no campo.'); return abrirFicha(ent.area_id); }
  const ajuda = tipo === 'rega' && ent.sem_vivas ? 'Fotografia das plantas mortas ou secas, no campo.' : { entrada: 'Fotografia da equipa a chegar ao campo.', rega: 'Fotografia da equipa a regar as plantas.', saida: 'Fotografia do campo regado, ao sair.' }[tipo];
  const tit = tituloFotoRega(tipo, ent);
  folha(`${nota}${r?.camara ? AVISO_CAMARA : ''}<h2>${tit}</h2><p class="pequeno">${ajuda} Obrigatória.</p>
    ${campoFoto('fr-foto', tit)}
    <button class="btn sec" onclick="LS.del('rascFotoRega');abrirFicha('${esc(ent.area_id)}')">${tipo === 'entrada' ? 'Tirar depois' : 'Voltar'}</button>`);
  rascGuardar('rascFotoRega', { perfil: S.perfil?.id, tipo, camara: false });
  ligarFoto('fr-foto', 'rascFotoRega', async (foto, meta) => {
    if (!foto) return;
    await guardarFotoRega(tipo, foto, meta);
    abrirFicha(ent.area_id, `<div class="msg ok">${tit} guardada.</div>`);
  });
}

// ---------- saída ----------
// v123 (28/10/2026, Valdo): "Falta de água" era usado para coisas diferentes (fonte seca, água que acabou, tuk-tuk atrasado,
// "o campo está limpo"). Opções separadas, cada uma com uma frase; o antigo 'falta_agua' fica só nos registos anteriores.
const TIPOS = [
  ['sem_agua_fonte', 'Não havia água na fonte', 'O poço, o furo ou a fonte estava seco ou não deu água para o tuk-tuk.'],
  ['agua_acabou', 'A água acabou antes de regar todas as plantas', 'A água que chegou não deu para todas as plantas do campo.'],
  ['agua_atrasada', 'Esperámos pela água', 'O tuk-tuk chegou tarde e a equipa ficou à espera.'],
  ['mudas_secas', 'Mudas secas ou mortas', 'No campo há menos plantas vivas do que diz a base: secas, mortas ou que já não existem.'],
  ['avaria', 'Avaria', 'Avaria do tuk-tuk, da bomba ou do material de rega.'],
  ['outro', 'Outro', 'Escreva o que aconteceu na caixa de baixo (obrigatório).'],
];
// "Acesso difícil" saiu da lista (v154, 30/10/2026, Valdo: "todos os campos com difícil acesso não estão aqui"); fica nos registos antigos.
// plantas que ainda faltam regar no campo nesta ronda (base menos o que já se regou numa rega a meio) e se a rega conta a sério
function baseSaida(a) {
  const base = plantasN(a), pt = infoTerminar(a);
  return { base, ja: pt ? pt.regadas : 0, resta: Math.max(0, base - (pt ? pt.regadas : 0)) };
}
// v245 (18/11/2026, Valdo, orientação do Luciano Lima): as plantas mórbidas recebem 20 L, as outras 5 L.
// Na meta (140 plantas por pessoa por dia) 1 planta a 20 L conta como 4, a partir de 19/11 (CFG.meta20Inicio).
const plEq = (pl, p20, data) => (pl || 0) + (String(data || '') >= CFG.meta20Inicio ? (CFG.meta20Peso - 1) * Math.min(Math.max(p20 || 0, 0), pl || 0) : 0);
const litrosRega = (pl, p20) => CFG.litrosPlanta * Math.max(0, (pl || 0) - (p20 || 0)) + CFG.litros20 * Math.min(p20 || 0, pl || 0);
function metaHoje(actId, extra = []) {      // plantas da equipa hoje contra a meta (regas no telefone e as que já foram enviadas)
  const h = hojeISO(), vistos = new Set(), regs = [];
  for (const r of [...extra, ...filaRegistos(), ...LS.get('meusRegs', [])]) if (r && !vistos.has(r.id) && r.data === h && !r.teste && r.activista_id === actId) { vistos.add(r.id); regs.push(r); }
  const pl = regs.reduce((t, r) => t + (r.plantas_regadas || 0), 0), p20 = regs.reduce((t, r) => t + Math.min(r.plantas_20l || 0, r.plantas_regadas || 0), 0);
  const eq = regs.reduce((t, r) => t + plEq(r.plantas_regadas, r.plantas_20l, r.data), 0);
  const pes = Math.max(actId === S.perfil?.activista_id ? jornadaHoje()?.pessoas || 0 : 0, ...regs.map((r) => r.pessoas || 0));
  const meta = pes ? CFG.metaPlantas * pes : null;
  // v246: causas que a app já conhece (não se pede o motivo): chegada ao 1.º campo depois da hora combinada; poucas viagens de tuk-tuk
  const ent = regs.map((r) => r.entrada_em).filter(Boolean).sort()[0] || null;
  const hEnt = ent ? new Date(ent).toLocaleTimeString('en-GB', { timeZone: 'Africa/Maputo', hour: '2-digit', minute: '2-digit', hour12: false }) : null;
  const viagens = regs.reduce((t, r) => t + (r.tuk_chegada === 'nova' ? 1 : 0) + (Array.isArray(r.tuk_extra) ? r.tuk_extra.length : 0), 0);
  const jaEstava = regs.some((r) => r.tuk_chegada === 'ja_estava');
  const poucas = !!meta && !jaEstava && (viagens < (CFG.viagensMinimas || 0) || viagens * CFG.litrosViagemMax < meta * CFG.litrosPlanta)   // v246: as duas regras (Valdo, 18/11: «A e B»);
  return { pl, p20, eq, pes, meta, hEnt, tarde: !!hEnt && hEnt > CFG.horaChegada, viagens, poucas, act: actId };
}
// v246 (18/11/2026, Valdo, decisões de 17/11 e 18/11): abaixo da meta, a equipa escolhe o motivo numa lista, menos quando a app
// já sabe a causa (chegada tarde ao 1.º campo ou poucas viagens de tuk-tuk). Conta a partir de CFG.metaMotivo2Inicio.
const MOTIVOS_META = [['tuk_tarde', 'O tuk-tuk chegou tarde'], ['avaria', 'Avaria do tuk-tuk, do camião ou da bomba'], ['sem_agua_fonte', 'Não havia água na fonte'],
  ['agua_acabou', 'A água acabou'], ['chuva', 'Choveu'], ['material', 'Faltou material'], ['doenca', 'Uma pessoa saiu a meio por doença'], ['outro', 'Outro motivo']];
const TEXTO_META = ['material', 'outro'];   // texto obrigatório
const motMetaFeito = (act, data) => (LS.get('metaMotFeitos', {}) || {})[act + '|' + data] || (LS.get('filaAlt', []) || []).find((x) => x.tipo === 'meta_mot2' && x.activista_id === act && x.data === data)?.rotulo || null;
function linhaMotivoMeta(m) {                  // por baixo da meta de hoje
  if (!m || !m.meta || m.eq >= m.meta || hojeISO() < CFG.metaMotivo2Inicio || !m.act) return '';
  if (m.tarde) return `<div class="pequeno">ℹ️ <span>Não é preciso motivo: a equipa chegou ao 1.º campo às</span> ${esc(m.hEnt)} (<span>depois das</span> ${esc(CFG.horaChegada)}).</div>`;
  if (m.poucas) return `<div class="pequeno">ℹ️ <span>Não é preciso motivo: as viagens de tuk-tuk registadas hoje</span> (${num(m.viagens)}) <span>não chegavam para a água da meta.</span></div>`;
  const f = motMetaFeito(m.act, hojeISO());
  if (f) return `<div class="pequeno">✓ <span>Motivo registado:</span> <span>${esc(f)}</span></div>`;
  return `<button class="btn sec" id="b-motivo-meta" onclick="ecraMotivoMetaEq('${esc(m.act)}','${hojeISO()}')">🏁 <span>Terminámos o dia: dizer porque não chegámos à meta</span></button>`;
}
function linhaMeta(m) {
  if (!regaOn()) return '';   // v277: rega desligada
  if (!m || !m.meta) return '';
  const pct = Math.round(100 * m.eq / m.meta), conta = hojeISO() >= CFG.meta20Inicio;
  const det = m.p20 ? `<div class="pequeno">${conta ? `<span>Plantas a 20 L contam como 4 na meta:</span> ${num(m.p20)} <span>a 20 L</span> = ${num(m.p20 * CFG.meta20Peso)}.` : `<span>Plantas a 20 L hoje:</span> ${num(m.p20)}. <span>A partir de 19/11 cada planta a 20 L conta como 4 na meta.</span>`}</div>` : '';
  return m.eq >= m.meta
    ? `<div class="msg ok" id="meta-dia">✓ <b>Meta do dia atingida</b>: <span class="sem-trad">${num(m.eq)} / ${num(m.meta)}</span> <span>plantas</span> (${pct}%). <span>Se ainda tiver água e tempo, pode continuar.</span>${det}</div>`
    : `<div class="msg info" id="meta-dia">🎯 <b>Meta de hoje</b>: <span class="sem-trad">${num(m.eq)} / ${num(m.meta)}</span> <span>plantas</span> (${pct}%). <span>Faltam</span> ${num(m.meta - m.eq)} <span>plantas para a meta.</span>${det}${linhaMotivoMeta(m)}</div>`;
}
// v246: o motivo de um dia abaixo da meta, escolhido numa lista (activista da equipa, técnico ou supervisor); funciona sem rede
function ecraMotivoMetaEq(act, data, obrig = false) {
  const x = (LS.get('metaPend', []) || []).find((y) => y.activista_id === act && y.data === data) || (LS.get('metaExpl', []) || []).find((y) => y.activista_id === act && y.data === data);
  const m = data === hojeISO() ? metaHoje(act) : null;
  const eq = x ? (x.plantas_eq ?? x.plantas) : m?.eq, meta = x ? x.meta : m?.meta;
  folha(`<h2>🏁 <span>Porque não chegámos à meta</span></h2>
    <p>${x?.equipa ? `<b class="sem-trad">${esc(x.equipa)}</b> · ` : ''}${fmtData(data)}</p>
    ${meta ? `<div class="msg info"><span class="sem-trad">${num(eq)} / ${num(meta)}</span> <span>plantas da meta</span> (${num(Math.round(100 * eq / meta))}%)</div>` : ''}
    <label>O que aconteceu?</label>
    <div class="chips" id="mt-op">${MOTIVOS_META.map(([k, t]) => `<button class="chip" data-k="${k}">${t}</button>`).join('')}</div>
    <textarea id="mt-txt" rows="2" placeholder="Escreva o que aconteceu (obrigatório em «Faltou material» e «Outro motivo»)"></textarea>
    <div id="mt-msg"></div>
    <button class="btn" id="mt-ok">Guardar o motivo</button>
    ${obrig ? '' : '<button class="btn sec" onclick="fecharFolha()">Cancelar</button>'}`);
  if (obrig) $('#folha-x').style.display = 'none';
  let tipo = null;
  document.querySelectorAll('#mt-op .chip').forEach((b) => b.onclick = () => { tipo = b.dataset.k; document.querySelectorAll('#mt-op .chip').forEach((c) => c.classList.toggle('on', c === b)); });
  $('#mt-ok').onclick = () => {
    const txt = $('#mt-txt').value.trim();
    if (!tipo) { $('#mt-msg').innerHTML = '<div class="msg erro">Escolha o motivo.</div>'; return; }
    if (TEXTO_META.includes(tipo) && txt.length < 3) { $('#mt-msg').innerHTML = '<div class="msg erro">Escreva o que aconteceu.</div>'; $('#mt-txt').focus(); return; }
    const rot = (MOTIVOS_META.find((y) => y[0] === tipo) || [])[1] + (txt ? ': ' + txt : '');
    const f = LS.get('filaAlt', []).filter((y) => !(['meta_mot', 'meta_mot2'].includes(y.tipo) && y.activista_id === act && y.data === data));
    f.push({ id: crypto.randomUUID(), tipo: 'meta_mot2', mm_id: crypto.randomUUID(), activista_id: act, data, mtipo: tipo, texto: txt || null, rotulo: rot }); LS.set('filaAlt', f);
    const fe = LS.get('metaMotFeitos', {}) || {}; fe[act + '|' + data] = rot; LS.set('metaMotFeitos', fe);
    LS.set('metaPend', (LS.get('metaPend', []) || []).filter((y) => !(y.activista_id === act && y.data === data)));
    $('#folha-x').style.display = ''; fecharFolha(); actSync(); sincronizar(true); aviso(navigator.onLine ? 'Motivo guardado.' : 'Motivo guardado. É enviado quando houver rede.', 'ok');
    if ($('#e-hoje')?.classList.contains('on')) desenharHoje();
    if (obrig) setTimeout(() => avisoMetaPend(true), 300);
  };
}
// v246: dias anteriores da equipa abaixo da meta sem motivo (activista): ecrã obrigatório ao abrir a app
async function carregarMetaPend() {
  if (!souActivista() || !navigator.onLine) return;
  const r = await sb.rpc('meta_pendentes_equipa'); if (r.error || !Array.isArray(r.data)) return;
  const fe = LS.get('metaMotFeitos', {}) || {};
  LS.set('metaPend', r.data.filter((x) => !fe[x.activista_id + '|' + x.data] && !motMetaFeito(x.activista_id, x.data))); avisoMetaPend(true);
}
function avisoMetaPend(abrir) {
  const L = (LS.get('metaPend', []) || []).filter((x) => x.data < hojeISO());
  if (!L.length || !abrir || $('#folha').classList.contains('on')) return;
  ecraMotivoMetaEq(L[0].activista_id, L[0].data, true);
}
function verAguaSaida() {                  // na saída: plantas a 5 L, a 20 L e a água que isso dá
  const el = $('#s-agua-decl'); if (!el) return;
  const p = parseInt($('#s-plantas').value, 10), q = parseInt($('#s-p20')?.value, 10);
  if (!(p >= 0)) { el.innerHTML = ''; return; }
  if (q > p) { el.innerHTML = `<div class="msg erro"><span>As plantas a 20 L não podem ser mais do que as plantas regadas</span> (${num(p)}).</div>`; return; }
  const v = q >= 0 ? q : 0;
  el.innerHTML = `<span>A 5 L:</span> <b>${num(p - v)}</b> · <span>a 20 L:</span> <b>${num(v)}</b> · <span>água:</span> <b>${num(litrosRega(p, v))} L</b>`;
}
const contaRonda = (a) => (souActivista() || porEquipa(a)) && hojeISO() >= POR_TERMINAR_INICIO;
function ecraSaida(msg = '') {
  const ent = LS.get('emCurso'); if (!ent) return fecharFolha();
  const a = S.areas.find((x) => x.id === ent.area_id);
  if (!a) return fichaEmCursoFora(ent.area_id);   // v236: o campo saiu da lista com a rega em curso (Ibraimo, 13/11: «Terminei» não respondia)
  folha(`${msg}<h2>${esc(a.produtor)}</h2><p class="pequeno">Entrada às ${fmtHora(ent.entrada_em)}</p>
   ${ent.sem_vivas ? `<div class="msg info">🥀 <span>Sem plantas vivas para regar: 0 plantas regadas. Escreva quantas plantas encontrou mortas ou secas.</span></div>` : ''}
   <label>Plantas regadas neste campo<input id="s-plantas" type="number" inputmode="numeric" min="0" value="${ent.sem_vivas ? 0 : ent.plantas_escritas ?? ''}"${ent.sem_vivas ? ' readonly' : ''}></label>
   ${ent.sem_vivas ? '' : `<p class="pequeno">Na base: ${plantasTxt(a)}. Escreva o número de plantas que regou.</p>
   <label>Destas, quantas plantas mórbidas receberam 20 L?<input id="s-p20" type="number" inputmode="numeric" min="0" value="${ent.p20_escritas ?? (window.__P20_TESTE ?? '')}"></label>
   <p class="pequeno">Obrigatório: escreva 0 se nenhuma planta recebeu 20 L. As outras plantas recebem 5 L.</p>
   <div class="pequeno" id="s-agua-decl"></div>`}
   ${(() => { const b = baseSaida(a); return b.ja ? `<div class="msg info">⏳ <span>Campo por terminar: já se regaram</span> ${num(b.ja)} <span>plantas nesta ronda. Faltam</span> ${num(b.resta)}. <span>Escreva só as plantas que regou agora.</span></div>` : ''; })()}
   <label>Pessoas que regaram este campo<input id="s-pessoas" type="number" inputmode="numeric" min="1" max="30" value="${(ent.motivo_tecnico && presTec(a.activista_id) ? presTec(a.activista_id).pessoas || '' : jornadaHoje()?.pessoas) ?? ''}"></label>
   ${ent.sem_vivas ? '' : ent.agua_em ? `<p class="pequeno">Água no campo às ${fmtHora(ent.agua_em)}.</p>`
     : `${(S.tuks || []).length ? campoTuk(false, S.perfil.activista_id || a.activista_id || '') : ''}<label>Hora a que chegou a água (tuk-tuk)<input id="s-agua" type="time"></label><p class="pequeno">Obrigatória: entre a entrada (${fmtHora(ent.entrada_em)}) e a fotografia da rega${ent.fotos?.rega ? ` (${fmtHora(ent.fotos.rega)})` : ''}. Se não chegou água, volte e use «🚫 Não houve rega neste campo».</p>`}
   <label>O que dificultou a rega neste campo?</label><p class="pequeno">Pode escolher mais do que um. Se nada dificultou, não escolha nenhum.</p>
   <div id="s-falta"></div>
   <div class="chips" id="s-chips">${TIPOS.map(([k, t, d]) => `<button class="chip op" data-k="${k}"><b>${t}</b><span>${d}</span></button>`).join('')}</div>
   <div id="s-mortas-box" style="display:none"><label>Quantas plantas encontrou secas ou mortas?<input id="s-mortas" type="number" inputmode="numeric" min="0"></label>
     <p class="pequeno">Obrigatório. Se houver plantas secas ou mortas, a app pede ao M&amp;E uma recontagem deste campo.</p></div>
   <textarea id="s-obs" rows="2" placeholder="Explique (obrigatório se escolheu «Outro»)"></textarea>
   ${campoFoto('s-foto', 'Fotografia da saída (obrigatória)')}
   <p class="pequeno" id="s-foto-ok">${ent.fotos?.saida ? `<span style="color:var(--ok,#2e7d32)">✓ Fotografia da saída às ${fmtHora(ent.fotos.saida)}</span>` : ''}</p>
   <button class="btn" onclick="marcarSaida()">Marcar saída e guardar</button>
   <button class="btn sec" onclick="abrirFicha('${esc(a.id)}')">Voltar</button>`);
  // v165 (31/10/2026, Chakila/Valdo): «Mudas secas ou mortas» pede quantas (obrigatório); se > 0, o servidor pede recontagem ao M&E
  const verMortas = () => { $('#s-mortas-box').style.display = document.querySelector('#s-chips .chip.on[data-k="mudas_secas"]') ? '' : 'none'; };
  document.querySelectorAll('#s-chips .chip').forEach((b) => b.onclick = () => { b.classList.toggle('on'); verMortas(); avisoFalta(a); });
  const rs = ent.rascSaida;
  if (ent.sem_vivas) { const b = document.querySelector('#s-chips .chip[data-k="mudas_secas"]'); if (b) b.classList.add('on'); }
  if (rs) { if (rs.pessoas) $('#s-pessoas').value = rs.pessoas; if (rs.obs) $('#s-obs').value = rs.obs; if (rs.agua && $('#s-agua')) $('#s-agua').value = rs.agua;
    if (rs.mortas != null) $('#s-mortas').value = rs.mortas;
    document.querySelectorAll('#s-chips .chip').forEach((b) => b.classList.toggle('on', (rs.tipos || []).includes(b.dataset.k))); }
  verMortas();
  rascGuardar('rascFotoRega', { perfil: S.perfil?.id, tipo: 'saida', camara: false });
  // o número vem vazio (v85, 20/10/2026, Valdo): o activista escreve-o; fica guardado se o Android fechar o Chrome na fotografia
  $('#s-plantas').oninput = (e) => { const x = LS.get('emCurso'); if (x) { x.plantas_escritas = e.target.value; LS.set('emCurso', x); } avisoFalta(a); verAguaSaida(); };
  if ($('#s-p20')) $('#s-p20').oninput = (e) => { const x = LS.get('emCurso'); if (x) { x.p20_escritas = e.target.value; LS.set('emCurso', x); } verAguaSaida(); };
  avisoFalta(a); verAguaSaida();
  ligarFoto('s-foto', 'rascFotoRega', async (foto, meta) => {
    if (!foto || !(await guardarFotoRega('saida', foto, meta))) return;
    $('#s-foto-ok').innerHTML = `<span style="color:var(--ok,#2e7d32)">✓ Fotografia da saída às ${fmtHora(LS.get('emCurso').fotos.saida)}</span>`;
  });
}
const avisoAcimaBase = (p, base) => `<span>Escreveu</span> ${p} <span>plantas, mas este campo só tem</span> ${base} <span>plantas por regar na base. Conte de novo.</span> <span>Se o campo tem mesmo mais plantas, a rega fica com um aviso para o técnico e o supervisor confirmarem.</span>`;
// v123 (28/10/2026, Valdo): regou menos plantas do que a base → tem de dizer porquê
function avisoFalta(a) {
  const el = $('#s-falta'); if (!el) return;
  const p = parseInt($('#s-plantas').value, 10), base = baseSaida(a).resta, tipos = [...document.querySelectorAll('#s-chips .chip.on')].map((b) => b.dataset.k), escolheu = tipos.length > 0;
  // v167 (31/10/2026, Valdo: "O número de plantas regadas não pode passar o número que está na base. Se passar uma planta, já é um problema"):
  // aviso logo que passa a base (antes só acima de +20 %)
  if (base > 0 && p > base) { el.innerHTML = `<div class="msg erro">${avisoAcimaBase(p, base)}</div>`; return; }
  if (!(base > 0 && p >= 0 && p < base)) { el.innerHTML = ''; return; }
  // v154: diz logo se o campo fica fechado ou por terminar
  const fica = !escolheu || !contaRonda(a) ? '' : tipos.every((t) => FECHA_COM.includes(t))
    ? '<div class="pequeno">O campo fica fechado nesta ronda: as plantas que faltam estão secas ou mortas.</div>'
    : '<div class="pequeno"><b>O campo fica por terminar.</b> <span>No próximo dia de trabalho é o primeiro campo a regar.</span></div>';
  el.innerHTML = `<div class="msg ${escolheu ? 'info' : 'erro'}">Regou ${p} de ${base} plantas. Escolha porque não regou ${base - p} plantas (obrigatório).${fica}</div>`;
}
async function marcarSaida() {
  const ent = LS.get('emCurso'); if (!ent) return fecharFolha();
  const a = S.areas.find((x) => x.id === ent.area_id);
  if (!a) return fichaEmCursoFora(ent.area_id);   // v236
  const semFoto = ['entrada', 'rega', 'saida'].find((t) => !ent.fotos?.[t]);
  if (semFoto) { alert(FALTA_FOTO[semFoto]); if (semFoto !== 'saida') ecraFotoRega(semFoto); return; }
  const plantas = ent.sem_vivas ? 0 : parseInt($('#s-plantas').value, 10);
  if (!(plantas >= 0)) { alert('Escreva o número de plantas regadas.'); return; }
  const p20 = ent.sem_vivas || !$('#s-p20') ? 0 : parseInt($('#s-p20').value, 10);   // v245: plantas mórbidas a 20 L
  if (!(p20 >= 0)) { alert('Escreva quantas plantas mórbidas receberam 20 L (0 se nenhuma).'); $('#s-p20').focus(); return; }
  if (p20 > plantas) { alert('As plantas a 20 L não podem ser mais do que as plantas regadas.'); $('#s-p20').focus(); return; }
  const lim = baseSaida(a).resta;                                // v167: qualquer número acima da base pede confirmação
  if (lim > 0 && plantas > lim && !confirm(`Escreveu ${plantas} plantas, mas este campo só tem ${lim} plantas por regar na base. Confirma que contou bem? A rega fica com um aviso para o técnico e o supervisor.`)) return;
  const pessoas = parseInt($('#s-pessoas').value, 10);
  if (!(pessoas >= 1 && pessoas <= 30)) { alert('Escreva o número de pessoas (1 a 30).'); return; }
  const hAgua = $('#s-agua')?.value;
  if ($('#s-agua')) {                                            // v173: a água chega depois da entrada e antes da fotografia da rega
    if (!hAgua) { alert('Escreva a hora a que chegou a água (tuk-tuk). Se não chegou água, use «🚫 Não houve rega neste campo».'); $('#s-agua').focus(); return; }
    const t = new Date(ent.entrada_em); const [hh, mm] = hAgua.split(':'); t.setHours(+hh, +mm, 0, 0);
    const ini = new Date(ent.entrada_em); ini.setSeconds(0, 0);
    const fim = ent.fotos?.rega ? new Date(ent.fotos.rega) : new Date();
    if (t < ini) { alert(`A água não pode ter chegado antes da entrada no campo (${fmtHora(ent.entrada_em)}).`); $('#s-agua').focus(); return; }
    if (t > fim) { alert(ent.fotos?.rega ? `A água não pode ter chegado depois da fotografia da rega (${fmtHora(ent.fotos.rega)}).` : 'A hora da água não pode ser depois de agora.'); $('#s-agua').focus(); return; }
    ent.agua_em = t.toISOString();
  }
  const j = jornadaHoje(); if (j && j.pessoas !== pessoas) { j.pessoas = pessoas; LS.set('jornada', j); }
  const tipos = [...document.querySelectorAll('#s-chips .chip.on')].map((b) => b.dataset.k), obs = $('#s-obs').value.trim();
  const base = baseSaida(a).resta;
  if (base > 0 && plantas < base && !tipos.length) { avisoFalta(a); alert(`Regou ${plantas} de ${base} plantas. Escolha porque não regou ${base - plantas} plantas (obrigatório).`); return; }
  if (tipos.includes('outro') && obs.length < 3) { alert('Escolheu «Outro»: escreva o que aconteceu.'); $('#s-obs').focus(); return; }
  const mortas = tipos.includes('mudas_secas') ? parseInt($('#s-mortas').value, 10) : null;
  if (tipos.includes('mudas_secas') && !(mortas >= 0 && mortas <= 20000)) { alert('Escreva quantas plantas encontrou secas ou mortas.'); $('#s-mortas').focus(); return; }
  if (ent.sem_vivas && !(tipos.includes('mudas_secas') && mortas > 0)) { alert('Sem plantas vivas: escolha «Mudas secas ou mortas» e escreva quantas plantas encontrou mortas ou secas.'); return; }
  if ($('#s-agua') && $('#tk-cod')) { const tk = lerTuk(); if (tk === null) return; ent.tuk = tk; guardarTukUsado(tk, S.perfil.activista_id || a.activista_id || ''); }
  ent.plantas_escritas = String(plantas); ent.p20_escritas = String(p20); ent.rascSaida = { pessoas, tipos, obs, agua: hAgua || '', mortas }; LS.set('emCurso', ent);   // se o GPS falhar, o ecrã volta preenchido
  folha(FOLHA_GPS('A confirmar que ainda está no campo.'));
  // v118 (Razaque: "quando tento gravar volta para a página anterior"): a razão fica escrita no ecrã, não num aviso que desaparece
  let g; try { g = await validarPosicao(a); } catch (e) { return ecraSaida(`<div class="msg erro"><div><b>A saída não foi gravada.</b></div><div>${esc(e.message)}</div></div>`); }
  if (g.valido === false) return ecraSaida(`<div class="msg erro"><div><b>A saída não foi gravada.</b></div><div>Está a ${g.dist} m do campo. Marque a saída ainda no campo (até ${g.poligono ? CFG.margemPoligono + ' m da borda' : CFG.margemGPS + ' m'}).</div><div class="pequeno">Precisão do GPS: ±${g.precisao} m.</div><div class="pequeno">O que escreveu e as fotografias ficam guardados.</div>${dicaGpsFraco(g)}</div>`);
  const actId = S.perfil.activista_id || a.activista_id;
  const antes = actId ? rondaInfo(actId) : null;
  const reg = {
    ronda: antes ? antes.n : null, pessoas, agua_em: ent.agua_em || null,
    id: ent.reg_id || crypto.randomUUID(), fotos: ent.fotos, fotos_origem: ent.fotos_meta || null, area_id: a.id, activista_id: S.perfil.activista_id || a.activista_id, data: hojeISO(),
    entrada_em: ent.entrada_em, saida_em: new Date().toISOString(), entrada_lat: ent.entrada_lat, entrada_lon: ent.entrada_lon,
    saida_lat: g.lat, saida_lon: g.lon, gps_precisao_m: Math.max(ent.gps_precisao_m || 0, g.precisao),
    distancia_area_m: ent.distancia_area_m, gps_valido: ent.gps_valido, plantas_regadas: plantas, plantas_20l: p20,
    alerta: ent.alerta || null, motivo_alerta: ent.motivo_alerta || null, apoio_id: ent.apoio_id || null,
    plano_id: ent.plano_id || null, plano_dia: ent.plano_dia ?? null, ...((() => { if (ent.plano_id && ent.plano_dia != null) { const o = LS.get('itTrab', {}) || {}; (o[ent.plano_id] ||= {})[ent.plano_dia] = hojeISO(); LS.set('itTrab', o); } return {}; })()), fora_itinerario: ent.fora_itinerario ?? null, motivo_itinerario: ent.motivo_itinerario || null,
    area_sugerida_id: ent.area_sugerida_id || null, seguiu_sugestao: ent.seguiu_sugestao ?? null, motivo_sugestao: ent.motivo_sugestao || null,
    motivo_repetir: ent.motivo_repetir || null, motivo_tecnico: ent.motivo_tecnico || null,
    ...(ent.tuk && ent.agua_em ? { tuk_codigo: ent.tuk.codigo || null, tuk_outro: ent.tuk.outro || null, tuk_chegada: ent.tuk.chegada } : {}),
    ...(ent.agua_em && (ent.tuk_extra || []).length ? { tuk_extra: ent.tuk_extra } : {}),
    criado_no_telefone_em: new Date().toISOString(), teste: S.perfil.papel !== 'activista' && !porEquipa(a), observacao: obs || null,
    // v154: false = rega a meio (faltam plantas e o motivo não é só mudas secas/mortas): o campo continua por terminar na ronda
    campo_fechado: hojeISO() < POR_TERMINAR_INICIO ? null : ent.motivo_repetir || ent.sem_vivas ? true : !(base > 0 && plantas < base && !tipos.every((t) => FECHA_COM.includes(t))),
    constr: tipos.map((t) => ({ id: crypto.randomUUID(), tipo: t, descricao: obs || null, plantas: t === 'mudas_secas' ? mortas : null })),
  };
  porNaFila(reg); LS.del('emCurso'); LS.del('rascFotoRega'); actSync(); desenharMapa(); desenharLista();
  sincronizar(true);
  let nota = '';
  if ((souActivista() || porEquipa(a)) && antes && plantas > 0) {
    const depois = rondaInfo(actId);
    if (reg.campo_fechado === false) nota = `<div class="msg info">⏳ <b>Campo por terminar:</b> <span>Faltam</span> ${num(base - plantas)} <span>plantas</span>. <span>No próximo dia de trabalho é o primeiro campo a regar.</span></div>`;
    if (depois.n > antes.n) nota = `<div class="msg ok"><b>Ronda ${antes.n} concluída!</b> Os ${antes.total} campos da lista foram regados de ${fmtData(depois.anterior.ini)} a ${fmtData(depois.anterior.fim)}. A ronda ${depois.n} começa agora.</div>`;
  }
  // v245: quanto falta para a meta do dia; a sugestão do próximo campo continua até a equipa fechar a meta
  if ((souActivista() || porEquipa(a)) && actId) nota += linhaMeta(metaHoje(actId, [reg]));
  sugerirProximo(a, nota, reg.id);
}

// ---------- Apoio entre equipas (v149, 30/10/2026, Valdo) ----------
// "vamos mover as equipas que terminaram a primeira ronda para ajudar as outras equipas… a limitante… é a distância (bicicletas)":
// máximo 5 km; quem activa são o supervisor e o técnico (e o gestor); a app sugere. Servidor (v144): tabela apoios, criar_apoio,
// terminar_apoio, apoios_lista; v149: apoio_sugestoes (equipas com ronda maior → equipas vizinhas), apoio_candidatos (campos por
// regar na ronda da equipa dona, a ≤ 5 km dos campos da equipa que ajuda, nunca regados primeiro). A equipa que ajuda vê esses
// campos na sua lista (🤝); a rega leva apoio_id e conta para a ronda da equipa dona (gatilho marca_fora_lista).
const VER_APOIO = ['tecnico', 'supervisor', 'gestor'];
const apoiosAct = () => (LS.get('apoios', []) || []).filter((p) => !p.terminado_em);
const apoioDoCampo = (id) => apoiosAct().find((p) => (p.area_ids || []).includes(id)) || null;
const apoioMeu = (id) => (souActivista() ? apoiosAct().find((p) => p.ajuda_activista_id === S.perfil.activista_id && (p.area_ids || []).includes(id)) || null : null);
// v249: as sugestões de apoio (mais lentas) não fazem esperar; pedem-se no máximo de 2 em 2 min, salvo depois de uma acção (forcar)
let _apoioSugEm = 0, _apoioSugP = null;
function carregarApoioSug(forcar) {
  if (!navigator.onLine || !VER_APOIO.includes(S.perfil?.papel)) return Promise.resolve();
  if (_apoioSugP) return _apoioSugP;
  if (!forcar && Date.now() - _apoioSugEm < 120000) return Promise.resolve();
  _apoioSugP = sb.rpc('apoio_sugestoes').then((s) => { if (!s.error && Array.isArray(s.data)) { LS.set('apoioSug', s.data); _apoioSugEm = Date.now(); } })
    .catch(() => {}).finally(() => { _apoioSugP = null; });
  return _apoioSugP;
}
async function carregarApoios(forcar) {
  if (!navigator.onLine) return;
  const sg = carregarApoioSug(forcar);
  const a = await sb.rpc('apoios_lista');
  if (!a.error && Array.isArray(a.data)) LS.set('apoios', a.data);
  if (forcar) await sg;
}
function cartaoApoioCampo(a) {
  const p = apoioDoCampo(a.id); if (!p) return '';
  return `<div class="msg info">🤝 <b><span>Apoio:</span> <span class="sem-trad">${esc(p.ajuda_nome)}</span> → <span class="sem-trad">${esc(p.para_nome)}</span></b> · <span>desde</span> ${fmtData(p.inicio)}<div class="pequeno">${p.so_actividade ? 'Apoio só para a cava-roda e o mulching: a rega deste campo continua com a equipa dona do campo.' : 'A rega deste campo conta para a ronda da equipa dona do campo.'}</div></div>`;
}
function cartaoApoioAct() {                                  // activista: a quem ajuda e quem o ajuda
  if (!souActivista()) return '';
  const eu = S.perfil.activista_id, l = apoiosAct().filter((p) => p.ajuda_activista_id === eu || p.para_activista_id === eu); if (!l.length) return '';
  return `<div class="cartao"><h2>🤝 Apoio entre equipas</h2>` + l.map((p) => p.ajuda_activista_id === eu
    ? (p.so_actividade ? `<p id="ap-so"><span>Está a ajudar a equipa de</span> <b class="sem-trad">${esc(p.para_nome)}</b> <span>na cava-roda e no mulching:</span> ${num((p.area_ids || []).length)} <span>campos</span> (${num(p.campos_actividade || 0)} <span>com trabalho registado</span>). <span>Os campos aparecem na sua lista com 🤝. Abra o campo e toque em «Cava-roda e mulching (sem rega)».</span></p>`
      : `<p><span>Está a ajudar a equipa de</span> <b class="sem-trad">${esc(p.para_nome)}</b>: ${num((p.area_ids || []).length)} <span>campos</span> (${num(p.feitas || 0)} <span>regados</span>). <span>Os campos aparecem na sua lista com 🤝.</span></p>`)
    : (p.so_actividade ? `<p><span>A equipa de</span> <b class="sem-trad">${esc(p.ajuda_nome)}</b> <span>está a ajudar a sua equipa na cava-roda e no mulching:</span> ${num((p.area_ids || []).length)} <span>campos</span> (${num(p.campos_actividade || 0)} <span>com trabalho registado</span>). <span>A rega desses campos continua consigo.</span></p>`
      : `<p><span>A equipa de</span> <b class="sem-trad">${esc(p.ajuda_nome)}</b> <span>está a ajudar a sua equipa:</span> ${num((p.area_ids || []).length)} <span>campos</span> (${num(p.feitas || 0)} <span>regados</span>). <span>Esses campos contam para a sua ronda.</span></p>`)).join('') + '</div>';
}
// v256 (22/11/2026, Valdo: "a app deve sugerir essa ajuda para o supervisor aprovar"): a sugestão compara quantos dias dura a ronda
// de cada equipa (apoio_sugestoes); o supervisor vê-a também no «O meu dia» e activa-a com «Ver os campos e activar»
const distTxt = (m) => (m < 1000 ? num(m) + ' m' : (m / 1000).toLocaleString(LOC, { maximumFractionDigits: 1 }) + ' km');
const itemSugApoio = (x) => `<div class="item sug-apoio" style="display:block">
      <div class="nome"><span class="sem-trad">${esc(x.ajuda_nome)}</span> <span>pode ajudar</span> <span class="sem-trad">${esc(x.para_nome)}</span></div>
      <div class="sub">${x.ajuda_dias != null ? `<span>A ronda de</span> <span class="sem-trad">${esc(x.ajuda_nome)}</span> <span>dura</span> ${num(x.ajuda_dias)} <span>dias</span>; <span>a de</span> <span class="sem-trad">${esc(x.para_nome)}</span> ${num(x.para_dias)} <span>dias</span>`
        : `<span class="sem-trad">${esc(x.ajuda_nome)}</span> <span>já está na ronda</span> ${num(x.ajuda_ronda)} · <span class="sem-trad">${esc(x.para_nome)}</span> <span>na ronda</span> ${num(x.para_ronda)} (${num(x.para_regadas)}/${num(x.para_lista)})`} · ${num(x.campos)} <span>campos a menos de 5 km</span>${x.nunca ? ` (${num(x.nunca)} <span>nunca regados</span>)` : ''} · <span>o mais perto a</span> ${distTxt(x.dist_min)}</div>
      <button class="chip" onclick="ecraApoio('${esc(x.ajuda_id)}','${esc(x.para_id)}')">Ver os campos e activar</button></div>`;
function cartaoApoio() {                                     // técnico, supervisor, gestor
  const l = apoiosAct(), sg = LS.get('apoioSug', []) || [];
  let h = `<div class="cartao"><h2>🤝 Apoio entre equipas</h2>${regaOn() ? '<p class="pequeno">Uma equipa que já fechou a ronda pode ajudar outra equipa a menos de 5 km. Quem activa é o técnico ou o supervisor; a app sugere.</p>' : ''}<p class="pequeno">Uma equipa sem campos pode ajudar outra equipa da mesma comunidade, só na cava-roda e no mulching: use «Activar outro apoio».</p>`;
  if (l.length) h += '<h3 style="font-size:14px;margin:8px 0 4px">Em curso</h3>' + l.map((p) => `<div class="item" style="display:block"><div class="nome"><span class="sem-trad">${esc(p.ajuda_nome)}</span> → <span class="sem-trad">${esc(p.para_nome)}</span></div>
      <div class="sub">${p.so_actividade ? `🌱 <span>Só cava-roda e mulching:</span> ${num(p.campos_actividade || 0)} / ${num((p.area_ids || []).length)} <span>campos com trabalho registado</span>` : (regaOn() ? `${num(p.feitas || 0)} / ${num((p.area_ids || []).length)} <span>campos regados</span>` : `${num((p.area_ids || []).length)} <span>campos</span>`)} · <span>desde</span> ${fmtData(p.inicio)}${p.criado_por_nome ? ` · <span>activado por</span> <span class="sem-trad">${esc(p.criado_por_nome)}</span>` : ''}</div>
      <button class="chip" onclick="terminarApoio('${esc(p.id)}')">Terminar o apoio</button></div>`).join('');
  if (sg.length && regaOn()) h += '<h3 style="font-size:14px;margin:10px 0 4px">💡 Sugestões da app</h3>' + sg.slice(0, 6).map(itemSugApoio).join('');   // v279: sugestões pela ronda da rega
  else if (!l.length && regaOn()) h += '<p class="pequeno">Sem sugestões: nenhuma equipa da sua lista fechou a ronda com outra equipa por perto.</p>';
  return h + `<button class="btn sec" onclick="ecraApoioEscolher()">➕ Activar outro apoio</button></div>`;
}
function ecraApoioEscolher() {
  if (!navigator.onLine) return aviso('Precisa de rede para activar um apoio.', 'erro');
  const todos = (S.activistas || []).filter((x) => x.activo !== false), meus = S.perfil.papel === 'gestor' || S.perfil.ve_tudo ? todos : todos.filter((x) => (S.visiveis || []).includes(x.id));
  const op = (l) => '<option value="">— Escolha —</option>' + l.map((x) => `<option value="${esc(x.id)}">${esc(x.nome)}</option>`).join('');
  folha(`<h2>🤝 Activar um apoio</h2><p class="pequeno">Uma das equipas tem de ser sua.</p>
    <label>Equipa que ajuda<select id="ap-aj">${op(todos)}</select></label>
    <label>Equipa que recebe ajuda<select id="ap-pa">${op(todos)}</select></label>
    <div id="ap-msg"></div><button class="btn" id="ap-ver">Ver os campos</button><button class="btn sec" onclick="fecharFolha()">Cancelar</button>`);
  $('#ap-ver').onclick = () => { const aj = $('#ap-aj').value, pa = $('#ap-pa').value;
    if (!aj || !pa || aj === pa) return ($('#ap-msg').innerHTML = '<div class="msg erro">Escolha duas equipas diferentes.</div>');
    if (!meus.some((x) => x.id === aj || x.id === pa)) return ($('#ap-msg').innerHTML = '<div class="msg erro">Uma das equipas tem de ser sua.</div>');
    ecraApoio(aj, pa); };
}
async function ecraApoio(aj, pa) {
  if (!navigator.onLine) return aviso('Precisa de rede para activar um apoio.', 'erro');
  folha('<p class="pequeno">A procurar os campos…</p>');
  const r = await sb.rpc('apoio_candidatos2', { p_ajuda: aj, p_para: pa });
  if (r.error) return folha(`<div class="msg erro">${esc(r.error.message)}</div><button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
  // v242 (15/11/2026, Valdo: opção A para Olumbe): a equipa que ajuda não tem campos → apoio só de cava-roda e mulching,
  // em qualquer campo de uma equipa da mesma comunidade (regado ou não, com ou sem coordenada)
  const L = r.data?.campos || [], so = !!r.data?.so_actividade, nAj = nomeAct(aj), nPa = nomeAct(pa);
  const cab = `<h2>🤝 <span class="sem-trad">${esc(nAj)}</span> → <span class="sem-trad">${esc(nPa)}</span></h2>`;
  if (so && r.data.mesma_comunidade === false) return folha(`${cab}<div class="msg erro" id="ap-outra-com">A equipa de ${esc(nAj)} não tem campos: só pode ajudar uma equipa da mesma comunidade.</div><button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
  if (!L.length) return folha(`${cab}<div class="msg info">${so ? `Não há campos de ${esc(nPa)} livres para este apoio.` : `Não há campos de ${esc(nPa)} por regar nesta ronda a menos de 5 km dos campos de ${esc(nAj)} (só contam campos com coordenada).`}</div><button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
  const dist = (c) => c.dist_m == null ? '' : ' · ' + (c.dist_m < 1000 ? num(c.dist_m) + ' m' : (c.dist_m / 1000).toFixed(1) + ' km');
  folha(`${cab}
    ${so ? `<div class="msg info" id="ap-so-msg">🌱 <span>A equipa de ${esc(nAj)} não tem campos: este apoio é só para a cava-roda e o mulching. A rega continua com a equipa de ${esc(nPa)}.</span></div>
      <p class="pequeno">Todos os campos de ${esc(nPa)}. Escolha os campos onde a equipa de ${esc(nAj)} vai fazer cava-roda e mulching.</p>`
      : `<p class="pequeno">Campos de ${esc(nPa)} por regar nesta ronda, a menos de 5 km dos campos de ${esc(nAj)}. Primeiro os nunca regados, depois os mais perto. Escolha os que a equipa de ${esc(nAj)} vai regar.</p>`}
    <div class="chips" style="margin:6px 0"><button class="chip" id="ap-todos">Todos os campos</button>${so ? '' : '<button class="chip" id="ap-nunca">Só os nunca regados</button>'}<button class="chip" id="ap-nenhum">Nenhum campo</button></div>
    <div id="ap-lista">${L.map((c) => `<label class="item" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" value="${esc(c.area_id)}" data-nunca="${c.nunca ? 1 : 0}" ${so ? '' : 'checked'} style="width:auto;margin-top:4px">
      <span><span class="nome sem-trad">${esc(c.produtor || '')}</span><br><span class="sub"><span class="sem-trad">${esc(c.area_id)} · ${esc(c.comunidade || '')}</span> · ${num(c.plantas)} <span>plantas</span>${dist(c)}${c.sem_coordenada ? ' · <span>sem coordenada</span>' : ''}${c.nunca ? ' · <b style="color:#c62828">nunca regado</b>' : ''}</span></span></label>`).join('')}</div>
    <p class="pequeno" id="ap-conta"></p>
    <label>Nota (opcional)<textarea id="ap-nota" rows="2" placeholder="Ex.: até a equipa ter material"></textarea></label>
    <div id="ap-msg"></div><button class="btn" id="ap-ok">Activar o apoio</button><button class="btn sec" onclick="fecharFolha()">Cancelar</button>`);
  const caixas = () => [...document.querySelectorAll('#ap-lista input')];
  const conta = () => { const m = caixas().filter((x) => x.checked); $('#ap-conta').textContent = `${m.length} de ${L.length} campos escolhidos · ${num(m.reduce((t, x) => t + (L.find((c) => c.area_id === x.value)?.plantas || 0), 0))} plantas`; };
  caixas().forEach((x) => x.onchange = conta); conta();
  $('#ap-todos').onclick = () => { caixas().forEach((x) => x.checked = true); conta(); };
  if ($('#ap-nunca')) $('#ap-nunca').onclick = () => { caixas().forEach((x) => x.checked = x.dataset.nunca === '1'); conta(); };
  $('#ap-nenhum').onclick = () => { caixas().forEach((x) => x.checked = false); conta(); };
  $('#ap-ok').onclick = async () => {
    const ids = caixas().filter((x) => x.checked).map((x) => x.value);
    if (!ids.length) return ($('#ap-msg').innerHTML = '<div class="msg erro">Escolha pelo menos um campo.</div>');
    if (!navigator.onLine) return ($('#ap-msg').innerHTML = '<div class="msg erro">Precisa de rede.</div>');
    $('#ap-ok').disabled = true;
    const q = await sb.rpc('criar_apoio', { p_ajuda: aj, p_para: pa, p_areas: ids, p_nota: $('#ap-nota').value.trim() || null });
    if (q.error) { $('#ap-ok').disabled = false; return ($('#ap-msg').innerHTML = `<div class="msg erro">${esc(q.error.message)}</div>`); }
    fecharFolha(); aviso(so ? `Apoio activado: ${nAj} vai fazer cava-roda e mulching em ${ids.length} campos de ${nPa}. Avise as duas equipas.` : `Apoio activado: ${nAj} vai regar ${ids.length} campos de ${nPa}. Avise as duas equipas.`, 'ok');
    await carregarApoios(true); desenharLista(); desenharMapa(); if ($('#e-hoje').classList.contains('on')) desenharHoje();
  };
}
async function terminarApoio(id) {
  const p = apoiosAct().find((x) => x.id === id); if (!p) return;
  if (!confirm(`Terminar o apoio de ${p.ajuda_nome} a ${p.para_nome}? Os campos que faltam voltam só para a equipa de ${p.para_nome}.`)) return;
  if (!navigator.onLine) return aviso('Precisa de rede.', 'erro');
  const r = await sb.rpc('terminar_apoio', { p_id: id }); if (r.error) return aviso(r.error.message, 'erro');
  aviso('Apoio terminado.', 'ok'); await carregarApoios(true); desenharLista(); desenharMapa(); if ($('#e-hoje').classList.contains('on')) desenharHoje();
}

// ---------- próximo campo (sugestão opcional) ----------
// v100 (23/10/2026, Valdo): a sugestão fica também fixa no Mapa e no Hoje até à próxima entrada (LS 'sugestao') e a app
// regista no servidor quando mostra ou não mostra a sugestão, com o motivo (fila 'filaSugProx' → RPC registar_sugestoes_proximo).
function registarSugProx(o) {
  const f = LS.get('filaSugProx', []); f.push({ id: crypto.randomUUID(), versao: versaoApp(), teste: S.perfil.papel !== 'activista', em: new Date().toISOString(), ...o });
  LS.set('filaSugProx', f.slice(-100));
}
function sugerirProximo(feito, nota = '', regId = null) {
  const semSug = () => folha(`<div class="msg ok">Rega guardada.</div>${nota}<p>Não há sugestão de próximo campo.</p><button class="btn" onclick="fecharFolha()">Fechar</button>`);
  const log = { registo_id: regId, area_feita_id: feito.id };
  let lista, de, cand;
  try {
    de = S.pos || (feito.latitude != null ? [feito.latitude, feito.longitude] : null);
    lista = (S.perfil.papel === 'activista' ? minhas() : S.areas.filter((a) => a.comunidade === feito.comunidade)).filter((a) => a.id !== feito.id);
    const sits = new Map(lista.map((a) => [a.id, situacao(a).cod]));
    const por = lista.filter((a) => ['por', 'terminar'].includes(sits.get(a.id)));
    cand = por.filter((a) => a.latitude != null);
    // v154: os campos por terminar vêm primeiro (antes do itinerário), o mais perto entre eles
    var term = cand.filter((a) => sits.get(a.id) === 'terminar');
    var nun = souActivista() || porEquipa(feito) ? cand.filter((a) => nuncaAgua(a)) : [];   // v204: primeiro os que nunca receberam água
    Object.assign(log, { n_lista: lista.length, n_por: por.length, n_sem_coord: por.length - cand.length, n_candidatos: cand.length, origem_pos: S.pos ? 'gps' : de ? 'campo' : null });
  } catch (e) {
    registarSugProx({ ...log, mostrada: false, motivo: 'erro: ' + (e?.message || e) }); return semSug();
  }
  if (!de || !cand.length) {
    registarSugProx({ ...log, mostrada: false, motivo: !de ? 'sem_posicao' : !lista.length ? 'lista_vazia' : !log.n_por ? 'todos_regados' : 'sem_coordenada' });
    return semSug();
  }
  cand.sort((x, y) => metros(de, [x.latitude, x.longitude]) - metros(de, [y.latitude, y.longitude]));
  // com plano aprovado, o próximo campo é o seguinte do itinerário de hoje (23/10/2026, Valdo)
  const it = souActivista() ? itinerarioHoje() : null;
  const pIt = it ? it.campos.map((i) => S.areas.find((x) => x.id === i)).find((x) => x && x.id !== feito.id && !it.feitas.has(x.id) && x.latitude != null) : null;
  term.sort((x, y) => metros(de, [x.latitude, x.longitude]) - metros(de, [y.latitude, y.longitude]));
  nun.sort((x, y) => metros(de, [x.latitude, x.longitude]) - metros(de, [y.latitude, y.longitude]));
  // v204: depois dos nunca regados e dos por terminar, o que está há mais tempo sem água (o mais perto, se a data for igual)
  const velho = [...cand].sort((x, y) => String(ultimaAgua(x) || '').localeCompare(String(ultimaAgua(y) || '')) || metros(de, [x.latitude, x.longitude]) - metros(de, [y.latitude, y.longitude]))[0];
  const p = nun[0] || term[0] || pIt || velho, d = metros(de, [p.latitude, p.longitude]), s = situacao(p);
  if (nun[0]) log.motivo = 'nunca_regado'; else if (term[0]) log.motivo = 'por_terminar'; else if (pIt) log.motivo = 'itinerario'; else log.motivo = 'mais_tempo_sem_agua';
  LS.set('sugestao', { area_id: p.id, em: new Date().toISOString() });
  registarSugProx({ ...log, mostrada: true, area_sugerida_id: p.id, distancia_m: Math.round(d) });
  mostrarSugFixa();
  folha(`<div class="msg ok">Rega guardada${navigator.onLine ? '' : ' no telefone (será enviada quando houver rede)'}.</div>${nota}
    <h2>Próximo campo sugerido</h2>
    <div class="cartao"><div class="lin"><span>Produtor</span><b>${esc(p.produtor)}</b></div>
     <div class="lin"><span>PR</span><b>${esc(p.pr)}</b></div><div class="lin"><span>Plantas</span><b>${plantasTxt(p)}</b></div>
     <div class="lin"><span>Última rega</span><b>${nuncaAgua(p) ? '💧 <span>Nunca recebeu água</span>' : fmtData(ultimaAgua(p))}</b></div><div class="lin"><span>Ronda</span><span class="tag t-${s.cod}">${s.txt}</span></div>
     <div class="lin"><span>Distância</span><b>${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'} · ${rumo(de, [p.latitude, p.longitude])}</b></div></div>
    <p class="pequeno">É só uma sugestão. Pode escolher outro campo. Fica no Mapa e no Hoje até marcar a próxima entrada.</p>
    <button class="btn" onclick="fecharFolha();verSugMapa()">Ver no mapa</button>
    <button class="btn sec" onclick="fecharFolha()">Escolher outro campo</button>`);
}
function sugActual() {                                 // a sugestão guardada, só do dia de hoje e com o campo no telefone
  if (!regaOn()) return null;   // v277: rega desligada
  if (LS.get('emCurso')) return null;
  const g = LS.get('sugestao');
  if (g && g.em) {
    const d = new Date(g.em);
    if (!isNaN(d) && `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` === hojeISO()) {
      const a = S.areas.find((x) => x.id === g.area_id); if (a && a.latitude != null) return a;
    }
  }
  // v204: sem sugestão de hoje, primeiro o campo nunca regado mais perto; v154: depois o por terminar mais perto
  const n0 = souActivista() ? nuncaDaEquipa(S.perfil.activista_id).filter((a) => a.latitude != null) : [];
  if (n0.length) { if (S.pos) n0.sort((x, y) => metros(S.pos, [x.latitude, x.longitude]) - metros(S.pos, [y.latitude, y.longitude])); return n0[0]; }
  const l = porTerminarMeus().map((x) => x.a).filter((a) => a.latitude != null);
  if (S.pos) l.sort((x, y) => metros(S.pos, [x.latitude, x.longitude]) - metros(S.pos, [y.latitude, y.longitude]));
  return l[0] || null;
}
function textoSugFixa(a) {
  const dist = S.pos ? metros(S.pos, [a.latitude, a.longitude]) : null, pt = infoTerminar(a);
  return `➡️ <span>Próximo campo sugerido</span>: <b class="sem-trad">${esc(a.produtor)}</b> · <span class="sem-trad">${esc(a.pr)}</span>${dist != null ? ` · <span class="sem-trad">${dist < 1000 ? Math.round(dist) + ' m' : (dist / 1000).toFixed(1) + ' km'}</span> · <span>${rumo(S.pos, [a.latitude, a.longitude])}</span>` : ''}${pt ? ` · ⏳ <span>${`Por terminar (faltam ${pt.falta} plantas)`}</span>` : ''}${nuncaAgua(a) ? ' · 💧 <span>Nunca recebeu água</span>' : ''}`;
}
// v154: campos da minha equipa com a rega a meio nesta ronda (activista)
function porTerminarMeus() {
  if (!souActivista() || !S.perfil?.activista_id) return [];
  const ri = rondaInfo(S.perfil.activista_id);
  return minhas().filter((a) => ri.terminar.has(a.id)).map((a) => ({ a, ...infoTerminar(a, ri) })).sort((x, y) => String(x.data).localeCompare(String(y.data)));
}
function cartaoPorTerminar() {
  if (!regaOn()) return '';   // v277: rega desligada
  const l = porTerminarMeus(); if (!l.length) return '';
  return `<div class="cartao" id="hoje-terminar" style="border-left:5px solid ${COR.terminar}"><h2>⏳ <span>Campos por terminar</span> (${l.length})</h2>
    <p class="pequeno">A rega ficou a meio por falta de água ou avaria. Estes campos são os primeiros a regar.</p>` +
    l.map((x) => `<div class="item" style="display:block"><div class="nome sem-trad">${esc(x.a.produtor)} · ${esc(x.a.pr)}</div>
      <div class="sub"><span>Faltam</span> ${num(x.falta)} <span>de</span> ${num(plantasN(x.a))} <span>plantas</span>${x.data ? ` · <span>rega a meio a</span> ${fmtData(x.data)}` : ''}</div>
      <div class="chips">${x.a.latitude != null ? `<button class="chip" onclick="mudar('mapa');setTimeout(()=>{mapa.invalidateSize();mapa.setView([${x.a.latitude},${x.a.longitude}],16)},50)">Ver no mapa</button>` : ''}<button class="chip" onclick="abrirFicha('${esc(x.a.id)}')">Abrir a ficha</button></div></div>`).join('') + '</div>';
}
// ---------- v204: primeiro os campos que nunca receberam água (05/11/2026, Valdo) ----------
const textoDist = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');
function itemNunca(x) {
  const d = S.pos && x.latitude != null ? metros(S.pos, [x.latitude, x.longitude]) : null, sitio = x.latitude != null || temPoligono(x);
  return `<div class="item" style="display:block"><div class="nome sem-trad">${esc(x.produtor)} · ${esc(x.pr)}</div>
    <div class="sub">${plantasTxt(x)}${d != null ? ' · ' + textoDist(d) : ''}${sitio ? '' : ' · <span>sem coordenada</span>'}</div>
    <div class="chips"><button class="chip" onclick="abrirFicha('${esc(x.id)}')">Abrir a ficha</button>${sitio ? `<button class="chip" onclick="navegarCampo('${esc(x.id)}')">🧭 <span>Navegar</span></button>` : ''}</div></div>`;
}
const pertoPrimeiro = (l) => [...l].sort((x, y) => (S.pos && x.latitude != null ? metros(S.pos, [x.latitude, x.longitude]) : 1e12) - (S.pos && y.latitude != null ? metros(S.pos, [y.latitude, y.longitude]) : 1e12));
// a entrada num campo que já recebeu água, com campos nunca regados na equipa e sem autorização para hoje
function ecraBloqueioAgua(id) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  const l = pertoPrimeiro(nuncaDaEquipa(a.activista_id)), u = ultimaAgua(a), z = autorizacoesDe(a.id)[0];
  folha(`<h2>Primeiro os campos que nunca receberam água</h2>
    <div class="msg erro"><span>Este campo já recebeu água</span>${u ? ` (<span>última rega</span>: ${fmtData(u)})` : ''}. <span>A equipa ainda tem</span> <b>${l.length}</b> <span>campos que nunca receberam água. Regue esses campos primeiro.</span></div>
    ${z ? `<div class="msg info">✅ <span>Rega deste campo autorizada para</span> ${fmtData(z.para_data)}.</div>` : '<p class="pequeno">Para regar este campo antes de acabar os campos que nunca receberam água, peça ao supervisor: ele pode autorizar já para hoje. Depois abra a app com rede para receber a autorização.</p>'}
    <h3><span>Campos que nunca receberam água</span> (${l.length})</h3>
    ${l.slice(0, 15).map(itemNunca).join('')}
    ${l.length > 15 ? `<p class="pequeno"><span>Mais campos:</span> ${l.length - 15}. <span>Veja todos em Campos › «💧 Nunca recebeu água».</span></p>` : ''}
    <button class="btn sec" onclick="abrirFicha('${esc(a.id)}')">Voltar à ficha</button>`);
}
// ficha do campo: autorizações do supervisor e o botão para autorizar
function cartaoAutorizacao(a, alheio = false) {
  if (!regaOn()) return '';   // v277: rega desligada
  const z = autorizacoesDe(a.id), pode = podeAutorizar(a) && !alheio, dia = diaRegaSeguinte();
  let h = z.map((x) => `<div class="msg ok">✅ <span>Rega autorizada para</span> ${fmtData(x.para_data)} <span>por</span> <b class="sem-trad">${esc(x.quem || '?')}</b>${x.motivo ? `: <span class="sem-trad">${esc(x.motivo)}</span>` : ''}${pode && x.posso !== false ? ` <button class="chip" onclick="cancelarAutorizacao('${esc(x.id)}','${esc(a.id)}')">Cancelar</button>` : ''}</div>`).join('');
  if (pode && !z.some((x) => x.para_data === dia || x.para_data === hojeISO()) && !nuncaAgua(a) && nuncaDaEquipa(a.activista_id).length)
    h += `<div class="msg info"><span>A equipa ainda tem</span> <b>${nuncaDaEquipa(a.activista_id).length}</b> <span>campos que nunca receberam água: este campo só se rega com a sua autorização.</span></div>
      <button class="btn sec" onclick="ecraAutorizar('${esc(a.id)}')">✅ <span>Autorizar a rega deste campo</span></button>`;
  return h;
}
// v208 (06/11/2026, Valdo, sugestão do Nuro): a autorização pode valer já hoje (a equipa está no campo); o supervisor vê
// quando o campo recebeu água pela última vez e confirma que o campo precisa de ser regado (obrigatório).
function textoUltimaAgua(a) {
  const app = ultimaRega(a), wa = a.wa_ultima && !a.wa_por_pr ? a.wa_ultima : null, antes = !a.regas_origem_por_pr && a.ultima_rega_origem ? a.ultima_rega_origem : null;
  const l = [app ? `${fmtData(app)} (app)` : '', wa ? `${fmtData(wa)} (WhatsApp)` : '', !app && !wa && antes ? `${fmtData(antes)} (antes da app)` : ''].filter(Boolean);
  return l.length ? l.join(' · ') : 'sem registo';
}
function ecraAutorizar(id) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  const amanha = diaRegaSeguinte(), hoje = hojeISO(), n = nuncaDaEquipa(a.activista_id).length, u = ultimaAgua(a) || (!a.regas_origem_por_pr && a.ultima_rega_origem) || null;
  const dias = u ? Math.round((new Date(hoje) - new Date(u)) / 864e5) : null;
  let quando = 'hoje';
  folha(`<h2>Autorizar a rega deste campo</h2>
    <p><b class="sem-trad">${esc(a.produtor)} · ${esc(a.pr)}</b> · <span>equipa de</span> <span class="sem-trad">${esc(nomeAct(a.activista_id))}</span></p>
    <div class="cartao"><div class="lin"><span>Última vez que recebeu água</span><b class="sem-trad">${textoUltimaAgua(a)}</b></div>${dias != null ? `<div class="lin"><span>Dias sem água</span><b>${num(dias)}</b></div>` : ''}<div class="lin"><span>Plantas</span><b>${plantasTxt(a)}</b></div></div>
    <div class="msg info"><span>Este campo já recebeu água e a equipa ainda tem</span> <b>${n}</b> <span>campos que nunca receberam água.</span></div>
    <p class="pequeno">Para quando?</p>
    <div class="chips" id="az-q"><button class="chip on" data-q="hoje"><span>Hoje</span> (${fmtData(hoje)})</button><button class="chip" data-q="amanha"><span>Dia de rega seguinte</span> (${fmtData(amanha)})</button></div>
    <label><input type="checkbox" id="az-conf" style="width:auto"> <span>Confirmo que este campo precisa de ser regado.</span></label>
    <label>Porque autoriza? (obrigatório)<textarea id="az-motivo" rows="3" placeholder="Ex.: plantas a secar; os campos nunca regados estão sem acesso"></textarea></label>
    <div id="az-msg"></div>
    <button class="btn" id="az-ok">✅ Autorizar</button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Cancelar</button>`);
  document.querySelectorAll('#az-q .chip').forEach((b) => (b.onclick = () => { quando = b.dataset.q; document.querySelectorAll('#az-q .chip').forEach((c) => c.classList.toggle('on', c === b)); }));
  $('#az-ok').onclick = async () => {
    const m = $('#az-motivo').value.trim();
    if (!$('#az-conf').checked) return ($('#az-msg').innerHTML = '<div class="msg erro">Confirme que o campo precisa de ser regado.</div>');
    if (m.length < 3) return ($('#az-msg').innerHTML = '<div class="msg erro">Escreva o motivo.</div>');
    if (!navigator.onLine) return ($('#az-msg').innerHTML = '<div class="msg erro">Precisa de rede para autorizar.</div>');
    $('#az-ok').disabled = true;
    const dia = quando === 'hoje' ? hoje : amanha;
    const q = await sb.rpc('autorizar_rega', { p_area: id, p_motivo: m, p_hoje: quando === 'hoje', p_confirmado: true, p_ultima: u || null });
    if (q.error) { $('#az-ok').disabled = false; return ($('#az-msg').innerHTML = `<div class="msg erro">${esc(q.error.message)}</div>`); }
    S.autoriz = [...(S.autoriz || []).filter((x) => x.id !== q.data?.id), { id: q.data?.id, area_id: id, activista_id: a.activista_id, para_data: q.data?.para_data || dia, motivo: m, quem: S.perfil.nome, posso: true }];
    LS.set('autoriz', S.autoriz);
    abrirFicha(id, `<div class="msg ok"><span>Rega autorizada para</span> ${fmtData(q.data?.para_data || dia)}. <span>Avise o activista: o telefone dele recebe a autorização quando abrir a app com rede.</span></div>`);
  };
}
async function cancelarAutorizacao(zid, id) {
  if (!confirm('Cancelar esta autorização?')) return;
  if (!navigator.onLine) return aviso('Precisa de rede.', 'erro');
  const q = await sb.rpc('cancelar_autorizacao_rega', { p_id: zid });
  if (q.error) return aviso(q.error.message, 'erro');
  S.autoriz = (S.autoriz || []).filter((x) => x.id !== zid); LS.set('autoriz', S.autoriz);
  abrirFicha(id, '<div class="msg ok">Autorização cancelada.</div>');
}
function verNunca(act) {
  mudar('lista');
  if (act && $('#f-act') && [...$('#f-act').options].some((o) => o.value === act)) $('#f-act').value = act;
  $('#f-sit').value = 'nunca'; desenharLista();
}
// Hoje: activista (e técnico/supervisor de uma equipa sem telemóvel) vê os seus campos nunca regados; técnico, supervisor e
// gestor vêem quantos tem cada equipa da sua lista
function cartaoNuncaAgua() {
  if (!regaOn()) return '';   // v277: rega desligada
  if (souActivista() && S.perfil.activista_id) {
    const l = pertoPrimeiro(nuncaDaEquipa(S.perfil.activista_id)), hoje = (S.autoriz || []).filter((z) => z.para_data === hojeISO());
    if (!l.length && !hoje.length) return '';
    return `<div class="cartao" id="hoje-nunca" style="border-left:5px solid #c62828"><h2>💧 <span>Campos que nunca receberam água</span> (${l.length})</h2>
      ${l.length ? '<p class="pequeno">Regue estes campos primeiro. Enquanto houver campos destes na sua lista, um campo que já recebeu água só se rega com autorização do supervisor.</p>' + l.slice(0, 8).map(itemNunca).join('') + (l.length > 8 ? `<button class="chip" onclick="verNunca()"><span>Ver todos</span> (${l.length})</button>` : '') : ''}
      ${hoje.length ? '<p class="pequeno"><b>Autorizados hoje pelo supervisor:</b></p>' + hoje.map((z) => { const a = S.areas.find((x) => x.id === z.area_id); return a ? `<div class="sub">✅ <span class="sem-trad">${esc(a.produtor)} · ${esc(a.pr)}</span> <button class="chip" onclick="abrirFicha('${esc(a.id)}')">Abrir a ficha</button></div>` : ''; }).join('') : ''}</div>`;
  }
  if (!['tecnico', 'supervisor', 'gestor'].includes(S.perfil?.papel)) return '';
  const base = listaPropria() ? meusCampos() : S.areas, por = {};
  for (const a of base) if (a.activista_id && nuncaAgua(a)) (por[a.activista_id] ??= []).push(a);
  const eq = Object.entries(por).sort((x, y) => y[1].length - x[1].length);
  if (!eq.length) return '';
  const tot = eq.reduce((t, [, l]) => t + l.length, 0);
  return `<div class="cartao" id="hoje-nunca" style="border-left:5px solid #c62828"><h2>💧 <span>Campos que nunca receberam água</span> (${tot})</h2>
    <p class="pequeno">As equipas regam estes campos primeiro. Um campo que já recebeu água só se rega com autorização do supervisor, que pode valer já para hoje (ficha do campo › «✅ Autorizar a rega»).</p>
    ${eq.map(([act, l]) => `<div class="item"><div><div class="nome sem-trad">${esc(nomeAct(act))}</div><div class="sub">${l.length} <span>campos</span> · ${num(l.reduce((t, a) => t + plantasN(a), 0))} <span>plantas</span></div></div><button class="chip" onclick="verNunca('${esc(act)}')">Ver</button></div>`).join('')}</div>`;
}
function mostrarSugFixa() {                            // cartão fixo no Mapa (em baixo)
  const el = $('#sug-mapa'); if (!el) return;
  if (S.planoMapa) return;
  const a = souActivista() || ['tecnico', 'supervisor', 'gestor'].includes(S.perfil?.papel) ? sugActual() : null;
  const tapa = !$('#legenda')?.classList.contains('fechada') || S.regua || S.modoPerc || S.coq || S.nav || S.rasto?.origem === 'gravado' || modoManut();
  if (!a || tapa) { el.style.display = 'none'; return; }
  el.innerHTML = `<div>${textoSugFixa(a)}</div><div class="chips"><button class="chip" onclick="verSugMapa()">Ver no mapa</button><button class="chip" onclick="navegarCampo('${esc(a.id)}')">🧭 <span>Navegar</span></button><button class="chip" onclick="abrirFicha('${esc(a.id)}')">Abrir a ficha</button></div>`;
  el.style.display = '';
}
function cartaoSugHoje() {
  if (!regaOn()) return '';   // v277: rega desligada
  const a = sugActual(); if (!a || porTerminarMeus().some((x) => x.a.id === a.id)) return '';
  return `<div class="cartao" id="hoje-sugprox"><div>${textoSugFixa(a)}</div><p class="pequeno">É só uma sugestão. Fica aqui até marcar a próxima entrada.</p>
    <div class="chips"><button class="chip" onclick="verSugMapa()">Ver no mapa</button><button class="chip" onclick="abrirFicha('${esc(a.id)}')">Abrir a ficha</button></div></div>`;
}
function verSugMapa() {
  const a = sugActual(); if (!a) return;
  mudar('mapa'); setTimeout(() => { mapa.invalidateSize(); mapa.setView([a.latitude, a.longitude], 16); }, 50);
}

// ---------- regas do campo e queimadas (16/10/2026, Dalmar via Valdo) ----------
function linhasRegasCampo(a) {
  const r = regasDoCampoInfo(a);
  const datas = (a.datas_rega_origem || []).map(fmtData).join(', ');
  return `<div class="lin"><span>Regas recebidas</span><b>${num(r.total)}${r.total ? ` <span class="pequeno">(${num(r.orig)} antes da app · ${num(r.app)} na app)</span>` : ''}</b></div>
    ${r.total ? `<div class="lin"><span>Água (${CFG.litrosPlanta} L por planta)</span><b>${num(r.litros)} L</b></div>` : ''}
    ${datas && !a.regas_origem_por_pr ? `<p class="pequeno" style="margin:2px 0 6px">Regas antes da app (até ${CFG.dataOrigem}): ${datas}</p>` : ''}
    ${datas && a.regas_origem_por_pr ? `<p class="pequeno" style="margin:2px 0 6px">Antes da app o produtor tem ${num(a.n_regas_origem || 0)} regas registadas (${datas}), mas o registo não diz em que campo: não contam neste campo.</p>` : ''}`;
}
const queimadasLocais = () => LS.get('filaQueim', []);
// a queimada mais recente do campo (as que estão no telefone por enviar contam)
function queimadaDe(id) {
  const l = [...(S.queimadas || []), ...queimadasLocais()].filter((q) => q.area_id === id && !q.removida);
  return l.sort((x, y) => (y.data || '').localeCompare(x.data || ''))[0] || null;
}
function cartaoQueimada(a) {
  const q = queimadaDe(a.id); if (!q) return '';
  const meu = q.registada_por === S.perfil?.id || q.local, pode = !S.soVer && (meu || ['supervisor', 'gestor'].includes(S.perfil?.papel));
  const pl = q.plantas_afectadas != null ? `<div>${num(q.plantas_afectadas)} plantas afectadas${q.plantas_mortas != null ? ` · ${num(q.plantas_mortas)} mortas` : ''}</div>` : '';
  // a recontagem (pedida sozinha pela queimada) aparece no cartão "Recontagem das plantas" da ficha
  const rec = q.local || recontagemDe(a.id) ? '' : q.recontagem_em
    ? `<div>✓ Recontagem a ${fmtData(String(q.recontagem_em).slice(0, 10))}: <b>${num(q.vivas_recontadas)} plantas vivas</b>${q.recontagem_obs ? ` — ${esc(q.recontagem_obs)}` : ''}</div>` : '';
  return `<div class="msg erro" style="background:#fff3e0;color:#7a3300;border-color:#ffb74d">🔥 <b>Queimada</b> a ${fmtData(q.data)}${q.observacao ? ` — ${esc(q.observacao)}` : ''}${q.local ? ' <span class="pequeno">(no telefone; é enviada quando houver rede)</span>' : ''}
    ${pl}${rec}
    <div class="chips" style="margin-top:6px">${q.foto_path && fotoVisivel(q.foto_path) ? `<button class="chip" onclick="verFoto('rega-fotos','${esc(q.foto_path)}','Queimada ${fmtData(q.data)}')">📷 Ver fotografia</button>` : ''}${pode ? `<button class="chip" onclick="removerQueimada('${esc(q.id)}','${esc(a.id)}')">Remover (engano)</button>` : ''}</div></div>`;
}
// ---------- recontagem das plantas pelos oficiais de M&E (18/10/2026, Valdo) ----------
// O M&E (Edilson, Kathleen) e o gestor pedem a recontagem de um campo, com o motivo (cada queimada pede uma sozinha),
// e encaminham-na a um oficial de M&E. O oficial só vê os campos que lhe foram encaminhados (sem nenhum, a app fica vazia)
// e regista as plantas vivas e mortas, com a fotografia do campo e a da declaração (ambas obrigatórias desde a v74) e o GPS; funciona sem rede (fila filaRec).
// O M&E valida (só então mudam as plantas vivas do campo e todos vêem os números) ou recusa com o motivo (volta ao oficial).
// Antes de validar, os outros só vêem o estado. O M&E e o gestor não fazem a contagem (não vão ao campo).
const souOficial = () => S.perfil?.papel === 'oficial_me';
const gereRecont = () => ['me', 'gestor'].includes(S.perfil?.papel);   // encaminham, cancelam, escolhem o oficial
// técnicos e supervisores também pedem (18/10/2026, Valdo): o pedido vai para o M&E, que encaminha aos oficiais
const podePedirRec = () => ['me', 'gestor', 'tecnico', 'supervisor'].includes(S.perfil?.papel) && !S.soVer;
const veRecontagens = () => ['me', 'gestor', 'director', 'tecnico', 'supervisor'].includes(S.perfil?.papel);
const filaRec = () => LS.get('filaRec', []);
// v249: lista grande (~1 s, ~180 KB): ao passar de separador pede-se no máximo de 3 em 3 min; depois de uma acção, sempre (forcar)
let _recontEm = 0, _recontP = null;
async function carregarRecontagens(forcar = true) {
  if (_recontP) return _recontP;
  if (!forcar && S.recont && Date.now() - _recontEm < 180000) return;
  _recontP = (async () => { const r = await sb.rpc('recontagens_lista');
    if (!r.error && Array.isArray(r.data)) { S.recont = r.data; LS.set('recont', S.recont); _recontEm = Date.now(); } })().finally(() => { _recontP = null; });
  return _recontP;
}
// Pedir, encaminhar, validar, recusar e cancelar também sem rede (18/10/2026, Valdo): ficam na fila filaRecG, pela ordem,
// e são enviadas quando houver rede (com a hora do telefone). Até lá a app mostra-as como feitas, com a nota "no telefone".
const filaRecG = () => LS.get('filaRecG', []);
function porNaFilaRecG(x) { LS.set('filaRecG', [...filaRecG(), { ...x, em: new Date().toISOString() }]); actSync(); sincronizar(true); }
// o que ainda está no telefone (do M&E/gestor e do oficial) conta, neste telefone, como já feito
function recontagens() {
  const l = (S.recont || []).map((r) => ({ ...r }));
  for (const x of filaRecG()) {
    let r = l.find((y) => y.id === x.id);
    if (x.op === 'pedir' && !r) { const a = S.areas.find((y) => y.id === x.area_id) || {};
      l.push({ id: x.id, area_id: x.area_id, pr: a.pr, produtor: a.produtor, comunidade: a.comunidade, motivo: x.motivo, estado: x.oficial ? 'encaminhada' : 'por_encaminhar',
        oficial_id: x.oficial, oficial: x.oficial_nome, pedido_em: x.em, encaminhada_em: x.oficial ? x.em : null, localG: true }); continue; }
    if (!r) continue;
    if (x.op === 'encaminhar') Object.assign(r, { estado: 'encaminhada', oficial_id: x.oficial, oficial: x.oficial_nome, encaminhada_em: x.em, localG: true });
    else if (x.op === 'validar' && x.sim) Object.assign(r, { estado: 'validada', validada_em: x.em, vivas_antes: r.vivas_antes ?? x.vivas_antes, localG: true });
    else if (x.op === 'validar') Object.assign(r, { estado: 'recusada', recusa_motivo: x.motivo, recusada_em: x.em, localG: true });
    else if (x.op === 'cancelar') r.estado = 'cancelada';
  }
  const f = filaRec();
  return l.filter((r) => r.estado !== 'cancelada').map((r) => { const x = f.find((y) => y.id === r.id);
    return x ? { ...r, estado: 'enviada', vivas: x.vivas, mortas: x.mortas, contada_em: x.em, lat: x.lat, lon: x.lon, precisao_m: x.precisao, foto_local: x.foto, local: true } : r; });
}
const recontagemDe = (id) => recontagens().filter((r) => r.area_id === id).sort((x, y) => (y.pedido_em || '').localeCompare(x.pedido_em || ''))[0] || null;
const recPorFazer = () => recontagens().filter((r) => ['encaminhada', 'recusada'].includes(r.estado));
const dataCurta = (t) => t ? fmtData(String(t).slice(0, 10)) : '—';
function localContagem(r, a) {
  if (r.lat == null) return 'sem GPS';
  const d = a ? distCampo(a, [r.lat, r.lon]) : null, p = r.precisao_m != null ? ` (±${Math.round(r.precisao_m)} m)` : '';
  return d == null ? 'campo sem coordenada' + p : d === 0 ? 'dentro do campo' + p : (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km') + ' do campo' + p;
}
// v126 (28/10/2026, sugestão do Edilson): telefone do produtor (só o M&E e o oficial a quem foi encaminhada o recebem do servidor)
function linhaTelefone(r) {
  if (!r.telefone && !['me', 'oficial_me'].includes(S.perfil?.papel)) return '';
  if (!r.telefone) return '<div class="lin"><span>Telefone do produtor</span><b>não temos</b></div>';
  const lig = (t) => `<a class="chip" href="tel:+258${esc(t)}" style="text-decoration:none">📞 ${esc(t)}</a>`;
  return `<div class="lin"><span>Telefone do produtor</span><b class="sem-trad">${lig(r.telefone)}${r.telefone2 ? ' ' + lig(r.telefone2) : ''}</b></div>${r.telefone_confirmar ? '<p class="pequeno">Número a confirmar com o produtor.</p>' : ''}`;
}
// v214: na ficha do campo, «Pedir recontagem» passou para os quadrados «Registar» (semPedir); noutros sítios fica como estava
const podePedirRecCampo = (a) => { const r = recontagemDe(a.id); return podePedirRec() && (!r || r.estado === 'validada'); };
function cartaoRecontagem(a, semPedir = false) {
  const r = recontagemDe(a.id), papel = S.perfil?.papel;
  const pedir = podePedirRec() && !semPedir ? `<button class="btn sec" onclick="ecraPedirRecontagem('${esc(a.id)}')">📋 Pedir recontagem das plantas</button>` : '';
  if (!r) return pedir;
  const fotoB = (c, t) => c && papel !== 'activista' ? `<button class="chip" onclick="verFoto('recontagem-fotos','${esc(c)}','${t} · ${esc(a.pr)} · ${esc(dataCurta(r.contada_em))}')">📷 ${t}</button>` : '';
  const foto = fotoB(r.foto_campo_path, 'Campo') + fotoB(r.foto_path, 'Declaração');
  const nums = `<div class="lin"><span>Plantas vivas · mortas</span><b>${num(r.vivas)} · ${num(r.mortas)}</b></div>`;
  let h = `<div class="cartao" style="border-left:4px solid #6d4c41;margin:8px 0"><h3 style="margin:0 0 6px;font-size:15px">📋 Recontagem das plantas</h3>
    <div class="lin"><span>Motivo</span><b>${esc(r.motivo)}</b></div><div class="lin"><span>Pedida a</span><b>${dataCurta(r.pedido_em)}</b></div>
    ${r.estado !== 'validada' ? linhaTelefone(r) : ''}
    ${r.localG && !souOficial() ? '<p class="pequeno">No telefone: é enviado quando houver rede.</p>' : ''}`;
  if (r.estado === 'validada') {
    h += `<div class="msg ok">✓ Validada pelo M&E a ${dataCurta(r.validada_em)}.</div>${nums}${r.vivas_antes != null ? `<div class="lin"><span>Plantas vivas antes</span><b>${num(r.vivas_antes)}</b></div>` : ''}<div class="chips">${foto}</div></div>${pedir}`;
    return h;
  }
  if (souOficial()) {
    if (r.estado === 'enviada') h += `<div class="msg info">${r.local ? 'Guardada no telefone: é enviada quando houver rede.' : `Enviada a ${dataCurta(r.contada_em)}. À espera da validação do M&E.`}</div>${nums}
      <div class="lin"><span>Local da contagem</span><b>${localContagem(r, a)}</b></div>${r.local ? `<button class="btn sec" onclick="ecraRecontar('${esc(r.id)}')">Corrigir</button>` : ''}`;
    else h += `${r.estado === 'recusada' ? `<div class="msg erro">Recusada pelo M&E: ${esc(r.recusa_motivo || '')}. Faça a contagem de novo.</div>` : ''}
      <button class="btn" onclick="ecraRecontar('${esc(r.id)}')">📋 Registar a recontagem</button>`;
    return h + '</div>';
  }
  const oficial = r.oficial ? esc(r.oficial) : '—';
  if (r.estado === 'por_encaminhar') h += `<div class="lin"><span>Estado</span><b>Por encaminhar a um oficial</b></div>`;
  else if (r.estado === 'encaminhada') h += `<div class="lin"><span>Estado</span><b>Encaminhada a ${oficial} (${dataCurta(r.encaminhada_em)})</b></div>`;
  // o pedido só chega dentro da app (v121, 28/10/2026, Valdo)
  if (['encaminhada', 'recusada'].includes(r.estado) && r.oficial_entrou === false) h += `<div class="msg info">⚠️ ${oficial} ainda não entrou na app. O pedido só chega dentro da app: avise-o por WhatsApp ou chamada.</div>`;
  else if (r.estado === 'recusada') h += `<div class="lin"><span>Estado</span><b>Recusada pelo M&E: à espera de nova contagem de ${oficial}</b></div>${papel === 'me' ? `<p class="pequeno">Motivo da recusa: ${esc(r.recusa_motivo || '')}</p>` : ''}`;
  else if (r.estado === 'enviada' && papel === 'me') h += `<div class="lin"><span>Contada por</span><b>${oficial} a ${dataCurta(r.contada_em)}</b></div>${nums}
      <div class="lin"><span>Oficial confirmou que registou no NAVUNA</span><b>${r.navuna ? '✓ Sim' : 'Não marcada'}</b></div><p class="pequeno">A app não lê o NAVUNA: confira lá os números antes de validar.</p>
      ${a.vivas != null ? `<div class="lin"><span>Plantas vivas na base</span><b>${num(a.vivas)}</b></div>` : ''}
      <div class="lin"><span>Local da contagem</span><b>${localContagem(r, a)}</b></div>
      <div class="chips">${foto || '<span class="pequeno">Sem fotografias.</span>'}</div>
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn" style="margin:0" onclick="validarRecontagem('${esc(r.id)}', true)">✓ Validar</button><button class="btn sec" style="margin:0" onclick="ecraRecusarRecontagem('${esc(r.id)}')">✗ Recusar</button></div>
      <p class="pequeno">Ao validar, as plantas vivas do campo passam a ${num(r.vivas)}.</p>`;
  else if (r.estado === 'enviada') h += `<div class="lin"><span>Estado</span><b>Recontagem feita, em validação pelo M&E</b></div>`;
  if (gereRecont() && r.estado !== 'enviada') h += `<div class="chips" style="margin-top:6px"><button class="chip" onclick="ecraEncaminhar('${esc(r.id)}')">${r.oficial_id ? 'Mudar o oficial' : 'Encaminhar a um oficial'}</button><button class="chip" onclick="cancelarRecontagem('${esc(r.id)}')">Cancelar o pedido</button></div>`;
  return h + '</div>';
}
// lista dos oficiais de M&E (para encaminhar); fica no telefone para funcionar sem rede
async function oficiais() {
  if (navigator.onLine) { const r = await sb.rpc('oficiais_me'); if (!r.error && Array.isArray(r.data)) { S.oficiais = r.data; LS.set('oficiais', r.data); } }
  return S.oficiais || LS.get('oficiais', []) || [];
}
const nomeOficial = (id) => ((S.oficiais || LS.get('oficiais', []) || []).find((o) => o.id === id) || {}).nome || null;
async function opcoesOficiais(sel, comVazio) {
  const l = await oficiais();
  // v132 (28/10/2026, Valdo: "Permita também que eu possa enviar para a Kathleen/Edilson, para eles enviarem para os oficiais"): o gestor vê claro que pode deixar o pedido com o M&E
  return (comVazio ? `<option value="">${S.perfil?.papel === 'me' ? '(encaminhar depois)' : 'Enviar ao M&E, que o encaminha a um oficial'}</option>` : '') + (l.length ? l.map((o) => `<option value="${o.id}" ${o.id === sel ? 'selected' : ''}>${esc(o.nome)}${o.entrou === false ? ' — ainda não entrou na app' : ''}</option>`).join('')
    : (comVazio ? '' : `<option value="">${navigator.onLine ? 'Ainda não há oficiais de M&E com acesso' : 'Sem a lista dos oficiais no telefone: abra com rede uma vez'}</option>`));
}
const notaFila = () => (navigator.onLine ? '' : '<br><span class="pequeno">Guardado no telefone: é enviado quando houver rede.</span>');
async function ecraPedirRecontagem(id) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  folha(`<h2>📋 Pedir recontagem</h2><p class="pequeno">${esc(a.produtor)} · ${esc(a.pr)} · ${esc(a.comunidade)}</p>
    <label>Motivo da recontagem<textarea id="pr-motivo" rows="2" placeholder="Ex.: muitas plantas mortas na monitoria"></textarea></label>
    ${gereRecont() ? `<label>Oficial de M&E<select id="pr-of">${await opcoesOficiais(null, true)}</select></label>` : '<p class="pequeno">O pedido vai para o M&E, que o encaminha a um oficial.</p>'}
    <div id="pr-msg"></div><button class="btn" id="pr-ok">Pedir</button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Cancelar</button>`);
  $('#pr-ok').onclick = () => {
    const m = $('#pr-motivo').value.trim(); if (m.length < 3) { $('#pr-msg').innerHTML = '<div class="msg erro">Escreva o motivo da recontagem.</div>'; return; }
    if (recontagemDe(id) && recontagemDe(id).estado !== 'validada') { $('#pr-msg').innerHTML = '<div class="msg erro">Já há uma recontagem em curso neste campo</div>'; return; }
    const of = $('#pr-of')?.value || null;
    porNaFilaRecG({ op: 'pedir', id: crypto.randomUUID(), area_id: id, motivo: m, oficial: of, oficial_nome: of ? nomeOficial(of) : null });
    abrirFicha(id, `<div class="msg ok">${of ? 'Recontagem pedida e encaminhada.' : S.perfil.papel === 'me' ? 'Recontagem pedida.' : 'Recontagem pedida. Fica com o M&E para encaminhar a um oficial.'}${notaFila()}</div>`); actHoje();
  };
}
// pedir várias recontagens de uma vez, sem abrir a ficha de cada campo (18/10/2026, Valdo)
async function ecraPedirVarias() {
  S.recSel = new Set();
  const coms = [...new Set(S.areas.map((a) => a.comunidade).filter(Boolean))].sort();
  folha(`<h2>📋 Pedir recontagens das plantas</h2>
    <p class="pequeno">Escolha os campos (pode escolher vários), escreva o motivo e, se quiser, o oficial. Funciona sem rede.</p>
    <input id="pv-txt" placeholder="Procurar produtor ou PR">
    <select id="pv-com"><option value="">Todas as comunidades</option>${coms.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
    <div id="pv-lista" style="max-height:45vh;overflow:auto;margin:8px 0;border:1px solid var(--linha,#e5e5e5);border-radius:10px"></div>
    <p id="pv-n" class="pequeno"></p>
    <label>Motivo da recontagem<textarea id="pv-motivo" rows="2" placeholder="Ex.: muitas plantas mortas na monitoria"></textarea></label>
    ${gereRecont() ? `<label>Oficial de M&E<select id="pv-of">${await opcoesOficiais(null, true)}</select></label>` : '<p class="pequeno">O pedido vai para o M&E, que o encaminha a um oficial.</p>'}
    <div id="pv-msg"></div><button class="btn" id="pv-ok">Pedir</button><button class="btn sec" onclick="fecharFolha()">Cancelar</button>`);
  const emCurso = (id) => { const r = recontagemDe(id); return r && r.estado !== 'validada'; };
  const desenhar = () => {
    const q = $('#pv-txt').value.trim().toLowerCase(), c = $('#pv-com').value;
    const l = S.areas.filter((a) => (!c || a.comunidade === c) && (!q || `${a.produtor} ${a.pr} ${a.id}`.toLowerCase().includes(q)))
      .sort((x, y) => (x.comunidade || '').localeCompare(y.comunidade || '') || (x.produtor || '').localeCompare(y.produtor || ''));
    const mostra = l.slice(0, 80);
    $('#pv-lista').innerHTML = mostra.map((a) => { const ocup = emCurso(a.id);
      return `<label style="display:flex;gap:10px;align-items:center;padding:8px 10px;border-bottom:1px solid var(--linha,#eee);margin:0;${ocup ? 'opacity:.55' : ''}">
        <input type="checkbox" data-id="${esc(a.id)}" ${S.recSel.has(a.id) ? 'checked' : ''} ${ocup ? 'disabled' : ''} style="width:22px;height:22px;flex:none">
        <span><b>${esc(a.produtor)}</b><br><span class="pequeno">${esc(a.id)} · ${esc(a.comunidade)} · ${plantasTxt(a)}</span>${ocup ? '<br><span class="pequeno">Já tem recontagem em curso</span>' : ''}</span></label>`; }).join('')
      + (l.length > mostra.length ? `<p class="pequeno" style="padding:8px 10px">Mostra 80 de ${num(l.length)} campos. Procure pelo nome ou escolha a comunidade.</p>` : '')
      + (!l.length ? '<p class="pequeno" style="padding:8px 10px">Nenhum campo encontrado.</p>' : '');
    $('#pv-lista').querySelectorAll('input[type=checkbox]').forEach((i) => i.onchange = () => { if (i.checked) S.recSel.add(i.dataset.id); else S.recSel.delete(i.dataset.id); contar(); });
    contar();
  };
  const contar = () => { $('#pv-n').textContent = S.recSel.size === 1 ? '1 campo escolhido' : `${S.recSel.size} campos escolhidos`; };
  $('#pv-txt').oninput = desenhar; $('#pv-com').onchange = desenhar; desenhar();
  $('#pv-ok').onclick = () => {
    const m = $('#pv-motivo').value.trim(), erro = (x) => { $('#pv-msg').innerHTML = `<div class="msg erro">${esc(x)}</div>`; };
    if (!S.recSel.size) return erro('Escolha pelo menos um campo.');
    if (m.length < 3) return erro('Escreva o motivo da recontagem.');
    const of = $('#pv-of')?.value || null, ids = [...S.recSel].filter((id) => !emCurso(id));
    const f = filaRecG(), em = new Date().toISOString();
    for (const id of ids) f.push({ op: 'pedir', id: crypto.randomUUID(), area_id: id, motivo: m, oficial: of, oficial_nome: of ? nomeOficial(of) : null, em });
    LS.set('filaRecG', f); actSync(); sincronizar(true); fecharFolha(); actHoje();
    const n = ids.length;   // sem rede, o cartão do Hoje mostra "No telefone" em cada pedido
    aviso(n === 1 ? (of ? '1 recontagem pedida e encaminhada.' : '1 recontagem pedida.') : (of ? `${n} recontagens pedidas e encaminhadas.` : `${n} recontagens pedidas.`), 'ok');
  };
}
async function ecraEncaminhar(rid) {
  const r = recontagens().find((x) => x.id === rid); if (!r) return;
  const a = S.areas.find((x) => x.id === r.area_id) || {};
  folha(`<h2>Encaminhar a recontagem</h2><p class="pequeno">${esc(a.produtor || r.produtor || '')} · ${esc(r.pr || a.pr || '')} · ${esc(r.motivo)}</p>
    <label>Oficial de M&E<select id="en-of">${await opcoesOficiais(r.oficial_id, false)}</select></label>
    <p class="pequeno">O oficial recebe o pedido só dentro da app (não há SMS nem WhatsApp). Depois de encaminhar, avise-o por WhatsApp ou chamada.</p>
    <div id="en-msg"></div><button class="btn" id="en-ok">Encaminhar</button><button class="btn sec" onclick="abrirFicha('${esc(r.area_id)}')">Cancelar</button>`);
  $('#en-ok').onclick = () => {
    const of = $('#en-of').value; if (!of) return;
    porNaFilaRecG({ op: 'encaminhar', id: rid, oficial: of, oficial_nome: nomeOficial(of) });
    abrirFicha(r.area_id, `<div class="msg ok">Recontagem encaminhada. Avise o oficial por WhatsApp ou chamada para abrir a app.${notaFila()}</div>`); actHoje();
  };
}
function cancelarRecontagem(rid) {
  const r = recontagens().find((x) => x.id === rid); if (!r) return;
  if (!confirm('Cancelar este pedido de recontagem?')) return;
  porNaFilaRecG({ op: 'cancelar', id: rid });
  abrirFicha(r.area_id, `<div class="msg ok">Pedido cancelado.${notaFila()}</div>`); actHoje();
}
// validar ou recusar: vai com os números que o M&E viu (se a recontagem mudar entretanto, o servidor não aceita)
function validarRecontagem(rid, sim, motivo = null) {
  const r = recontagens().find((x) => x.id === rid); if (!r) return;
  if (sim && !confirm(`Validar: as plantas vivas do campo passam a ${num(r.vivas)}.`)) return;
  const a = S.areas.find((x) => x.id === r.area_id);
  porNaFilaRecG({ op: 'validar', id: rid, area_id: r.area_id, sim, motivo, vivas: r.vivas, mortas: r.mortas, vivas_antes: a ? a.vivas : null });
  if (sim && a) { a.vivas = r.vivas; LS.set('areas', S.areas); }        // as plantas vivas mudam logo neste telefone
  desenharMapa(); desenharLista(); abrirFicha(r.area_id, `<div class="msg ok">${sim ? 'Recontagem validada: as plantas vivas do campo já mudaram.' : 'Recontagem recusada: volta ao oficial.'}${notaFila()}</div>`); actHoje();
}
// envia as acções do M&E/gestor pela ordem em que foram feitas
async function enviarGestaoRecontagens() {
  let mudouVivas = false, fez = false;
  for (const x of filaRecG()) {
    const r = x.op === 'pedir' ? await sb.rpc('pedir_recontagem2', { p_id: x.id, p_area: x.area_id, p_motivo: x.motivo, p_oficial: x.oficial, p_em: x.em })
      : x.op === 'encaminhar' ? await sb.rpc('encaminhar_recontagem2', { p_id: x.id, p_oficial: x.oficial, p_em: x.em })
      : x.op === 'validar' ? await sb.rpc('validar_recontagem2', { p_id: x.id, p_validar: x.sim, p_motivo: x.motivo, p_vivas: x.vivas, p_mortas: x.mortas, p_em: x.em })
      : await sb.rpc('cancelar_recontagem', { p_id: x.id });
    if (r.error && erroPassageiro(r.error)) return r.error.message;                 // sem rede: fica na fila
    if (r.error) { marcarRecusa('filaRecG', x, r.error, 'recontagens_' + x.op, (y) => y.id === x.id && y.op === x.op && y.em === x.em); continue; }   // v302: fica no telefone, marcada
    if (x.op === 'validar' && x.sim) mudouVivas = true;
    LS.set('filaRecG', filaRecG().filter((y) => !(y.id === x.id && y.op === x.op && y.em === x.em))); fez = true;
  }
  if (fez) { await carregarRecontagens(); if (mudouVivas) await recarregarAreas(); }
  return null;
}
function ecraRecusarRecontagem(rid) {
  const r = recontagens().find((x) => x.id === rid); if (!r) return;
  folha(`<h2>Recusar a recontagem</h2><p class="pequeno">${esc(r.produtor || '')} · ${esc(r.pr || '')} · ${esc(r.oficial || '')}</p>
    <label>Motivo da recusa (o oficial vai ler)<textarea id="rr-m" rows="3"></textarea></label><div id="rr-msg"></div>
    <button class="btn aviso" id="rr-ok">Recusar</button><button class="btn sec" onclick="abrirFicha('${esc(r.area_id)}')">Cancelar</button>`);
  $('#rr-ok').onclick = () => { const m = $('#rr-m').value.trim(); if (m.length < 3) { $('#rr-msg').innerHTML = '<div class="msg erro">Escreva o motivo da recusa.</div>'; return; } validarRecontagem(rid, false, m); };
}
// formulário do oficial (sem rede: fica na fila filaRec com as fotografias no telefone)
// Duas fotografias obrigatórias (v74, 18/10/2026, Valdo): no campo, com o produtor e o oficial (v75, 19/10/2026, Valdo), e a declaração de contagem assinada. Cada uma fica logo
// no telefone (IndexedDB, rascunho recr-…) para não se perder se o Android fechar o Chrome ao abrir a câmara.
const REC_FOTOS = { campo: 'Fotografia no campo, com o produtor e o oficial de M&E (obrigatória)', decl: 'Fotografia ou digitalização da declaração de contagem assinada (obrigatória)' };
const recKey = (rid, t, rasc) => (rasc ? 'recr-' : 'rec-') + rid + (t === 'campo' ? '-campo' : '');
async function lerFotoRec(k) { let f = null; try { f = await FOTOS.ler(k); } catch {} return f || S.fotosMem?.[k] || null; }
async function guardarFotoRec(k, f) { try { await FOTOS.guardar(k, f); } catch { S.fotosMem = { ...(S.fotosMem || {}), [k]: f }; } }
function ecraRecontar(rid, rasc) {
  const r = recontagens().find((x) => x.id === rid); if (!r) return;
  const a = S.areas.find((x) => x.id === r.area_id) || {}, ant = filaRec().find((x) => x.id === rid);
  if (!rasc) { LS.del('rascRec'); ['campo', 'decl'].forEach((t) => { FOTOS.apagar(recKey(rid, t, true)).catch(() => {}); if (S.fotosMem) delete S.fotosMem[recKey(rid, t, true)]; }); }
  S.recFotos = { campo: !!rasc?.fotos?.campo, decl: !!rasc?.fotos?.decl };      // tiradas agora (rascunho no telefone)
  S.recFotosAnt = { campo: !!ant?.fotoCampo, decl: !!ant?.foto };               // já guardadas numa contagem por enviar
  const bloco = (t) => `${campoFoto('ro-' + t, REC_FOTOS[t])}${t === 'campo' ? `<p class="pequeno">Na fotografia têm de aparecer o produtor e o oficial de M&E, no campo do produtor.</p>` : ''}
    <p class="pequeno" id="ro-${t}-ok">${S.recFotosAnt[t] && !S.recFotos[t] ? '✓ Fotografia guardada no telefone.' : ''}</p>
    <img id="ro-${t}-prev" alt="" style="display:none;width:100%;max-height:200px;object-fit:contain;border-radius:10px;margin-top:8px">`;
  folha(`<h2>📋 Recontagem das plantas</h2>${rasc?.camara ? AVISO_CAMARA : ''}<p class="pequeno">${esc(a.produtor || r.produtor || '')} · ${esc(a.pr || r.pr || '')} · ${esc(a.comunidade || r.comunidade || '')}</p>
    <div class="cartao"><div class="lin"><span>Motivo</span><b>${esc(r.motivo)}</b></div>${linhaTelefone(r)}${r.estado === 'recusada' ? `<div class="msg erro">Recusada pelo M&E: ${esc(r.recusa_motivo || '')}</div>` : ''}</div>
    <div class="msg info">Registe primeiro a contagem no NAVUNA. Depois registe aqui os mesmos números.</div>
    <label>Plantas vivas contadas<input id="ro-vivas" type="number" inputmode="numeric" min="0" value="${ant?.vivas ?? ''}"></label>
    <label>Plantas mortas contadas<input id="ro-mortas" type="number" inputmode="numeric" min="0" value="${ant?.mortas ?? ''}"></label>
    ${bloco('campo')}${bloco('decl')}
    <p class="pequeno">A app guarda também o local (GPS) onde regista. Funciona sem rede: é enviada quando houver rede.</p>
    <label style="display:flex;gap:8px;align-items:flex-start"><input id="ro-navuna" type="checkbox" style="width:auto" ${ant?.navuna ? 'checked' : ''}> <span>Já registei esta contagem no NAVUNA (obrigatório)</span></label>
    <div id="ro-msg"></div><button class="btn" id="ro-ok">Guardar</button><button class="btn sec" onclick="LS.del('rascRec');abrirFicha('${esc(r.area_id)}')">Cancelar</button>`);
  if (rasc) { if (rasc.vivas != null) $('#ro-vivas').value = rasc.vivas; if (rasc.mortas != null) $('#ro-mortas').value = rasc.mortas; if (rasc.navuna) $('#ro-navuna').checked = true; }
  const guardar = () => rascGuardar('rascRec', { perfil: S.perfil?.id, rid, camara: false, vivas: $('#ro-vivas').value, mortas: $('#ro-mortas').value, navuna: $('#ro-navuna').checked, fotos: { ...S.recFotos } });
  ['#ro-vivas', '#ro-mortas', '#ro-navuna'].forEach((q) => $(q).addEventListener('input', guardar)); $('#ro-navuna').addEventListener('change', guardar); guardar();
  const mostrar = (t, f) => { const img = $(`#ro-${t}-prev`); if (!img) return; if (f) { img.src = URL.createObjectURL(f); img.style.display = ''; $(`#ro-${t}-ok`).textContent = ''; } else img.style.display = 'none'; };
  for (const t of ['campo', 'decl']) {
    if (S.recFotos[t]) lerFotoRec(recKey(rid, t, true)).then((f) => { if (f) mostrar(t, f); else { S.recFotos[t] = false; guardar(); } });
    ligarFoto('ro-' + t, 'rascRec', async (f) => { if (!f) return; await guardarFotoRec(recKey(rid, t, true), f); S.recFotos[t] = true; rascGuardar('rascRec', { fotos: { ...S.recFotos } }); mostrar(t, f); });
  }
  $('#ro-ok').onclick = () => gravarRecontagem(rid);
}
async function gravarRecontagem(rid) {
  const r = recontagens().find((x) => x.id === rid); if (!r) return;
  const v = $('#ro-vivas').value, m = $('#ro-mortas').value, erro = (t) => { $('#ro-msg').innerHTML = `<div class="msg erro">${esc(t)}</div>`; };
  if (v === '' || !(+v >= 0) || !Number.isInteger(+v)) return erro('Escreva quantas plantas vivas contou.');
  if (m === '' || !(+m >= 0) || !Number.isInteger(+m)) return erro('Escreva quantas plantas mortas contou (0 se nenhuma).');
  if (!S.recFotos.campo && !S.recFotosAnt.campo) return erro('Tire a fotografia no campo, com o produtor e o oficial de M&E.');
  if (!S.recFotos.decl && !S.recFotosAnt.decl) return erro('Tire a fotografia da declaração de contagem.');
  // v122 (28/10/2026, Valdo): primeiro no NAVUNA, depois na app
  if (!$('#ro-navuna').checked) return erro('Registe primeiro a contagem no NAVUNA e marque «Já registei esta contagem no NAVUNA».');
  $('#ro-ok').disabled = true; $('#ro-msg').innerHTML = '<div class="msg info">A ler o GPS…</div>';
  let g = null; try { g = await lerGPS(); } catch {}
  for (const t of ['campo', 'decl']) if (S.recFotos[t]) {                       // do rascunho para a fotografia da contagem
    const f = await lerFotoRec(recKey(rid, t, true));
    if (!f) { $('#ro-ok').disabled = false; return erro(t === 'campo' ? 'A fotografia no campo perdeu-se no telefone. Tire-a de novo.' : 'A fotografia da declaração perdeu-se no telefone. Tire-a de novo.'); }
    await guardarFotoRec(recKey(rid, t, false), f); FOTOS.apagar(recKey(rid, t, true)).catch(() => {});
  }
  const x = { id: rid, area_id: r.area_id, vivas: +v, mortas: +m, em: new Date().toISOString(), foto: true, fotoCampo: true, navuna: true,
    lat: g ? g.latitude : null, lon: g ? g.longitude : null, precisao: g && g.accuracy != null ? Math.round(g.accuracy) : null };
  LS.set('filaRec', [...filaRec().filter((y) => y.id !== rid), x]); LS.del('rascRec');
  actSync(); sincronizar(true);
  abrirFicha(r.area_id, `<div class="msg ok">Recontagem guardada${navigator.onLine ? '' : ' no telefone: é enviada quando houver rede'}.${g ? '' : ' Sem GPS.'}</div>`); actHoje();
}
async function enviarRecontagens() {
  L: for (const x of filaRec()) {
    const kd = recKey(x.id, 'decl', false), kc = recKey(x.id, 'campo', false);
    const fd = await lerFotoRec(kd), fc = await lerFotoRec(kc);
    if (!fd || !fc) {          // sem as duas fotografias no telefone o servidor não aceita: tem de registar de novo
      const a = S.areas.find((y) => y.id === x.area_id) || {};
      aviso(`Recontagem de ${a.produtor || x.area_id}: falta a fotografia ${!fc ? 'no campo' : 'da declaração'} no telefone. Registe a recontagem de novo.`, 'erro');
      LS.set('filaRec', filaRec().filter((y) => y.id !== x.id)); continue;
    }
    const cd = `${S.perfil.id}/${x.id}.jpg`, cc = `${S.perfil.id}/${x.id}-campo.jpg`;
    for (const [c, f] of [[cc, fc], [cd, fd]]) { const up = await sb.storage.from('recontagem-fotos').upload(c, f, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; marcarRecusa('filaRec', x, erroFoto(up.error), 'recontagem-fotos'); continue L; } }
    // contagens guardadas por versões anteriores (sem a marca do NAVUNA) continuam pela enviar_recontagem2
    const r = x.navuna ? await sb.rpc('enviar_recontagem3', { p_id: x.id, p_vivas: x.vivas, p_mortas: x.mortas, p_foto: cd, p_foto_campo: cc, p_lat: x.lat, p_lon: x.lon, p_precisao: x.precisao, p_em: x.em, p_navuna: true })
      : await sb.rpc('enviar_recontagem2', { p_id: x.id, p_vivas: x.vivas, p_mortas: x.mortas, p_foto: cd, p_foto_campo: cc, p_lat: x.lat, p_lon: x.lon, p_precisao: x.precisao, p_em: x.em });
    if (r.error && erroPassageiro(r.error)) return r.error.message;
    if (r.error) { marcarRecusa('filaRec', x, r.error, 'recontagens'); continue; }
    LS.set('filaRec', filaRec().filter((y) => y.id !== x.id));
    for (const k of [kd, kc]) { try { await FOTOS.apagar(k); } catch {} if (S.fotosMem) delete S.fotosMem[k]; }
  }
  if (souOficial() || veRecontagens()) await carregarRecontagens();
  return null;
}
const actHoje = () => { if ($('#e-hoje').classList.contains('on')) desenharHoje(); };
// cartões do Hoje
function cartaoRecontagensHoje() {
  // extra: texto simples a seguir ao motivo; a linha vermelha (recusada) vai à parte para a tradução apanhar cada texto
  const l = recontagens(), item = (r, extra = '', semCom = false) => { const a = S.areas.find((x) => x.id === r.area_id) || {};
    return `<div class="item" onclick="abrirFicha('${esc(r.area_id)}')"><div><div class="nome">${esc(a.produtor || r.produtor || '')}</div><div class="sub">${esc(a.pr || r.pr || '')}${semCom ? '' : ' · ' + esc(a.comunidade || r.comunidade || '')} · ${esc(r.motivo)}${extra}</div>${r.estado === 'recusada' ? `<div class="sub" style="color:#b42318;font-weight:700">${souOficial() ? 'Recusada pelo M&E: fazer de novo' : 'Recusada pelo M&E'}</div>` : ''}</div></div>`; };
  const sec = (tit, rs, f) => rs.length ? `<h3 style="margin:10px 0 4px;font-size:15px">${tit} (${rs.length})</h3>${rs.map((r) => item(r, f ? f(r) : '')).join('')}` : '';
  // v213 (07/11/2026, Valdo: "Aqui deve estar apresentado por comunidade"): M&E, gestor, técnico e supervisor vêem cada estado
  // dividido por comunidade; cada comunidade é uma linha que abre ao tocar, com o número (124 por encaminhar a 07/11)
  const comDe = (r) => (S.areas.find((x) => x.id === r.area_id) || {}).comunidade || r.comunidade || '';
  const secCom = (k, tit, rs, f, cor = '') => {
    if (!rs.length) return '';
    const g = {}; for (const r of rs) (g[comDe(r)] ||= []).push(r);
    const coms = Object.keys(g).sort((x, y) => g[y].length - g[x].length || x.localeCompare(y));
    return `<h3 style="margin:10px 0 4px;font-size:15px">${tit} (${rs.length})</h3>` + coms.map((c) => linhaTar(`rc-${k}-${esc(c)}`, `<span class="sem-trad">${esc(c || '—')}</span>`, g[c].length, cor, g[c].map((r) => item(r, f ? f(r) : '', true)).join(''))).join('');
  };
  if (souOficial()) {
    const fazer = l.filter((r) => ['encaminhada', 'recusada'].includes(r.estado)), env = l.filter((r) => r.estado === 'enviada');
    if (!fazer.length && !env.length) return '<div class="cartao"><h2>Recontagens</h2><p>Sem recontagens para fazer.</p></div>';
    return `<div class="cartao" style="border-left:4px solid #6d4c41"><h2>📋 Recontagens</h2>${sec('Para fazer', fazer)}
      ${sec('Enviadas, à espera da validação do M&E', env, (r) => r.local ? ' · no telefone, por enviar' : '')}</div>`;
  }
  if (!veRecontagens()) return '';
  const por = l.filter((r) => r.estado === 'por_encaminhar'), val = l.filter((r) => r.estado === 'enviada'), curso = l.filter((r) => ['encaminhada', 'recusada'].includes(r.estado));
  const desde = new Date(Date.now() - 30 * 864e5).toISOString(), feitas = l.filter((r) => r.estado === 'validada' && (r.validada_em || '') >= desde);
  const botao = podePedirRec() ? '<button class="btn sec" onclick="ecraPedirVarias()">📋 Pedir recontagens das plantas</button>' : '';
  const ajuda = podePedirRec() ? `<p class="pequeno">${gereRecont() ? 'Escolha um ou mais campos no botão abaixo (ou abra o campo no Mapa ou em Campos). Cada queimada registada com plantas afectadas ou mortas também pede uma, de forma automática.' : 'Peça a recontagem no botão abaixo (ou na ficha do campo). O M&E encaminha o pedido a um oficial. Cada queimada registada com plantas afectadas ou mortas também pede uma, de forma automática.'}</p>` : '';
  const pedido = (r) => (r.pedido_por_nome ? ' · pedida por ' + esc(r.pedido_por_nome) : '');
  return `<div class="cartao" style="border-left:4px solid #6d4c41"><h2>📋 Recontagens das plantas</h2>
    ${!por.length && !val.length && !curso.length ? '<p>Sem recontagens em curso.</p>' : ''}
    ${secCom('por', gereRecont() ? 'Por encaminhar a um oficial' : 'À espera do M&E (por encaminhar)', por, pedido, gereRecont() ? 'a' : '')}
    ${secCom('cur', 'Com o oficial', curso, (r) => ' · ' + esc(r.oficial || '') + (r.oficial_entrou === false ? ' · ⚠️ ainda não entrou na app' : ''))}
    ${S.perfil.papel === 'me' ? secCom('val', 'Por validar', val, (r) => ' · ' + esc(r.oficial || ''), 'a') : secCom('val', 'Feitas, em validação pelo M&E', val)}
    ${secCom('fei', 'Validadas nos últimos 30 dias', feitas, (r) => ` · ${num(r.vivas)} vivas`)}
    ${ajuda}${botao}</div>`;
}
// contador no botão "Recontagens das plantas" do Hoje: o que espera por quem está a ver
function contaRecHoje() {
  const l = recontagens();
  if (S.perfil?.papel === 'me') return l.filter((r) => ['por_encaminhar', 'enviada'].includes(r.estado)).length;
  if (S.perfil?.papel === 'gestor') return l.filter((r) => r.estado === 'por_encaminhar').length;
  return l.filter((r) => ['por_encaminhar', 'encaminhada', 'recusada', 'enviada'].includes(r.estado)).length;
}
function ecraQueimada(id, r) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  const h = hojeISO();
  S.queimFoto = null; if (!r) LS.del('rascQueim');
  folha(`<h2>🔥 Queimada</h2>${r?.camara ? AVISO_CAMARA : ''}<p class="pequeno">${esc(a.produtor)} · ${esc(a.pr)} · ${esc(a.comunidade)}</p>
    <label>Data da queimada<input id="q-data" type="date" max="${h}" value="${h}"></label>
    <label>Plantas afectadas pelo fogo<input id="q-afect" type="number" inputmode="numeric" min="0" placeholder="${a.vivas > 0 ? 'de ' + num(a.vivas) + ' vivas' : ''}"></label>
    <label>Destas, plantas mortas<input id="q-mortas" type="number" inputmode="numeric" min="0"></label>
    <textarea id="q-obs" rows="2" placeholder="Observação (opcional): parte do campo atingida…"></textarea>
    ${campoFoto('q-foto', 'Fotografia da queimada (obrigatória)')}
    <img id="q-prev" alt="" style="display:none;width:100%;max-height:180px;object-fit:cover;border-radius:10px;margin-top:8px">
    <button class="btn" onclick="gravarQueimada('${esc(id)}')">Guardar</button><button class="btn sec" onclick="LS.del('rascQueim');abrirFicha('${esc(id)}')">Cancelar</button>`);
  if (r) { if (r.data) $('#q-data').value = r.data; if (r.obs) $('#q-obs').value = r.obs; if (r.afect != null) $('#q-afect').value = r.afect; if (r.mortas != null) $('#q-mortas').value = r.mortas; }
  const guardar = () => rascGuardar('rascQueim', { perfil: S.perfil?.id, area: id, camara: false, data: $('#q-data').value, obs: $('#q-obs').value, afect: $('#q-afect').value, mortas: $('#q-mortas').value });
  ['#q-data', '#q-obs', '#q-afect', '#q-mortas'].forEach((q) => $(q).addEventListener('input', guardar)); guardar();
  ligarFoto('q-foto', 'rascQueim', (foto) => { S.queimFoto = foto; const img = $('#q-prev'); if (foto) { img.src = URL.createObjectURL(foto); img.style.display = ''; } else img.style.display = 'none'; });
}
async function gravarQueimada(id) {
  const data = $('#q-data').value;
  if (!data || data > hojeISO()) { alert('Escolha a data da queimada (hoje ou antes).'); return; }
  const nAf = $('#q-afect').value === '' ? null : Math.round(+$('#q-afect').value), nMo = $('#q-mortas').value === '' ? null : Math.round(+$('#q-mortas').value);
  if (nAf == null) { alert('Escreva quantas plantas foram afectadas pelo fogo (0 se nenhuma).'); return; }
  if (nAf < 0 || (nMo != null && nMo < 0)) { alert('O número de plantas não pode ser negativo.'); return; }
  if (nMo != null && nMo > nAf) { alert('As plantas mortas não podem ser mais do que as afectadas.'); return; }
  const a0 = S.areas.find((x) => x.id === id), lim = a0 ? (a0.instaladas || a0.vivas || 0) : 0;
  if (lim && nAf > lim && !confirm(`O campo tem ${num(lim)} plantas na base e escreveu ${num(nAf)} afectadas. Gravar mesmo assim?`)) return;
  if (!S.queimFoto) { alert('Tire a fotografia da queimada.'); return; }
  const q = { id: crypto.randomUUID(), area_id: id, data, observacao: $('#q-obs').value.trim() || null, registada_por: S.perfil.id, local: true, lat: null, lon: null, precisao_m: null, plantas_afectadas: nAf, plantas_mortas: nMo };
  if (S.fix && Date.now() - S.fix.t < 60000) { q.lat = S.fix.coords.latitude; q.lon = S.fix.coords.longitude; q.precisao_m = Math.round(S.fix.coords.accuracy); }
  try { await FOTOS.guardar(q.id, S.queimFoto); } catch { S.fotosMem = { ...(S.fotosMem || {}), [q.id]: S.queimFoto }; }
  const f = queimadasLocais(); f.push(q); LS.set('filaQueim', f); LS.del('rascQueim');
  actSync(); aviso('Queimada registada.', 'ok'); abrirFicha(id); desenharMapa(); sincronizar(true);
}
async function removerQueimada(qid, areaId) {
  if (!confirm('Remover esta queimada (registo feito por engano)?')) return;
  const loc = queimadasLocais();
  if (loc.some((x) => x.id === qid)) { LS.set('filaQueim', loc.filter((x) => x.id !== qid)); try { await FOTOS.apagar(qid); } catch {} }
  else {
    if (!navigator.onLine) { aviso('Precisa de rede para remover uma queimada já enviada.', 'erro'); return; }
    const r = await sb.rpc('remover_queimada', { p_id: qid }); if (r.error) { aviso(r.error.message, 'erro'); return; }
    S.queimadas = (S.queimadas || []).filter((x) => x.id !== qid); LS.set('queimadas', S.queimadas);
  }
  actSync(); abrirFicha(areaId); desenharMapa();
}
async function enviarQueimadas() {
  for (const q of queimadasLocais()) {
    let foto = null; try { foto = await FOTOS.ler(q.id); } catch {} foto = foto || S.fotosMem?.[q.id] || null;
    const caminho = `${S.perfil.id}/queimada-${q.id}.jpg`;
    if (foto) { const up = await sb.storage.from('rega-fotos').upload(caminho, foto, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; marcarRecusa('filaQueim', q, erroFoto(up.error), 'rega-fotos'); continue; } }
    const r = await sb.rpc('gravar_queimada2', { p_id: q.id, p_area: q.area_id, p_data: q.data, p_obs: q.observacao, p_foto: foto ? caminho : null, p_lat: q.lat, p_lon: q.lon, p_precisao: q.precisao_m, p_afectadas: q.plantas_afectadas ?? null, p_mortas: q.plantas_mortas ?? null });
    if (r.error && erroPassageiro(r.error)) return r.error.message;
    if (r.error) { marcarRecusa('filaQueim', q, r.error, 'queimadas'); continue; }   // v302: fica no telefone, marcada
    { S.queimadas = [...(S.queimadas || []), { id: q.id, area_id: q.area_id, data: q.data, observacao: q.observacao, foto_path: foto ? caminho : null, registada_por: S.perfil.id, plantas_afectadas: q.plantas_afectadas ?? null, plantas_mortas: q.plantas_mortas ?? null }]; LS.set('queimadas', S.queimadas); }
    LS.set('filaQueim', queimadasLocais().filter((y) => y.id !== q.id));
    try { await FOTOS.apagar(q.id); } catch {}
  }
  return null;
}
// ---------- sugestões de melhoria e problemas da app (v86, 20/10/2026, Valdo) ----------
// "A app deve aprender com os constrangimentos encontrados no campo e propor melhorias": qualquer pessoa sugere (texto e
// fotografia ou captura do ecrã); a app junta o ecrã, a versão e o telefone. Os problemas técnicos (erros, câmara, GPS)
// ficam registados sozinhos. Tudo funciona sem rede. Só o gestor principal vê e avalia (Gestão); uma sugestão conta mesmo
// que apareça uma só vez (Valdo: "se for importante, por mais que apareça 1 vez, já vai valer").
const versaoApp = () => { try { return new URL(document.querySelector('script[src*="app.js"]').src).searchParams.get('v') || ''; } catch { return ''; } };
const ecraActual = () => { const e = document.querySelector('section.ecra.on')?.id || ''; const f = $('#folha')?.classList.contains('on') ? $('#folha-c h2')?.textContent || '' : ''; return (e.replace('e-', '') + (f ? ' › ' + f : '')).slice(0, 100); };
function problemaApp(tipo, mensagem, detalhe = null) {
  try {
    const l = LS.get('problemas', []), k = tipo + '|' + mensagem, agora = new Date().toISOString(), x = l.find((y) => y.k === k);
    if (x) { x.vezes++; x.ultima_em = agora; } else { if (l.length >= 30) return; l.push({ k, tipo, mensagem: String(mensagem).slice(0, 500), detalhe, ecra: ecraActual(), versao: versaoApp(), telefone: navigator.userAgent, vezes: 1, primeira_em: agora, ultima_em: agora }); }
    LS.set('problemas', l);
  } catch {}
}
window.addEventListener('error', (e) => { if (e?.message) problemaApp('erro', e.message, { ficheiro: (e.filename || '').split('/').pop(), linha: e.lineno, coluna: e.colno, pilha: String(e.error?.stack || '').slice(0, 600) }); });
window.addEventListener('unhandledrejection', (e) => { const m = e?.reason?.message || String(e?.reason || ''); if (m && !/Failed to fetch|NetworkError|Load failed/i.test(m)) problemaApp('erro', m, { pilha: String(e?.reason?.stack || '').slice(0, 600) }); });
// Estado da app junto da sugestão (v112, 26/10/2026): para perceber casos como "o polígono não aparece no meu telefone"
// sem ter de pedir mais informação a quem enviou.
function diagApp() {
  try {
    const comPol = S.areas.filter(temPoligono).length, a = S.fichaAberta ? S.areas.find((x) => x.id === S.fichaAberta) : null;
    return { papel: S.perfil?.papel, filtro: S.filtro, f_act: $('#f-act')?.value || '', ambito: $('#f-ambito')?.value || '', modo: S.modo || 'rega', percurso: !!S.modoPerc,
      areas: S.areas.length, com_poligono: comPol, visiveis: visiveis().length, ficha: a ? { id: a.id, poligono: temPoligono(a), lat: a.latitude != null, meu: meuCampo(a) } : null,
      pos: S.pos ? S.pos.map((v) => +v.toFixed(5)) : null, precisao: S.fix?.coords?.accuracy != null ? Math.round(S.fix.coords.accuracy) : null,
      instalada: matchMedia('(display-mode: standalone)').matches, online: navigator.onLine, sinc: LS.get('ultimaSync'), dados: LS.get('estadoEm') };
  } catch (e) { return { erro: String(e?.message || e) }; }
}
// Até 3 fotografias por sugestão (v130, 28/10/2026, Valdo: "A sugestão deve permitir enviar mais de 1 foto e 3 no máximo")
const MAX_FOTOS_SUG = 3;
function ecraSugestao() {
  S.sugCtx = { ecra: ecraActual(), area: S.fichaAberta && $('#folha')?.classList.contains('on') ? S.fichaAberta : null, diag: diagApp() }; S.sugFotos = [];
  folha(`<h2>💡 Sugerir uma melhoria</h2><p class="pequeno">Escreva o que pode melhorar na app ou o problema que encontrou no campo. Pode juntar até 3 fotografias ou capturas do ecrã.</p>
    <textarea id="sg-txt" rows="4" placeholder="Ex.: o que aconteceu, onde, e o que devia acontecer"></textarea>
    <div id="sg-fotos"></div><div id="sg-add">${campoFoto('sg-foto', 'Fotografias ou capturas do ecrã (opcional, até 3)')}</div>
    <button class="btn" onclick="gravarSugestao()">Enviar a sugestão</button><button class="btn sec" onclick="fecharFolha()">Cancelar</button>`);
  ligarFoto('sg-foto', null, async (foto) => { if (foto && S.sugFotos.length < MAX_FOTOS_SUG) S.sugFotos.push(foto); mostrarFotosSug(); });
  mostrarFotosSug();
}
function mostrarFotosSug() {
  const el = $('#sg-fotos'); if (!el) return; const n = S.sugFotos.length;
  if (S.sugUrls) S.sugUrls.forEach((u) => URL.revokeObjectURL(u));
  S.sugUrls = S.sugFotos.map((b) => URL.createObjectURL(b));
  el.innerHTML = n ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0">${S.sugUrls.map((u, i) => `<div style="position:relative"><img src="${u}" alt="" style="width:84px;height:84px;object-fit:cover;border-radius:8px;border:1px solid var(--linha,#ddd)">
      <button type="button" class="chip" style="position:absolute;top:2px;right:2px;padding:0 7px" onclick="tirarFotoSug(${i})" aria-label="Tirar">✕</button></div>`).join('')}</div>
    <p class="pequeno" style="color:var(--ok,#2e7d32)">✓ ${n} / ${MAX_FOTOS_SUG}</p>` : '';
  const add = $('#sg-add'); if (add) add.hidden = n >= MAX_FOTOS_SUG;
}
function tirarFotoSug(i) { S.sugFotos.splice(i, 1); mostrarFotosSug(); }
async function gravarSugestao() {
  const t = $('#sg-txt').value.trim(); if (t.length < 3) return alert('Escreva a sugestão.');
  const id = crypto.randomUUID(), fotos = (S.sugFotos || []).slice(0, MAX_FOTOS_SUG);
  for (let i = 0; i < fotos.length; i++) { const k = 'sug-' + id + (i ? '-' + (i + 1) : ''); try { await FOTOS.guardar(k, fotos[i]); } catch { (S.fotosMem ||= {})[k] = fotos[i]; } }
  const f = LS.get('filaSug', []); f.push({ id, texto: t, foto: fotos.length > 0, nfotos: fotos.length, ecra: S.sugCtx?.ecra || '', area_id: S.sugCtx?.area || null, versao: versaoApp(), telefone: navigator.userAgent, lingua: LS.get('lingua', 'pt'), em: new Date().toISOString(), diag: S.sugCtx?.diag || null });
  LS.set('filaSug', f); S.sugFotos = []; fecharFolha(); actSync(); aviso('Obrigado! A sugestão foi guardada.', 'ok'); sincronizar(true);
}
async function enviarSugestoes() {
  L: for (const g of LS.get('filaSug', [])) {
    const caminhos = [], nf = g.nfotos ?? (g.foto ? 1 : 0);
    for (let i = 0; i < nf; i++) {
      const k = 'sug-' + g.id + (i ? '-' + (i + 1) : ''); let foto = null;
      try { foto = await FOTOS.ler(k); } catch {} foto = foto || S.fotosMem?.[k] || null; if (!foto) continue;
      const cam = `${S.perfil.id}/${g.id}${i ? '-' + (i + 1) : ''}.jpg`;
      const up = await sb.storage.from('sugestoes-fotos').upload(cam, foto, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; marcarRecusa('filaSug', g, erroFoto(up.error), 'sugestoes-fotos'); continue L; }
      caminhos.push(cam);
    }
    const args = { p_id: g.id, p_texto: g.texto, p_foto: caminhos[0] || null, p_ecra: g.ecra, p_area: g.area_id, p_versao: g.versao, p_telefone: g.telefone, p_lingua: g.lingua, p_em: g.em, p_diag: g.diag || null };
    const r = caminhos.length > 1 ? await sb.rpc('enviar_sugestao3', { ...args, p_fotos_extra: caminhos.slice(1) }) : await sb.rpc('enviar_sugestao2', args);
    if (r.error && erroPassageiro(r.error)) return r.error.message;
    if (r.error) { marcarRecusa('filaSug', g, r.error, 'sugestoes'); continue; }
    LS.set('filaSug', LS.get('filaSug', []).filter((y) => y.id !== g.id));
    for (let i = 0; i < MAX_FOTOS_SUG; i++) { const k = 'sug-' + g.id + (i ? '-' + (i + 1) : ''); try { await FOTOS.apagar(k); } catch {} if (S.fotosMem) delete S.fotosMem[k]; }
  }
  const sp = LS.get('filaSugProx', []);                 // registo das sugestões do próximo campo (v100)
  if (sp.length) { const r = await sb.rpc('registar_sugestoes_proximo', { p_lista: sp }); if (!r.error) LS.set('filaSugProx', LS.get('filaSugProx', []).filter((x) => !sp.some((y) => y.id === x.id))); }
  await enviarProblemas();
  return null;
}
async function enviarProblemas() {
  const p = LS.get('problemas', []);
  if (p.length) { const r = await sb.rpc('registar_problemas', { p_lista: p.map(({ k, ...x }) => x) }); if (!r.error) LS.set('problemas', LS.get('problemas', []).filter((x) => !p.some((y) => y.k === x.k && y.vezes === x.vezes))); }
}
// ---------- Registos por enviar (passo B do ponto 1, cópia de teste, 10/11/2026) ----------
// O activista vê o que o servidor recusou, em palavras simples. Não há «Apagar»: um registo nunca se deita fora no telefone
// (decisão do Valdo, 10/11/2026); resolve-se no servidor e a app volta a enviar sozinha.
function explicaRecusa(r) {
  const c = r.codigo || '';
  if (c === '23514') return 'O servidor não aceitou um dos valores deste registo (por exemplo, um tipo de constrangimento novo).';
  if (c === '23503') return 'Falta no servidor um dado ligado a este registo (o campo ou a equipa).';
  if (c === '42501') return 'O servidor não deixou gravar este registo com esta conta.';
  if (c.startsWith('22')) return 'Um dos valores deste registo tem um formato que o servidor não aceita.';
  return 'O servidor não aceitou este registo.';
}
const NOMES_FILA = { fila: 'Rega', filaJ: 'Início do dia', filaChuva: 'Chuva', filaAct: 'Cava-roda e mulching', filaPlt: 'Plantio', filaMudas: 'Chegada das mudas',
  filaQueim: 'Queimada', filaAcomp: 'Acompanhamento', filaMorb: 'Inventário de plantas mórbidas', filaSug: 'Sugestão', filaMan: 'Manutenção', filaCoq: 'Coqueiro',
  filaMed: 'Medição com a vara', filaExp: 'Avaliação da área de expansão', filaEvid: 'Trabalho na área de expansão', filaRecG: 'Recontagem (pedido ou validação)', filaRec: 'Recontagem das plantas', filaMon: 'Monitoria' };
function linhaRecusado({ fila, x }) {
  const r = x._recusa, a = x.area_id ? (S.areas || []).find((y) => y.id === x.area_id) : null;
  const tipo = NOMES_FILA[fila] || 'Alteração';
  const quem = a ? a.produtor : (x.produtor || x.comunidade || '');
  const sub = [a?.pr || '', x.data ? fmtData(x.data) : ''].filter(Boolean).join(' · ');
  return `<div class="item" style="border-left:4px solid #b42318;display:block">
    <div class="nome"><span>${tipo}</span>${quem ? ` · <span class="sem-trad">${esc(quem)}</span>` : ''}</div>
    <div class="sub"><span class="sem-trad">${esc(sub)}</span>${fila === 'fila' && x.plantas_regadas != null ? ` · <span>${esc(String(x.plantas_regadas))} plantas</span>` : ''}${fila === 'filaAlt' ? ` · <span class="sem-trad">${esc(x.tipo || '')}</span>` : ''}</div>
    <p style="margin:6px 0 2px">${explicaRecusa(r)}</p>
    <p class="pequeno" style="margin:0"><span>Mensagem do servidor</span>: <span class="sem-trad">${esc(r.msg)}${r.codigo ? ' (' + esc(r.codigo) + ')' : ''}</span></p>
    <p class="pequeno" style="margin:0"><span>Tentativas</span>: <b class="sem-trad">${r.tentativas}</b> · <span>Desde</span> <span class="sem-trad">${esc(fmtDataHora(r.desde))}</span></p>
  </div>`;
}
function ecraPorEnviar() {
  const rec = recusados(), outros = FILAS_RECUSA.reduce((s, f) => s + (LS.get(f, []) || []).filter((x) => x && !x._recusa).length, 0);
  folha(`<h2>📤 <span>Registos por enviar</span></h2>
    <p class="pequeno">Estes registos estão guardados neste telefone. A app envia-os sozinha quando houver rede.</p>
    <div id="pe-lista">${rec.length ? `<h3 style="color:#b42318"><span>Recusados pelo servidor</span> (<span class="sem-trad">${rec.length}</span>)</h3>${rec.map(linhaRecusado).join('')}
      <div class="msg erro">Não apague nada nem saia da conta. Mostre este ecrã ao técnico ou ao supervisor: o problema resolve-se no servidor e a app volta a enviar sozinha.</div>` : '<div class="msg ok">Todos os registos foram enviados.</div>'}
    ${outros ? `<p class="pequeno"><span>Outros registos por enviar</span>: <b class="sem-trad">${outros}</b></p>` : ''}</div>
    <button class="btn" id="pe-tentar" onclick="tentarDeNovo()">🔄 <span>Tentar de novo agora</span></button>`);
}
async function tentarDeNovo() {
  const b = $('#pe-tentar'); if (b) b.disabled = true;
  await sincronizar(true);
  if ($('#pe-lista')) { ecraPorEnviar(); if (recusados().length) aviso('Ainda há registos recusados. A app volta a tentar em cada envio.', 'erro'); }
}
// Gestão › sugestões e problemas: só o gestor principal
const ESTADOS_SUG = { nova: 'Nova', aprovada: 'Aprovada', recusada: 'Recusada', feita: 'Feita' };
// Sem rede (v112, 26/10/2026, Valdo: "as respostas às solicitações de melhoria devem também funcionar offline"): a lista fica
// no telefone (rega.sugGest) e as avaliações vão para a fila (filaAlt, tipo 'aval_sug'), enviadas quando houver rede.
function aplicarAvalPendentes() {
  for (const x of LS.get('filaAlt', []).filter((y) => y.tipo === 'aval_sug')) { const g = S.sug?.sugestoes.find((y) => y.id === x.sug_id); if (g) { g.estado = x.estado; g.nota = x.nota; g.pendente = true; } }
}
async function cartaoSugestoes() {
  const el = $('#g-sug'); if (!el) return;
  const g = LS.get('sugGest');
  if (g && !S.sug) { S.sug = g.dados; S.sugEm = g.em; aplicarAvalPendentes(); desenharSugestoes(); }
  const r = navigator.onLine ? await sb.rpc('sugestoes_lista') : { error: { message: 'Failed to fetch' } };
  if (r.error) {
    if (S.sug) { S.sugSemRede = true; desenharSugestoes(); return; }
    el.innerHTML = `<h2>💡 Sugestões e problemas</h2><p class="pequeno">${esc(semRede(r.error) ? 'Sem rede. A lista aparece quando houver rede; depois fica guardada no telefone.' : r.error.message)}</p>`; return;
  }
  S.sug = r.data; S.sugEm = new Date().toISOString(); S.sugSemRede = false; LS.set('sugGest', { dados: r.data, em: S.sugEm }); aplicarAvalPendentes(); desenharSugestoes();
}
function desenharSugestoes(filtro = S.sugFiltro || 'nova') {
  S.sugFiltro = filtro; const el = $('#g-sug'); if (!el || !S.sug) return;
  const lista = S.sug.sugestoes.filter((x) => filtro === 'todas' || x.estado === filtro), n = (e) => S.sug.sugestoes.filter((x) => x.estado === e).length;
  numGac('sug', n('nova'));
  el.innerHTML = `<h2>💡 Sugestões e problemas</h2>${S.sugSemRede ? `<p class="pequeno"><span>Sem rede: lista guardada no telefone</span> (${fmtData(S.sugEm)} ${fmtHora(S.sugEm)}). <span>As respostas são enviadas quando houver rede.</span></p>` : ''}
    <div class="chips">${['nova', 'aprovada', 'feita', 'recusada', 'todas'].map((e) => `<button class="chip${e === filtro ? ' on' : ''}" onclick="desenharSugestoes('${e}')">${e === 'todas' ? 'Todas' : ESTADOS_SUG[e]} (${e === 'todas' ? S.sug.sugestoes.length : n(e)})</button>`).join('')}</div>
    ${lista.map((x) => `<div style="padding:8px 0;border-bottom:1px solid var(--linha,#e5e5e5)">
      <div class="pequeno">${fmtData(x.criada_em)} ${fmtHora(x.criada_em)} · ${esc(x.quem || '')} (${esc(FUNCOES[x.papel]?.nome || x.papel || '')}) · ${esc(x.ecra || '')}${x.area_id ? ' · ' + esc(x.area_id) : ''} · v${esc(x.versao || '?')}</div>
      <div style="white-space:pre-wrap;margin:4px 0" class="sem-trad">${esc(x.texto)}</div>
      ${x.nota ? `<div class="pequeno"><span>Resposta</span>: <span class="sem-trad" style="white-space:pre-wrap">${esc(x.nota)}</span>${x.pendente ? ' · <span>por enviar</span>' : ''}</div>` : x.pendente ? '<div class="pequeno">Por enviar.</div>' : ''}
      ${x.diag ? `<details class="pequeno"><summary>Estado da app</summary><pre style="white-space:pre-wrap;font-size:11px" class="sem-trad">${esc(JSON.stringify(x.diag, null, 1))}</pre></details>` : ''}
      <div class="chips">${[x.foto_path, ...(x.fotos_extra || [])].filter(Boolean).map((fp, i, l) => `<button class="chip" onclick="verFoto('sugestoes-fotos', '${esc(fp)}', '${esc(x.quem || '')}')">📷 ${l.length > 1 ? i + 1 : 'Fotografia'}</button>`).join('')}
        ${['aprovada', 'recusada', 'feita', 'nova'].filter((e) => e !== x.estado).map((e) => `<button class="chip" onclick="avaliarSugestao('${x.id}','${e}')">${ESTADOS_SUG[e]}</button>`).join('')}</div></div>`).join('') || '<p class="pequeno">Nenhuma.</p>'}
    <h3 style="font-size:14px;margin:14px 0 4px">Problemas técnicos registados pela app (30 dias)</h3>
    ${S.sug.problemas.map((p) => `<div style="padding:6px 0;border-bottom:1px solid var(--linha,#e5e5e5)"><div><b>${esc(p.tipo)}</b> · ${esc(p.mensagem || '')}</div>
      <div class="pequeno">${p.vezes}× · ${p.pessoas} pessoa(s): ${esc(p.quem || '')} · último ${fmtData(p.ultima_em)} ${fmtHora(p.ultima_em)} · ${esc(p.ecra || '')}</div></div>`).join('') || '<p class="pequeno">Nenhum.</p>'}`;
}
const TIT_AVAL = { feita: 'Marcar como feita', aprovada: 'Aprovar', recusada: 'Recusar' };
async function avaliarSugestao(id, estado, nota = null) {
  // Feita, aprovada ou recusada: mensagem para quem enviou, que a vê no Hoje (feita desde v95; aprovada e recusada desde v112)
  if (estado !== 'nova' && nota === null) {
    const x = S.sug.sugestoes.find((y) => y.id === id) || {};
    return folha(`<h2>${TIT_AVAL[estado]}</h2><p class="pequeno sem-trad">«${esc((x.texto || '').slice(0, 160))}»</p>
      <p class="pequeno"><span class="sem-trad">${esc(x.quem || '')}</span> <span>vai ver a resposta no Hoje.</span></p>
      <label>Mensagem para quem enviou${estado === 'recusada' ? '' : ' (opcional)'}<textarea id="sf-nota" rows="3" placeholder="${estado === 'recusada' ? 'Porque não se faz e o que fazer em vez disso' : 'Ex.: já aparece na procura de campos'}">${esc(x.nota || '')}</textarea></label>
      <button class="btn" onclick="avaliarSugestao('${esc(id)}', '${estado}', $('#sf-nota').value)">${TIT_AVAL[estado]}</button>
      <button class="btn sec" onclick="fecharFolha()">Cancelar</button>`);
  }
  if (estado === 'recusada' && !String(nota || '').trim()) return alert('Escreva a resposta para quem enviou.');
  nota = String(nota || '').trim() || null;
  const x = S.sug.sugestoes.find((y) => y.id === id);
  const guardarNaFila = () => {
    const f = LS.get('filaAlt', []).filter((y) => !(y.tipo === 'aval_sug' && y.sug_id === id));
    f.push({ id: crypto.randomUUID(), tipo: 'aval_sug', sug_id: id, estado, nota }); LS.set('filaAlt', f); actSync();
    if (x) { x.estado = estado; x.nota = nota; x.pendente = true; }
    aviso('Sem rede: a resposta fica no telefone e é enviada quando houver rede.', 'info');
  };
  if (!navigator.onLine) guardarNaFila();
  else {
    const r = await sb.rpc('avaliar_sugestao', { p_id: id, p_estado: estado, p_nota: nota });
    if (r.error && semRede(r.error)) guardarNaFila();
    else if (r.error) return aviso(r.error.message, 'erro');
    else if (x) { x.estado = estado; x.nota = nota; x.pendente = false; }
  }
  if (S.sug) LS.set('sugGest', { dados: S.sug, em: S.sugEm || new Date().toISOString() });
  fecharFolha(); desenharSugestoes();
}

// ---------- chuva (12/10/2026, Valdo; sugestão do Albino) ----------
// O activista lê o pluviómetro da comunidade e regista os milímetros. Funciona sem rede (fila "filaChuva").
// Técnico, supervisor e gestor registam chuva só em teste (13/10/2026, Valdo): não conta no painel.
const chuvaTeste = () => S.perfil?.papel !== 'activista';
// A comunidade da chuva é a do sítio onde a pessoa está (16/10/2026, Valdo: em Quitunda não pode registar outra comunidade).
// A app lê o GPS e escolhe a comunidade do campo activo mais perto (todos os campos, guardados no telefone: funciona sem rede).
// Nas comunidades com bairros (Palma) a pessoa escolhe o bairro dessa comunidade; começa no bairro do campo mais perto.
const CHUVA_MAX_M = 3000;          // mais longe do que isto de qualquer campo: não deixa registar (antes da v219)
// v219 (08/11/2026, Valdo: "O registo da chuva é feito junto ao pluviómetro com evidência de foto mostrando a marca de água"):
// a app procura o pluviómetro mais perto (os 20 do sistema de chuva da JFS, guardados no telefone) e só deixa registar a 50 m dele.
const PLUV_MAX_M = 50;
function pluvMaisPerto(pos) {
  let p0 = null, d0 = Infinity;
  for (const p of S.pluvs || []) { const m = metros(pos, [p.lat, p.lon]); if (m < d0) { d0 = m; p0 = p; } }
  return p0 ? { p: p0, dist: d0 } : null;
}
const pontosChuva = () => (S.pontosCom?.length ? S.pontosCom : S.areas.filter((a) => a.latitude != null && a.longitude != null).map((a) => [a.comunidade, a.zona, a.latitude, a.longitude]));
function localDaChuva(pos) {
  const pts = pontosChuva(); let p0 = null, d0 = Infinity;
  for (const p of pts) { const m = metros(pos, [p[2], p[3]]); if (m < d0) { d0 = m; p0 = p; } }
  if (!p0) return null;
  const com = p0[0], zs = zonasDe(com); let zona = null, dz = Infinity;
  if (zs.length) for (const p of pts) if (p[0] === com && p[1] && zs.includes(p[1])) { const m = metros(pos, [p[2], p[3]]); if (m < dz) { dz = m; zona = p[1]; } }
  return { com, dist: d0, zona };
}
// locais de leitura: a comunidade onde a pessoa está, ou os bairros dessa comunidade (Palma; 14/10/2026, Nuro)
function locaisChuva(com) { const zs = zonasDe(com); return zs.length ? zs.map((z) => ({ com, zona: z })) : [{ com, zona: null }]; }
const nomeLocal = (com, zona) => zona ? `${com} › ${zona}` : com;
function textoChuvaHoje() {
  const h = hojeISO(), g = LS.get('chuvaFeita', {}) || {}, v = Object.entries(g).filter(([k]) => k.startsWith(h + '|'));
  return v.length ? v.map(([k, mm]) => `${num(mm)} mm (${esc(k.split('|').slice(1).join('|'))})`).join(', ') : '—';
}
// linha da chuva no Hoje: depois de registada mostra "✓ Registado" em vez de pedir outra vez (14/10/2026, Nuro)
// v279 (29/11/2026, Valdo: «Se as chuvas virão do NAVUNA, isto também deve sair»): a chuva deixa de se registar na app (vem do NAVUNA);
// os registos antigos ficam no painel. Os registos que ainda estão no telefone continuam a ser enviados.
const CHUVA_APP = false;
function linhaChuva(rotulo) {
  if (!CHUVA_APP) return '';
  const h = hojeISO(), feita = Object.keys(LS.get('chuvaFeita', {}) || {}).some((k) => k.startsWith(h + '|'));
  return feita
    ? `<div class="lin"><span>${rotulo}</span><b><span style="color:var(--ok,#2e7d32)">✓ Registado</span> ${textoChuvaHoje()}</b></div>
       <p class="pequeno" style="margin:2px 0 6px;text-align:right"><button class="chip" onclick="ecraChuva()">Corrigir</button></p>`
    : `<div class="lin"><span>${rotulo}</span><b>— <button class="chip" onclick="ecraChuva()">Registar</button></b></div>`;
}
// ---------- fotografia e rascunhos (14/10/2026, Nuro) ----------
// Em telefones com pouca memória, o Android fecha o Chrome quando a câmara abre e o formulário perdia-se.
// O formulário fica guardado no telefone enquanto se preenche e volta a abrir; e há a opção de escolher a
// fotografia da galeria (tirada antes com a câmara do telefone).
const RASC_MAX = 3 * 3600e3;
const rascLer = (k) => { const r = LS.get(k); return r && Date.now() - (r.ts || 0) < RASC_MAX ? r : null; };
const rascGuardar = (k, v) => LS.set(k, { ...(LS.get(k) || {}), ...v, ts: Date.now() });
function campoFoto(id, rotulo) {
  return `<label>${rotulo}</label><div class="foto-esc" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px">
    <button type="button" class="chip" id="${id}-cambtn">📷 Tirar fotografia</button><label class="chip" for="${id}">🖼️ Escolher da galeria</label>
    <input id="${id}-cam" type="file" accept="image/*" capture="environment" hidden><input id="${id}" type="file" accept="image/*" hidden></div>`;
}
// Câmara dentro da app (14/10/2026, Nuro): com a câmara do sistema o Android fechava o Chrome ao guardar a foto.
// Aqui a imagem vem do vídeo da câmara, sem sair da página. Se o telefone não deixar, usa a câmara do sistema.
// Botão "🔄 Virar a câmara" (v76, 19/10/2026, Valdo): para selfies, p. ex. a fotografia no campo da recontagem, onde têm de
// aparecer o produtor e o oficial. Com a câmara da frente o ecrã mostra a imagem como num espelho; a fotografia fica direita.
async function camaraNaApp(aoFoto, semCam) {
  if (!navigator.mediaDevices?.getUserMedia) return false;
  let lado = 'environment', stream;
  const abrirCam = (l) => navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: l }, width: { ideal: 1600 }, height: { ideal: 1200 } }, audio: false });
  try { stream = await abrirCam(lado); }
  catch (e) {
    problemaApp('camara', `Câmara dentro da app não abriu: ${e?.name || ''}`, { msg: e?.message });
    if (e && e.name === 'NotAllowedError') { if (!S.ajudaCamVista) { S.ajudaCamVista = true; ajudaCamara(semCam); return true; } }
    return false;                                       // câmara do telefone (não precisa da autorização do Chrome)
  }
  const ov = document.createElement('div'); ov.id = 'cam-ov';
  ov.style.cssText = 'position:fixed;inset:0;background:#000;z-index:9999;display:flex;flex-direction:column';
  ov.innerHTML = `<video autoplay playsinline muted style="flex:1;min-height:0;width:100%;object-fit:contain;background:#000"></video>
    <div style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:14px 16px calc(14px + env(safe-area-inset-bottom));background:#000">
      <button type="button" id="cam-ok" style="width:auto;min-width:180px;margin:0;padding:16px 28px;border-radius:40px;border:4px solid #9be29b;background:#fff;color:#111;font-size:20px;font-weight:700">📷 Tirar</button>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
      <button type="button" id="cam-x" style="width:auto;margin:0;padding:8px 14px;border-radius:10px;border:1px solid #555;background:#222;color:#bbb;font-size:14px">Cancelar</button><button type="button" id="cam-virar" style="width:auto;margin:0;padding:8px 14px;border-radius:10px;border:1px solid #555;background:#222;color:#bbb;font-size:14px">🔄 Virar a câmara</button></div></div>`;
  document.body.appendChild(ov);
  const v = ov.querySelector('video'); v.srcObject = stream;
  const espelho = () => { v.style.transform = lado === 'user' ? 'scaleX(-1)' : ''; };
  const fechar = () => { stream.getTracks().forEach((t) => t.stop()); ov.remove(); };
  ov.querySelector('#cam-x').onclick = fechar;
  // Virar (v112, 26/10/2026, Razaque: no telefone dele continuava a câmara de trás): alguns telefones ignoram o pedido
  // "câmara da frente" quando é só uma preferência. Tenta "exact" e, se a câmara não mudou, passa para outra câmara da lista.
  const idDe = (st) => { try { return st.getVideoTracks()[0].getSettings().deviceId || ''; } catch { return ''; } };
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  ov.querySelector('#cam-virar').onclick = async () => {
    const novo = lado === 'user' ? 'environment' : 'user', antes = idDe(stream);
    stream.getTracks().forEach((t) => t.stop()); await espera(250);
    const tenta = async (c) => { try { return await navigator.mediaDevices.getUserMedia({ video: c, audio: false }); } catch { return null; } };
    let st = await tenta({ facingMode: { exact: novo }, width: { ideal: 1600 }, height: { ideal: 1200 } });
    if (!st || (antes && idDe(st) === antes)) {
      if (st) { st.getTracks().forEach((t) => t.stop()); await espera(250); st = null; }
      let cams = []; try { cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); } catch {}
      const pal = novo === 'user' ? /front|frente|user|facing front|selfie/i : /back|tr[aá]s|rear|environment|facing back/i;
      const ordem = [...cams.filter((d) => d.deviceId !== antes && pal.test(d.label)), ...cams.filter((d) => d.deviceId !== antes && !pal.test(d.label))];
      for (const d of ordem) { st = await tenta({ deviceId: { exact: d.deviceId }, width: { ideal: 1600 }, height: { ideal: 1200 } }); if (st) break; await espera(150); }
    }
    if (st) { stream = st; lado = novo; }
    else { try { stream = await abrirCam(lado); } catch { fechar(); return aviso('Não foi possível abrir a câmara. Use «Escolher da galeria».', 'erro'); }
      let nCam = null; try { nCam = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').length; } catch {}
      problemaApp('camara', 'Virar a câmara não funcionou', { cameras: nCam, para: novo });
      // v199 (02/11/2026): em vez de tentar de novo (Ibraimo tocou 43 vezes), oferece a câmara do telefone, que tem o seu botão de virar
      falhaVirar(); }
    v.srcObject = stream; espelho();
  };
  const falhaVirar = () => {
    const b = ov.querySelector('#cam-virar'); if (!b) return;
    b.id = 'cam-sis'; b.textContent = '📱 Abrir a câmara do telefone';
    const n = document.createElement('div'); n.id = 'cam-nota';
    n.style.cssText = 'color:#ffd27a;font-size:13px;text-align:center;max-width:340px';
    n.textContent = 'Este telefone não deixa virar a câmara dentro da app. Para a câmara da frente, abra a câmara do telefone e vire-a lá.';
    b.parentNode.parentNode.insertBefore(n, b.parentNode);
    b.onclick = () => { fechar(); if (semCam) semCam(); else aviso('Use «Escolher da galeria».', 'erro'); };
  };
  try { const n = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').length; if (n === 1) ov.querySelector('#cam-virar').style.display = 'none'; } catch {}
  ov.querySelector('#cam-ok').onclick = () => {
    if (!v.videoWidth) return;
    const k = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    fechar(); c.toBlob((b) => aoFoto(b), 'image/jpeg', 0.85);
  };
  return true;
}
function ligarFoto(id, rasc, aoLer) {
  // v202 (04/11/2026, erro registado no telefone do Gelson): se o ecrã da fotografia já fechou quando a fotografia chega, não a usa (antes dava erro)
  const lerFoto = async (b, meta) => {
    if (!document.getElementById(id)) return aviso('O ecrã da fotografia já fechou. Abra-o outra vez e tire a fotografia.', 'erro');
    try { await aoLer(await reduzirFoto(b), meta); } catch { try { aoLer(null); } catch {} aviso('Não foi possível ler a fotografia. Tire outra.', 'erro'); }
  };
  const abrir = () => { if (rasc) rascGuardar(rasc, { camara: true }); };
  document.querySelectorAll(`label[for="${id}"]`).forEach((l) => l.addEventListener('click', abrir));
  $(`#${id}-cambtn`).onclick = async () => {
    const doSistema = () => { abrir(); $(`#${id}-cam`)?.click(); };   // câmara do telefone
    const ok = await camaraNaApp(async (b) => { if (!b) return aviso('Não foi possível ler a fotografia. Tire outra.', 'erro');
      await lerFoto(b, { origem: 'camara_app', tirada: localISO(Date.now()), fonte: 'agora' }); }, doSistema);
    if (!ok) doSistema();                                         // sem câmara na página: câmara do sistema
  };
  for (const i of [$(`#${id}-cam`), $(`#${id}`)]) i.onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;   // limpar: deixa escolher a mesma imagem outra vez
    if (rasc) rascGuardar(rasc, { camara: false });
    // v198: a data da fotografia lê-se do ficheiro original (EXIF) antes de ser reduzida (a redução apaga o EXIF)
    let meta = null;
    try { const ex = await dataExif(f); meta = { origem: i.id.endsWith('-cam') ? 'camara_tel' : 'galeria', tirada: ex || (f.lastModified ? localISO(f.lastModified) : null), fonte: ex ? 'exif' : 'ficheiro' }; } catch {}
    await lerFoto(f, meta);
  };
}
// ---------- v198 (02/11/2026, Valdo): origem e data das fotografias da rega + carimbo na fotografia ----------
const localISO = (ms) => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Africa/Maputo' }).replace(' ', 'T');
const fmtTirada = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}` : '?');
const ORIGEM_FOTO = { camara_app: 'câmara da app', camara_tel: 'câmara do telefone', galeria: 'galeria' };
// data em que a fotografia foi tirada, do EXIF do JPEG (DateTimeOriginal, senão DateTimeDigitized, senão DateTime); null sem EXIF
async function dataExif(f) {
  if (!f || !/jpe?g/i.test(f.type || '') && !/\.jpe?g$/i.test(f.name || '')) return null;
  const v = new DataView(await f.slice(0, 262144).arrayBuffer());
  if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return null;
  let p = 2;
  while (p + 4 <= v.byteLength) {
    const m = v.getUint16(p), len = v.getUint16(p + 2);
    if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA) return null;
    if (m === 0xFFE1 && p + 10 <= v.byteLength && v.getUint32(p + 4) === 0x45786966) {     // "Exif"
      const t = p + 10; if (t + 8 > v.byteLength) return null;
      const le = v.getUint16(t) === 0x4949, u16 = (o) => v.getUint16(t + o, le), u32 = (o) => v.getUint32(t + o, le);
      const txt = (o) => { let r = ''; for (let k = 0; k < 19 && t + o + k < v.byteLength; k++) r += String.fromCharCode(v.getUint8(t + o + k)); return r; };
      const ler = (ifd, tags) => { const out = {}; if (t + ifd + 2 > v.byteLength) return out; const n = u16(ifd);
        for (let k = 0; k < n; k++) { const e = ifd + 2 + k * 12; if (t + e + 12 > v.byteLength) break; const tag = u16(e); if (tags.includes(tag)) out[tag] = u32(e + 8); }
        return out; };
      const ifd0 = ler(u32(4), [0x0132, 0x8769]);
      const exif = ifd0[0x8769] ? ler(ifd0[0x8769], [0x9003, 0x9004]) : {};
      for (const o of [exif[0x9003], exif[0x9004], ifd0[0x0132]]) {
        if (o == null) continue; const d = txt(o);
        const r = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(d);
        if (r && r[1] !== '0000') return `${r[1]}-${r[2]}-${r[3]}T${r[4]}:${r[5]}:${r[6]}`;
      }
      return null;
    }
    p += 2 + len;
  }
  return null;
}
// carimbo em baixo da fotografia: data e hora, origem e GPS (o texto fica na imagem que vai para o servidor)
async function carimbarFoto(foto, meta, pos) {   // v329: pos = posição lida pelo ecrã ({lat, lon, prec}), quando o GPS do mapa não tem leitura recente
  let img;
  try { img = await createImageBitmap(foto); }
  catch { img = await new Promise((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = falha; i.src = URL.createObjectURL(foto); }); }
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const agora = localISO(Date.now()), o = meta?.origem;
  const l1 = o === 'galeria' ? `Galeria · fotografia de ${meta.tirada ? fmtTirada(meta.tirada) : 'data desconhecida'} · posta a ${fmtTirada(agora)}`
    : `${fmtTirada(o === 'camara_tel' && meta.tirada ? meta.tirada : agora)} · ${ORIGEM_FOTO[o] || 'fotografia'}`;
  const fx = S.fix && Date.now() - S.fix.t < 120000 ? S.fix.coords : pos ? { latitude: +pos.lat, longitude: +pos.lon, accuracy: +pos.prec || 0 } : null;
  const l2 = fx ? `GPS ${fx.latitude.toFixed(5)}, ${fx.longitude.toFixed(5)} ±${Math.round(fx.accuracy || 0)} m` : 'GPS: sem leitura';
  const fs = Math.max(12, Math.round(c.width / 38)), h = Math.round(fs * 2.9);
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, c.height - h, c.width, h);
  g.fillStyle = '#fff'; g.font = `${fs}px sans-serif`; g.textBaseline = 'middle';
  g.fillText(l1, Math.round(fs * 0.5), c.height - h + Math.round(fs * 0.95), c.width - fs);
  g.fillText(l2, Math.round(fs * 0.5), c.height - h + Math.round(fs * 2.05), c.width - fs);
  return await new Promise((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error('foto'))), 'image/jpeg', 0.6));
}
const AVISO_CAMARA = '<div class="msg info">O telefone fechou a app ao abrir a câmara. Os dados foram recuperados. Se voltar a acontecer, tire a fotografia com a câmara do telefone e use «Escolher da galeria».</div>';
// primeiro o GPS: só depois se sabe o pluviómetro (v219)
async function ecraChuva(r) {
  const fechar = `<button class="btn sec" onclick="LS.del('rascChuva');fecharFolha()">Cancelar</button>`;
  if (!(S.pluvs || []).length) return folha(`<h2>Chuva</h2><div class="msg erro">Os pluviómetros ainda não estão no telefone. Abra a app com rede uma vez e tente de novo.</div>${fechar}`);
  folha(FOLHA_GPS('A confirmar que está junto de um pluviómetro.') + `<p id="c-gps" hidden></p>${fechar}`);
  let c;
  try { c = await lerGPSBom(25, 20000, (k) => (pluvMaisPerto([k.latitude, k.longitude])?.dist ?? Infinity) <= PLUV_MAX_M); }
  catch (e) { if (!$('#c-gps')) return; return folha(`<h2>Chuva</h2><div class="msg erro">${esc(e.message)}</div><p class="pequeno">A chuva só se regista junto ao pluviómetro: a app usa o GPS para saber em que pluviómetro está.</p>
    <button class="btn" onclick="ecraChuva()">Tentar de novo</button>${fechar}`); }
  if (!$('#c-gps')) return;                             // cancelou enquanto lia o GPS
  const pos = [c.latitude, c.longitude], pp = pluvMaisPerto(pos), prec = c.accuracy != null ? Math.round(c.accuracy) : null;
  if (!pp) return folha(`<h2>Chuva</h2><div class="msg erro">Os pluviómetros ainda não estão no telefone. Abra a app com rede uma vez e tente de novo.</div>${fechar}`);
  const pl = pp.p, dm = Math.round(pp.dist);
  if (pp.dist > PLUV_MAX_M) return folha(`<h2>Chuva</h2><div class="msg erro"><span>Está a</span> <b class="sem-trad">${dm >= 1000 ? num(Math.round(dm / 100) / 10) + ' km' : num(dm) + ' m'}</b> <span>do pluviómetro mais perto:</span> <b class="sem-trad">${esc(pl.nome)}</b>.
      <br><span>A chuva regista-se junto ao pluviómetro, a menos de 50 m.</span>${dicaGpsFraco({ precisao: prec || 0 })}</div>
    <button class="btn" onclick="ecraChuva()">Tentar de novo</button>
    <button class="btn sec" onclick="navegarPonto(${pl.lat}, ${pl.lon}, ${esc(JSON.stringify('Pluviómetro ' + pl.nome))}, ${esc(JSON.stringify(pl.id))})">🧭 Navegar até ao pluviómetro</button>${fechar}`);
  S.chuvaPos = { lat: c.latitude, lon: c.longitude, precisao: prec };
  const locais = [{ com: pl.comunidade, zona: pl.zona || null, pluv: pl.id, nome: pl.nome }], h = hojeISO(), ontem = new Date(Date.now() - 864e5).toLocaleDateString('sv-SE');
  const agora = new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  const feito = (LS.get('chuvaFeita', {}) || {})[h + '|' + nomeLocal(pl.comunidade, pl.zona)];
  S.chuvaFoto = null; if (!r) LS.del('rascChuva');
  folha(`<h2>Chuva</h2>${r?.camara ? AVISO_CAMARA : ''}${chuvaTeste() ? '<div class="msg info">Registo de teste: não conta no painel.</div>' : ''}<p class="pequeno">Leia o pluviómetro, escreva os milímetros e tire uma fotografia do pluviómetro em que se veja a marca da água. Se não choveu, carregue em "Não choveu".</p>
    <div class="lin"><span>Pluviómetro</span><b class="sem-trad">🌧 ${esc(pl.nome)}</b></div>
    <p class="pequeno"><span>Está a</span> <span class="sem-trad">${num(dm)} m${prec != null ? ` (GPS ±${prec} m)` : ''}</span> <span>do pluviómetro.</span>${feito != null ? ` <span>Já registado hoje:</span> <span class="sem-trad">${num(feito)} mm</span>` : ''}</p>
    <select id="c-com" hidden><option value="0"></option></select>
    <label>Dia da chuva<select id="c-data"><option value="${h}">Hoje · ${fmtData(h)}</option><option value="${ontem}">Ontem · ${fmtData(ontem)}</option></select></label>
    <label>Hora da leitura<input id="c-hora" type="time" value="${agora}"></label>
    <label>Chuva no pluviómetro (mm)<input id="c-mm" type="number" inputmode="decimal" min="0" max="500" step="0.1"></label>
    <button class="chip" onclick="$('#c-mm').value='0';$('#c-mm').dispatchEvent(new Event('input'))">Não choveu (0 mm)</button>
    ${campoFoto('c-foto', 'Fotografia do pluviómetro com a marca da água')}
    <img id="c-prev" alt="" style="display:none;width:100%;max-height:180px;object-fit:cover;border-radius:10px;margin-top:8px">
    <textarea id="c-obs" rows="2" placeholder="Observação (opcional)"></textarea>
    <button class="btn" onclick="gravarChuva()">Guardar</button>${fechar}`);
  S.chuvaLocais = locais;
  if (r) {                                              // repõe o rascunho
    if (r.data && [...$('#c-data').options].some((o) => o.value === r.data)) $('#c-data').value = r.data;
    if (r.hora) $('#c-hora').value = r.hora; if (r.mm != null) $('#c-mm').value = r.mm; if (r.obs) $('#c-obs').value = r.obs;
  }
  const guardar = () => rascGuardar('rascChuva', { perfil: S.perfil?.id, camara: false, data: $('#c-data').value, hora: $('#c-hora').value, mm: $('#c-mm').value, obs: $('#c-obs').value,
    local: (() => { const l = S.chuvaLocais?.[+$('#c-com').value]; return l ? nomeLocal(l.com, l.zona) : ''; })() });
  ['#c-data', '#c-hora', '#c-com', '#c-mm', '#c-obs'].forEach((q) => $(q).addEventListener('input', guardar));
  ['#c-data', '#c-com'].forEach((q) => $(q).addEventListener('change', guardar));
  if (r?.camara) setTimeout(guardar, 0); else guardar();
  ligarFoto('c-foto', 'rascChuva', (foto) => { S.chuvaFoto = foto; const img = $('#c-prev'); if (foto) { img.src = URL.createObjectURL(foto); img.style.display = ''; } else img.style.display = 'none'; });
}
async function gravarChuva() {
  const mm = parseFloat(String($('#c-mm').value).replace(',', '.'));
  if (!(mm >= 0 && mm <= 500)) { alert('Escreva os milímetros (0 a 500).'); return; }
  const hora = $('#c-hora').value; if (!hora) { alert('Escreva a hora da leitura.'); return; }
  if (!S.chuvaFoto) { alert('Tire a fotografia do pluviómetro com a marca da água.'); return; }
  const data = $('#c-data').value, [hh, mi] = hora.split(':'), t = new Date(data + 'T00:00:00'); t.setHours(+hh, +mi, 0, 0);
  const teste = chuvaTeste(), loc = S.chuvaLocais[+$('#c-com').value], com = loc.com, zona = loc.zona, chave = data + '|' + nomeLocal(com, zona);
  // no teste não há activista: o mesmo dia+local reutiliza o id para corrigir em vez de duplicar
  const ids = LS.get('chuvaTesteIds', {}) || {}, id = (teste && ids[chave]) || crypto.randomUUID();
  if (teste) { ids[chave] = id; LS.set('chuvaTesteIds', ids); }
  const c = { id, data, comunidade: com, zona, pluviometro_id: loc.pluv || null, mm, lida_em: t.toISOString(), activista_id: teste ? null : S.perfil.activista_id, user_id: S.perfil.id, observacao: $('#c-obs').value.trim() || null, teste,
    lat: S.chuvaPos?.lat ?? null, lon: S.chuvaPos?.lon ?? null, precisao_m: S.chuvaPos?.precisao ?? null };
  try { await FOTOS.guardar(c.id, S.chuvaFoto); } catch { S.fotosMem = { ...(S.fotosMem || {}), [c.id]: S.chuvaFoto }; }
  const f = LS.get('filaChuva', []).filter((x) => !(x.data === c.data && x.comunidade === c.comunidade && (x.zona || null) === zona)); f.push(c); LS.set('filaChuva', f);
  const g = LS.get('chuvaFeita', {}) || {}; g[chave] = mm; LS.set('chuvaFeita', g);
  LS.del('rascChuva');
  fecharFolha(); actSync(); sincronizar(true); if ($('#e-hoje').classList.contains('on')) desenharHoje();
  aviso(`Chuva guardada: ${num(mm)} mm no pluviómetro ${loc.nome || nomeLocal(com, zona)}.` + (teste ? ' (teste)' : ''), 'ok');
}
// ---------- hoje ----------
const tamanhoEquipa = (id) => (S.activistas.find((t) => t.id === id) || {}).equipa_tamanho || null;   // null = por definir
// "4/5 · 1 falta" (faltas a vermelho)
function textoEquipa(presentes, tamanho) {
  if (!tamanho) return `${presentes} <span class="pequeno">(equipa por definir)</span>`;
  const f = tamanho - presentes;
  return `${presentes}/${tamanho}` + (f > 0 ? ` <span style="color:var(--crit,#b42318);font-weight:700">· ${f} ${f === 1 ? 'falta' : 'faltas'}</span>` : '');
}
// tempo médio (min) entre a saída de um campo e a entrada no seguinte, no mesmo dia
function deslocacao(regs) {
  const o = regs.filter((x) => x.entrada_em && x.saida_em).sort((a, b) => a.entrada_em.localeCompare(b.entrada_em)), m = [];
  for (let i = 1; i < o.length; i++) { const d = (new Date(o[i].entrada_em) - new Date(o[i - 1].saida_em)) / 60000; if (d >= 0) m.push(d); }
  return m.length ? Math.round(m.reduce((a, b) => a + b, 0) / m.length) : null;
}
// Comunidade do activista (v112, 26/10/2026, Valdo: o técnico ajusta na app; caso do Sitambur, pedido do Gelson).
// Muda a comunidade principal, que decide de que comunidade são os campos "sem activista" que a equipa vê.
function opcoesComunidade(actual) {
  const l = [...new Set([...(S.comunidades || []), ...S.areas.map((x) => x.comunidade), actual].filter(Boolean))].sort((x, y) => x.localeCompare(y));
  return l.map((c) => `<option value="${esc(c)}"${c === actual ? ' selected' : ''}>${esc(c)}</option>`).join('');
}
function ecraTamanho(id) {
  const act = S.activistas.find((t) => t.id === id) || {}, l = membrosDe(id);
  const lista = l.length ? `<h3>Pessoas da equipa</h3>
    ${l.map((m) => `<div class="lin"><span><span class="sem-trad">${esc(m.nome)}</span>${m.fim ? `<br><span class="pequeno"><span>Contrato até</span> ${fmtData(m.fim)}</span>` : ''}</span><button class="chip" onclick="ecraMembro('${esc(id)}','${esc(m.id)}')">Mudar</button></div>`).join('')}
    <p class="pequeno"><span>Tamanho da equipa:</span> <b>${1 + l.length}</b> <span>(o activista e as pessoas da lista). Muda sozinho quando acrescenta, retira ou passa uma pessoa para outra equipa.</span></p>`
    : `<label>Quantas pessoas tem esta equipa (incluindo o activista)?<input id="t-n" type="number" inputmode="numeric" min="1" max="30" value="${tamanhoEquipa(id) ?? ''}"></label>
    <p class="pequeno">Serve para mostrar as faltas: pessoas presentes no dia comparadas com este número. Também pode escrever os nomes das pessoas: o tamanho passa a contar-se sozinho.</p>`;
  folha(`<h2>${esc(nomeAct(id))}</h2>
    <label>Comunidade do activista<select id="t-com" class="sem-trad">${opcoesComunidade(act.comunidade_principal)}</select></label>
    <p class="pequeno">Para passar campos para este activista: Campos › abrir o campo › Atribuir.</p>
    ${lista}
    <button class="btn sec" onclick="ecraMembro('${esc(id)}')">➕ Acrescentar uma pessoa</button>
    <label style="display:flex;gap:8px;align-items:flex-start"><input id="t-semtel" type="checkbox" style="width:auto" ${semTelefone(id) ? 'checked' : ''}> <span>Este activista não tem telemóvel: o técnico ou o supervisor registam as regas por ele.</span></label>
    <button class="btn" onclick="gravarTamanho('${esc(id)}')">Guardar</button><button class="btn sec" onclick="fecharFolha()">Cancelar</button>`);
}
async function gravarTamanho(id) {
  const v = $('#t-n') ? $('#t-n').value.trim() : '', n = parseInt(v, 10), t = S.activistas.find((x) => x.id === id), com = $('#t-com')?.value, st = $('#t-semtel').checked;
  if ($('#t-n')) {
    if (v && !(n >= 1 && n <= 30)) { alert('Escreva um número entre 1 e 30.'); return; }
    if (!v && tamanhoEquipa(id)) { alert('Escreva um número entre 1 e 30.'); return; }
  }
  if (t && com && com !== t.comunidade_principal) {           // vai pela fila: funciona sem rede (v112)
    const f = LS.get('filaAlt', []).filter((y) => !(y.tipo === 'com_act' && y.activista_id === id));
    f.push({ id: crypto.randomUUID(), tipo: 'com_act', activista_id: id, comunidade: com }); LS.set('filaAlt', f);
    t.comunidade_principal = com; LS.set('activistas', S.activistas); actSync(); sincronizar(true);
  }
  if ($('#t-n') && v && n !== tamanhoEquipa(id)) { const r = await sb.rpc('definir_equipa_tamanho', { p_activista: id, p_n: n }); if (r.error) return aviso(r.error.message, 'erro'); if (t) t.equipa_tamanho = n; }
  if (st !== semTelefone(id)) { const r2 = await sb.rpc('definir_sem_telefone', { p_activista: id, p_valor: st }); if (r2.error) return aviso(r2.error.message, 'erro'); if (t) t.sem_telefone = st; }
  LS.set('activistas', S.activistas);
  fecharFolha(); desenharHoje();
}
// Mudar uma pessoa de equipa, corrigir o nome, retirar ou acrescentar (v135). Caso de Olumbe (28/10/2026, Valdo): só 2 activistas
// têm material e as pessoas dos outros trabalham com esses 2; quando mudar, o técnico passa-as de volta. Funciona sem rede.
function equipasGeriveis() {
  const p = S.perfil?.papel;
  return (S.activistas || []).filter((t) => t.activo !== false && (p === 'gestor' || (S.visiveis || []).includes(t.id))).sort((x, y) => x.nome.localeCompare(y.nome));
}
function ecraMembro(act, mid) {
  const m = mid ? (S.membros || []).find((x) => x.id === mid) : null;
  folha(`<h2>${m ? 'Mudar pessoa da equipa' : 'Acrescentar uma pessoa'}</h2>
    <label>Nome<input id="m-nome" class="sem-trad" value="${m ? esc(m.nome) : ''}" placeholder="Nome completo"></label>
    <label>Equipa (activista)<select id="m-act" class="sem-trad">${equipasGeriveis().map((t) => `<option value="${esc(t.id)}"${t.id === act ? ' selected' : ''}>${esc(t.nome)} · ${esc(t.comunidade_principal || '')}</option>`).join('')}</select></label>
    ${m ? '<label>Motivo (obrigatório para mudar de equipa ou retirar)<textarea id="m-motivo" rows="2" placeholder="Ex.: o activista dele não tem material para regar"></textarea></label>' : ''}
    <button class="btn" onclick="gravarMembro('${esc(act)}','${m ? esc(m.id) : ''}')">Guardar</button>
    ${m ? `<button class="btn aviso" onclick="gravarMembro('${esc(act)}','${esc(m.id)}',true)">Retirar da equipa (já não trabalha na rega)</button>` : ''}
    <button class="btn sec" onclick="ecraTamanho('${esc(act)}')">Voltar</button>`);
}
function gravarMembro(act, mid, retirar = false) {
  const nome = $('#m-nome').value.trim().replace(/\s+/g, ' '), novo = $('#m-act').value, motivo = ($('#m-motivo')?.value || '').trim();
  const m = mid ? (S.membros || []).find((x) => x.id === mid) : null;
  if (nome.length < 3) { alert('Escreva o nome da pessoa.'); return; }
  if (m && (retirar || novo !== m.activista_id) && motivo.length < 3) { alert('Escreva o motivo.'); return; }
  const id = m ? m.id : crypto.randomUUID();
  const f = LS.get('filaAlt', []); f.push({ id: crypto.randomUUID(), tipo: 'membro', membro_id: id, activista_id: novo, nome, activo: !retirar, motivo: motivo || null }); LS.set('filaAlt', f);
  aplicarMembro({ membro_id: id, activista_id: novo, nome, activo: !retirar });
  LS.set('membros', S.membros); LS.set('activistas', S.activistas); actSync(); sincronizar(true);
  aviso(retirar ? `${nome}: retirado da equipa.` : novo !== act ? `${nome} passou para a equipa de ${nomeAct(novo)}.` : 'Guardado.', 'ok');
  ecraTamanho(act);
}
function aplicarMembro(x) {                               // muda já no telefone (lista e tamanho das equipas)
  S.membros ||= [];
  const velho = S.membros.find((m) => m.id === x.membro_id) || {}, antes = velho.activista_id;
  S.membros = S.membros.filter((m) => m.id !== x.membro_id);
  if (x.activo) S.membros.push({ ...velho, id: x.membro_id, activista_id: x.activista_id, nome: x.nome, presente_hoje: antes === x.activista_id ? velho.presente_hoje ?? null : null });
  for (const a of new Set([antes, x.activista_id].filter(Boolean))) { const t = S.activistas.find((y) => y.id === a); if (t) t.equipa_tamanho = 1 + membrosDe(a).length; }
}
function aplicarMembrosPendentes() { for (const x of LS.get('filaAlt', [])) if (x.tipo === 'membro') aplicarMembro(x); }
// Os botões "Rega hoje" / "Recontagens das plantas" mudam logo (18/10/2026, Valdo: demorava ~3 s): mostram o que está
// no telefone e actualizam com o servidor por trás.
const abasHoje = (vista) => { const n = contaRecHoje();
  return `<div class="chips" id="hoje-abas" style="margin:0 0 10px"><button class="chip${vista === 'rega' ? ' on' : ''}" data-v="rega" onclick="vistaHoje('rega')">${regaOn() ? 'Rega hoje' : 'Hoje'}</button><button class="chip${vista === 'rec' ? ' on' : ''}" data-v="rec" onclick="vistaHoje('rec')">${n ? `Recontagens das plantas (${n})` : 'Recontagens das plantas'}</button></div>`; };
const vistaActual = () => (LS.get('vistaHoje', 'rega') === 'rec' ? 'rec' : 'rega');
function vistaHoje(v) {
  LS.set('vistaHoje', v);
  if (v === 'rec') $('#hoje').innerHTML = abasHoje('rec') + cartaoRecontagensHoje();
  else $('#hoje').innerHTML = abasHoje('rega') + (S.hojeRega && S.hojeRega.d === hojeISO() ? S.hojeRega.html : '<p class="pequeno">A carregar…</p>');
  desenharHoje();
}
// v235 (12/11/2026, Valdo: "Para quem vai buscar água o início é o mesmo, o que acontece é que saberemos a razão de terem
// chegado ao campo tarde"): o activista toca «🚰 Fomos buscar água» quando a equipa vai encher água antes do campo (ex.: Farol
// enche em Quiwia). Fica a hora e o sítio; o «O meu dia» e o relatório mostram-no ao lado da chegada tardia. Funciona sem rede.
const aguaHoje = () => (LS.get('aguaHoje', []) || []).filter((x) => x.data === hojeISO());
function linhaAgua() {
  if (!regaOn()) return '';   // v277: rega desligada
  if (!souActivista() || !S.perfil?.activista_id) return '';
  const L = aguaHoje();
  return `<div class="lin"><span>🚰 Ida buscar água</span><b>${L.length ? L.map((x) => fmtHora(x.em)).join(', ') : '—'} <button class="chip" id="b-agua" onclick="registarAgua()">🚰 Fomos buscar água</button></b></div>`;
}
async function registarAgua() {
  if (!confirm('Registar que a equipa foi buscar água agora?')) return;
  const b = $('#b-agua'); if (b) { b.disabled = true; b.textContent = 'A ler o GPS…'; }
  let g = S.fix && Date.now() - S.fix.t < 120000 ? S.fix.coords : null;
  if (!g) { try { g = await Promise.race([lerGPS(), new Promise((_, n) => setTimeout(() => n(new Error('tempo')), 15000))]); } catch { g = null; } }
  const x = { id: crypto.randomUUID(), tipo: 'agua', agua_id: crypto.randomUUID(), activista_id: S.perfil.activista_id, em: new Date().toISOString(),
    lat: g ? g.latitude : null, lon: g ? g.longitude : null, precisao: g ? Math.round(g.accuracy) : null };
  LS.set('filaAlt', [...LS.get('filaAlt', []), x]);
  LS.set('aguaHoje', [...(LS.get('aguaHoje', []) || []).filter((y) => y.data >= hojeISO()), { data: hojeISO(), em: x.em }]);
  actSync(); aviso(g ? 'Registado: a equipa foi buscar água.' : 'Registado sem GPS: a equipa foi buscar água.', 'ok');
  desenharHoje(); sincronizar(true);
}
// v249 (20/11/2026, Valdo: demora ao abrir e ao passar de separador): os pedidos ao servidor saem todos ao mesmo tempo;
// ao voltar ao separador Hoje (auto) só se pede de novo se a última vez foi há mais de 1 minuto; um desenho mais recente ganha a um mais antigo
let _hojeSeq = 0, _hojeRedeEm = 0;
async function desenharHoje(o) {
  const auto = !!(o && o.auto), seq = ++_hojeSeq, velho = () => seq !== _hojeSeq;
  const h = hojeISO(), local = filaRegistos().filter((r) => r.data === h), papel = S.perfil.papel;
  const rede = navigator.onLine && (!auto || Date.now() - _hojeRedeEm > 60000 || !S.hojeRegs || S.hojeRegs.d !== h);
  if (rede) _hojeRedeEm = Date.now();
  const guardado = LS.get('hojeHtml');
  if (guardado && guardado.d === h && guardado.p === papel && !$('#hoje').innerHTML.trim()) $('#hoje').innerHTML = guardado.html;
  let html = `<div class="cartao"><h2>Hoje · ${fmtData(h)}</h2>`;
  if (souOficial()) {                                    // oficial de M&E: só as recontagens (18/10/2026, Valdo)
    $('#hoje').innerHTML = cartaoMensagens() + cartaoAvisosPush() + cartaoRecontagensHoje();
    if (rede) { await carregarRecontagens(!auto); if (!velho()) $('#hoje').innerHTML = cartaoMensagens() + cartaoAvisosPush() + cartaoRecontagensHoje(); }
    return;
  }
  // dois botões no topo do Hoje: "Rega hoje" e "Recontagens das plantas" (18/10/2026, Valdo); a escolha fica no telefone
  let abas = '';
  if (veRecontagens() && !MEU_DIA()) {
    const vista = vistaActual();
    if (vista === 'rec') {
      $('#hoje').innerHTML = cartaoMensagens() + cartaoAvisosPush() + abasHoje('rec') + cartaoRecontagensHoje();
      if (rede) { await carregarRecontagens(!auto); if (!velho() && vistaActual() === 'rec') $('#hoje').innerHTML = cartaoMensagens() + cartaoAvisosPush() + abasHoje('rec') + cartaoRecontagensHoje(); }
      return;
    }
    abas = abasHoje('rega');
    if (rede) carregarRecontagens(!auto).then(() => {   // por trás: só actualiza o número no botão
      const b = document.querySelector('#hoje-abas [data-v=rec]'), n = contaRecHoje();
      if (b) b.textContent = n ? `Recontagens das plantas (${n})` : 'Recontagens das plantas';
    }).catch(() => {});
  }
  // tudo o que vem do servidor, ao mesmo tempo
  const P = [], ok = (x) => Promise.resolve(x).catch(() => {});
  let pReg = null;
  if (rede && ['activista', 'tecnico', 'supervisor', 'gestor'].includes(papel)) P.push(ok(carregarAvisos()));
  if (rede && !regaOn()) P.push(ok(carregarPltHoje(!auto)));   // v333: plantio de hoje
  if (papel === 'activista') {
    if (rede) pReg = sb.from('registos_rega').select('id,area_id,activista_id,data,teste,pessoas,entrada_em,saida_em,plantas_regadas,plantas_20l,alerta,agua_em,tuk_chegada,tuk_extra').eq('data', h).order('entrada_em');
  } else {
    if (rede && VER_APOIO.includes(papel)) P.push(ok(carregarApoios(!auto)));
    if (rede && MEU_DIA()) P.push(ok(carregarMonitoria()), ok(carregarMeuDia()), ok(carregarRecontagens(!auto)));
    else if (rede && ['tecnico', 'supervisor'].includes(papel)) P.push(ok(carregarMonitoria()), ok(carregarMeuDia()));
    // sem rede: não pede ao servidor (14/10/2026, Nuro: aparecia "Failed to fetch")
    if (rede && regaOn()) pReg = sb.from('registos_rega').select('activista_id,area_id,plantas_regadas,plantas_20l,alerta,gps_valido,teste,entrada_em,saida_em,pessoas,agua_em').eq('data', h);
  }
  let rReg = null;
  if (pReg) { P.push(pReg.then((r) => { rReg = r; }, (e) => { rReg = { error: e }; })); }
  await Promise.all(P);
  if (velho()) return;                                   // entretanto começou outro desenho
  if (rReg && !rReg.error) S.hojeRegs = { d: h, p: papel, data: rReg.data || [] };
  const regsGuard = S.hojeRegs && S.hojeRegs.d === h && S.hojeRegs.p === papel ? S.hojeRegs.data : null;
  if (veRecontagens() && !MEU_DIA() && vistaActual() !== 'rega') return;     // mudou de vista enquanto esperava
  if (papel === 'activista') {
    const serv = (rReg && !rReg.error ? rReg.data : regsGuard) || [];
    const ids = new Set(serv.map((x) => x.id)), todos = [...serv, ...local.filter((x) => !ids.has(x.id))];
    const tot = todos.reduce((s, x) => s + (x.plantas_regadas || 0), 0);
    const j = jornadaHoje();
    const rg = regaOn();   // v277
    html += `${rg ? `<div class="lin"><span>Ronda</span><b>${textoRonda()}</b></div>` : ''}
      <div class="lin"><span>Pessoas hoje</span><b>${j ? textoEquipa(j.pessoas, tamanhoEquipa(S.perfil.activista_id)) : '—'} <button class="chip" onclick="ecraJornada()">${j ? 'Alterar' : 'Registar'}</button></b></div>${j ? linhaFaltaram(S.perfil.activista_id) : ''}
      ${linhaAgua()}
      ${linhaChuva('Chuva (pluviómetro)')}
      ${rg || todos.length ? `<div class="lin"><span>Campos regados hoje</span><b>${todos.length}</b></div><div class="lin"><span>Plantas regadas hoje</span><b>${num(tot)}</b></div><div class="lin"><span>Por enviar</span><b>${local.length}</b></div>` : ''}${linhaActHoje()}${linhaPltActHoje()}${linhaMeta(metaHoje(S.perfil.activista_id, todos))}</div>`;
    html += todos.map((x) => { const a = S.areas.find((y) => y.id === x.area_id) || {}; return `<div class="item"><div><div class="nome">${esc(a.produtor)}</div><div class="sub">${fmtHora(x.entrada_em)}–${fmtHora(x.saida_em)} · ${num(x.plantas_regadas)} plantas${x.agua_em ? ' · água ' + fmtHora(x.agua_em) : ''}${x.alerta ? ' · fora da lista' : ''}</div></div></div>`; }).join('');
  } else {
    if (!MEU_DIA() && ['tecnico', 'supervisor'].includes(papel)) html = cartaoMeuDia() + cartaoApoio() + cartaoMonitoria() + html;
    else if (!MEU_DIA() && VER_APOIO.includes(papel)) html = cartaoApoio() + html;
    const podeMudar = ['gestor', 'tecnico', 'supervisor'].includes(S.perfil.papel);
    if (podeMudar) html += linhaChuva('Chuva (pluviómetro) · teste') + (percursoActivo() || pontosPercursoHoje() ? linhaPercurso() : '');
    const r = !regaOn() ? { data: [] } : rReg || (regsGuard ? { data: regsGuard } : { error: { semRede: true } });   // v279: sem rega não pede as regas
    if (r.error && (r.error.semRede || /fetch|network|rede|abort|timeout/i.test(r.error.message || ''))) {
      // sem rede: mostra o último resumo das equipas guardado no telefone (16/10/2026, Nuro)
      const ult = LS.get('hojeEquipas');
      if (ult && ult.d === h) html += `<div class="msg info">Sem rede. Resumo das equipas guardado às ${fmtHora(ult.em)}; pode não ter as últimas regas.</div>${ult.html}`;
      else html += `<div class="msg info">Sem rede. O resumo das equipas de hoje aparece quando houver rede.</div></div>`;
    }
    else if (r.error) html += `<div class="msg erro">${esc(r.error.message)}</div></div>`;
    else if (!regaOn()) {   // v279: cava-roda e mulching de hoje, uma linha por equipa
      const eqHtml = tabelaActHoje();
      LS.set('hojeEquipas', { d: h, em: new Date().toISOString(), html: eqHtml }); html += eqHtml;
    }
    else {
      // uma linha por equipa: produtores com rega, pessoas (faltas), campos, plantas, tuk-tuk, início, fim e deslocação entre campos
      const g = {}; for (const x of r.data) { const k = x.activista_id; g[k] ??= { campos: 0, plantas: 0, eq: 0, alertas: 0, teste: 0, ini: null, fim: null, prod: new Set(), agua: null, pessoas: 0, regs: [] };
        const o = g[k]; o.campos++; o.plantas += x.plantas_regadas || 0; o.eq += plEq(x.plantas_regadas, x.plantas_20l, h); if (x.alerta) o.alertas++; if (x.teste) o.teste++; o.regs.push(x);
        o.prod.add((S.areas.find((a) => a.id === x.area_id) || {}).produtor || x.area_id); if (x.agua_em && (!o.agua || x.agua_em < o.agua)) o.agua = x.agua_em;
        if (x.pessoas > o.pessoas) o.pessoas = x.pessoas;
        if (!o.ini || x.entrada_em < o.ini) o.ini = x.entrada_em; if (!o.fim || x.saida_em > o.fim) o.fim = x.saida_em; }
      let eqHtml = `<div class="lin"><span>Regas de hoje recebidas</span><b>${r.data.length}</b></div><button class="btn sec" onclick="mudar('painel')">Abrir painel geral</button></div>
        <div style="overflow-x:auto"><table><tr><th>Activista</th><th>Equipa</th><th class="n">Produtores</th><th class="n">Campos</th><th class="n">Plantas</th><th class="n">% meta</th><th>Tuk-tuk</th><th>Início</th><th>Fim</th><th class="n">Desloc.</th><th class="n">Alertas</th></tr>` +
        Object.entries(g).map(([k, o]) => { const tam = tamanhoEquipa(k), d = deslocacao(o.regs);
          const eq = o.pessoas ? textoEquipa(o.pessoas, tam) : '—';
          return `<tr><td>${esc(nomeAct(k))}${o.teste ? ' <span class="pequeno">(teste)</span>' : ''}</td>
          <td>${podeMudar && S.activistas.some((t) => t.id === k) ? `<button class="chip" onclick="ecraTamanho('${esc(k)}')">${eq}</button>` : eq}${linhaFaltaram(k)}</td>
          <td class="n">${o.prod.size}</td><td class="n">${o.campos}</td><td class="n">${num(o.plantas)}</td><td class="n">${o.pessoas ? Math.round(100 * o.eq / (CFG.metaPlantas * o.pessoas)) + '%' : '—'}</td>
          <td>${fmtHora(o.agua)}</td><td>${fmtHora(o.ini)}</td><td>${fmtHora(o.fim)}</td><td class="n">${d != null ? d + ' min' : '—'}</td><td class="n">${o.alertas}</td></tr>`; }).join('') + '</table></div>' +
        `<p class="pequeno">Equipa = pessoas presentes / pessoas da equipa (faltas a vermelho)${podeMudar ? '; toque para mudar o número de pessoas da equipa' : ''}. Produtores = produtores com campos regados hoje. % meta = plantas regadas ÷ (${CFG.metaPlantas} × pessoas presentes); desde 19/11 cada planta mórbida a 20 L conta como 4. Tuk-tuk = hora da 1.ª chegada da água. Início = entrada no 1.º campo; Fim = saída do último. Desloc. = tempo médio entre a saída de um campo e a entrada no seguinte. Alertas = regas fora da lista da equipa.</p>`;
      LS.set('hojeEquipas', { d: h, em: new Date().toISOString(), html: eqHtml }); html += eqHtml;
    }
  }
  // v212 (H1–H4): técnico e supervisor — «O meu dia» como lista de tarefas no topo e o resto em «Mais»
  if (MEU_DIA()) html = cartaoSugFeitas() + cartaoPrimeiroTeste() + cartaoMeuDia() + cartaoPltHoje() + cartaoMaisHoje(html);
  else html = cartaoPltHoje() + cartaoNuncaAgua() + cartaoApoioAct() + cartaoPorTerminar() + cartaoItinerario() + cartaoPlanos() + cartaoSugHoje() + cartaoAvisos() + cartaoSugFeitas() + cartaoSemEquipa() + cartaoSemTelefone() + cartaoPrimeiroTeste() + cartaoManutHoje() + html + cartaoDiaSemRega() + cartaoEquipas();   // "Sair" fica só no botão do topo (13/10/2026, Valdo)
  S.hojeRega = { d: h, html };                           // para voltar a "Rega hoje" sem esperar
  if (veRecontagens() && !MEU_DIA() && vistaActual() !== 'rega') return;   // mudou para as recontagens enquanto carregava
  html = cartaoMensagens() + cartaoAvisosPush() + (veRecontagens() && !MEU_DIA() ? abasHoje('rega') : '') + html;
  $('#hoje').innerHTML = html;
  if (navigator.onLine) LS.set('hojeHtml', { d: h, p: S.perfil.papel, html });
}

// v279 (29/11/2026, Valdo: «aqui podemos deixar para a actividade mãe (plantio), o resto vai para o painel geral»): sem rega, o Hoje não tem
// a tabela das equipas; a cava-roda, o mulching e as outras actividades vêem-se no painel geral (separador Agrotecnia). A tabela do plantio
// entra aqui quando o módulo do plantio existir.
function tabelaActHoje() {
  return `<p class="pequeno">A cava-roda, o mulching e as outras actividades de hoje estão no painel geral (escolha «Hoje»).</p><button class="btn sec" onclick="mudar('painel')">Abrir painel geral</button></div>`;
}
// ---------- fotografias (12/10/2026, Valdo): só se descarregam quando se toca em "Ver fotografia" ----------
// o activista só vê as fotografias que ele próprio tirou (18/10/2026, Valdo); o servidor também recusa as outras
function fotoVisivel(caminho) {
  return !!caminho && (S.perfil?.papel !== 'activista' || String(caminho).startsWith((S.perfil?.id || '-') + '/'));
}
// legenda do mapa: fechada, abre ao tocar em «ℹ️ Legenda» e fecha ao tocar nela (20/10/2026, Dalmar via Valdo: ocupa espaço no ecrã)
function verLegenda(on) { $('#legenda').classList.toggle('fechada', !on); mostrarSugFixa(); }
async function verFoto(balde, caminho, legenda = '') {
  const m = document.createElement('div');
  m.id = 'foto-modal'; m.style.cssText = 'position:fixed;inset:0;z-index:3000;background:rgba(0,0,0,.88);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;color:#fff;text-align:center';
  m.innerHTML = '<p>A abrir a fotografia…</p>'; m.onclick = () => m.remove(); document.body.appendChild(m);
  const r = await sb.storage.from(balde).createSignedUrl(caminho, 600);
  if (r.error) { m.innerHTML = `<p>${esc(/not found|Object/i.test(r.error.message) ? 'A fotografia ainda não chegou ao servidor.' : 'Sem acesso a esta fotografia ou sem rede.')}</p><p class="pequeno">Toque para fechar.</p>`; return; }
  m.innerHTML = `<img src="${esc(r.data.signedUrl)}" alt="" style="max-width:100%;max-height:80vh;border-radius:8px"><p style="margin-top:10px">${esc(legenda)}</p><p class="pequeno" style="color:#ddd">Toque para fechar.</p>`;
}
// últimas regas do campo com as fotografias (15/10/2026, Valdo): a imagem só se descarrega ao tocar
// Corrigir as plantas regadas (v84, 20/10/2026, Nuro/Valdo): técnico, supervisor e gestor; o activista não ("editar é onde começa a batota").
const PODE_CORRIGIR_PLANTAS = ['tecnico', 'supervisor', 'gestor'];
async function regasDoCampo(id) {
  const [r, ac] = await Promise.all([regaOn() ? sb.rpc('regas_campo', { p_area: id }) : Promise.resolve({ data: [] }), sb.rpc('acompanhamentos_campo', { p_area: id })]); const el = $('#f-regas');
  const acs = [...acompLocais(id), ...((!ac.error && Array.isArray(ac.data)) ? ac.data : [])];
  if (el && acs.length && (r.error || !Array.isArray(r.data) || !r.data.length)) { el.innerHTML = `<div class="cartao" style="margin-top:10px">${blocoAcomp(acs, null)}</div>`; return; }
  if (r.error || !el || !Array.isArray(r.data) || !r.data.length) return;
  for (const x of LS.get('filaAlt', [])) if (x.tipo === 'plantas_rega') { const v = r.data.find((y) => y.id === x.registo_id); if (v) { v.pendente = { era: v.plantas_regadas }; v.plantas_regadas = x.plantas; } }
  for (const x of LS.get('filaAlt', [])) if (x.tipo === 'tuk_rega') { const v = r.data.find((y) => y.id === x.registo_id); if (v) { v.tuk_codigo = x.codigo; v.tuk_outro = x.outro; v.tuk_chegada = x.chegada; v.tukPend = true; } }
  (S.regasCampo ||= {})[id] = r.data;
  const ar = S.areas.find((x) => x.id === id), podeCorr = PODE_CORRIGIR_PLANTAS.includes(S.perfil?.papel) && (ar ? meuCampo(ar) : !projCampo(id));
  const bt = (v, t, rot) => fotoVisivel(v['foto_' + t]) ? `<button class="chip" onclick="verFoto('rega-fotos', '${esc(v['foto_' + t])}', '${esc(rot)} · ${esc(fmtData(v.data))} ${esc(fmtHora(v['foto_' + t + '_em'] || v.entrada_em))} · ${esc(v.quem || '')}')">📷 ${rot}</button>` : '';
  el.innerHTML = `<div class="cartao" style="margin-top:10px"><h2>Regas deste campo</h2>` + r.data.map((v) => `<div style="padding:6px 0;border-bottom:1px solid var(--linha,#e5e5e5)">
      <div class="lin" style="border:0;padding:0"><span>${fmtData(v.data)} · ${fmtHora(v.entrada_em)}–${v.saida_em ? fmtHora(v.saida_em) : '…'}${v.teste ? ' <span class="tag t-teste">teste</span>' : ''}</span><b>${num(v.plantas_regadas)} plantas</b></div>
      <div class="pequeno">${esc(v.quem || '')}</div>
      ${linhaTukRega(v, id, podeCorr)}
      ${v.motivo_tecnico ? `<div class="pequeno">🤝 <span>Registada por</span> <b class="sem-trad">${esc(v.registada_por || '')}</b> <span>pela equipa:</span> <span class="sem-trad">${esc(v.motivo_tecnico)}</span></div>` : ''}
      ${v.motivo_repetir ? `<div class="pequeno">🔁 <span>Regado outra vez antes de acabar a ronda:</span> <span class="sem-trad">${esc(v.motivo_repetir)}</span></div>` : ''}
      ${v.pendente ? `<div class="pequeno">✏️ <span>Correcção no telefone: é enviada quando houver rede.</span> <span>Antes:</span> <span>${num(v.pendente.era)} plantas</span></div>`
        : v.plantas_corrigidas_em ? `<div class="pequeno">✏️ <span>Corrigido por ${esc(v.corrigido_por || '?')} em ${fmtData(v.plantas_corrigidas_em)}</span> · <span>Antes:</span> <span>${num(v.plantas_originais)} plantas</span>${v.motivo_correccao ? ` · ${esc(v.motivo_correccao)}` : ''}</div>` : ''}
      ${podeCorr && v.saida_em ? `<div style="margin-top:4px"><button class="chip" onclick="ecraCorrigirPlantas('${esc(v.id)}','${esc(id)}')">✏️ Corrigir as plantas regadas</button></div>` : ''}
      ${['entrada', 'rega', 'saida'].some((t) => fotoVisivel(v['foto_' + t])) ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">${bt(v, 'entrada', 'Entrada')}${bt(v, 'rega', 'Rega')}${bt(v, 'saida', 'Saída')}</div>` : `<div class="pequeno">${v.foto_entrada || v.foto_rega || v.foto_saida || v.fotos_outro ? 'Fotografias tiradas por outra pessoa.' : 'Sem fotografias.'}</div>`}
      ${acs.filter((c) => c.data === v.data && !v.teste).map(linhaAcomp).join('')}</div>`).join('') + blocoAcomp(acs, new Set(r.data.filter((v) => !v.teste).map((v) => v.data))) + '</div>';
}
// ---------- Acompanhamento da rega (v146, 30/10/2026, Valdo, depois da mensagem do Nuro: "temos realizado muitos acompanhamentos
// em campo… apoio aos colegas no uso do APP") ----------
// O técnico/supervisor (ou o gestor), no campo, regista que acompanhou a rega: fotografia obrigatória + GPS (como a entrada).
// Fica visível na ficha (junto da rega desse dia) e no painel (Cumprimento). Não substitui a monitoria sorteada. Funciona sem rede.
const PODE_ACOMP = ['tecnico', 'supervisor', 'gestor'];
// v277 (Agrotecnia, fase 1): «Acompanhei…» pergunta qual foi a actividade (sem a rega quando a rega está desligada)
const ACT_ACOMP = [['rega', 'Rega'], ['cavaroda', 'Cava-roda e mulching'], ['medicao', 'Medição da área'], ['outra', 'Outra actividade']];
const actAcompLista = () => ACT_ACOMP.filter(([k]) => k !== 'rega' || regaOn());
const nomeActAcomp = (c) => !c.actividade ? '' : c.actividade === 'outra' ? (c.actividade_outra || 'Outra actividade') : (ACT_ACOMP.find((x) => x[0] === c.actividade) || [0, c.actividade])[1];
const acompLocais = (id) => LS.get('filaAcomp', []).filter((x) => !id || x.area_id === id).map((x) => ({ ...x, quem: S.perfil?.nome, meu: true, local: true, teste: !!S.perfil?.so_teste }));
function linhaAcomp(c) {
  const foto = c.foto_path && fotoVisivel(c.foto_path) ? ` <button class="chip" onclick="verFoto('rega-fotos','${esc(c.foto_path)}','Acompanhamento · ${esc(fmtData(c.data))} ${esc(fmtHora(c.feito_em))} · ${esc(c.quem || '')}')">📷</button>` : '';
  const rem = c.meu ? ` <button class="chip" onclick="removerAcomp('${esc(c.id)}')">Remover (engano)</button>` : '';
  return `<div class="pequeno" style="margin-top:4px">👁 <span>Acompanhada por</span> <span class="sem-trad">${esc(c.quem || '?')}</span> <span>às</span> ${fmtHora(c.feito_em)}${c.actividade ? ` · <span${c.actividade === 'outra' ? ' class="sem-trad"' : ''}>${esc(nomeActAcomp(c))}</span>` : ''}${c.teste ? ' · 🧪 <span>teste</span>' : ''}${c.observacao ? ` · <span class="sem-trad">${esc(c.observacao)}</span>` : ''}${c.local ? ' · <span>no telefone</span>' : ''}${foto}${rem}</div>`;
}
function blocoAcomp(acs, diasComRega) {      // acompanhamentos em dias sem rega registada na app (a rega pode ainda não ter sido enviada)
  const l = acs.filter((c) => !diasComRega || !diasComRega.has(c.data)); if (!l.length) return '';
  return `<h3 style="font-size:14px;margin:10px 0 4px">👁 Acompanhamentos</h3>` + l.map((c) => `<div style="padding:4px 0;border-bottom:1px solid var(--linha,#e5e5e5)"><div class="pequeno"><b>${fmtData(c.data)}</b>${!c.actividade || c.actividade === 'rega' ? ' · <span>rega ainda não registada na app</span>' : ''}</div>${linhaAcomp(c)}</div>`).join('');
}
function ecraAcompanhar(id, r) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  S.acompFoto = null; if (!r) LS.del('rascAcomp');
  folha(`<h2>👁 Acompanhei a actividade</h2>${r?.camara ? AVISO_CAMARA : ''}<p class="pequeno">${esc(a.produtor)} · ${esc(a.pr)} · ${esc(a.comunidade)} · <span class="sem-trad">${esc(nomeAct(a.activista_id))}</span></p>
    <p class="pequeno">Registe aqui quando estiver no campo com a equipa durante o trabalho. Fica visível para a gestão. Tire uma fotografia da equipa a trabalhar. Não substitui a monitoria sorteada.</p>
    <label>Que actividade acompanhou? (obrigatório)</label><div class="chips" id="ac-act">${actAcompLista().map(([k, t]) => `<button class="chip${r?.act === k ? ' on' : ''}" data-k="${k}">${t}</button>`).join('')}</div>
    <input id="ac-act-o" placeholder="Qual? (obrigatório em «Outra actividade»)" ${r?.act === 'outra' ? '' : 'hidden'}>${S.perfil?.so_teste ? '<div class="msg info">🧪 <span>Conta de testes: este acompanhamento fica registado como teste.</span></div>' : ''}
    <textarea id="ac-obs" rows="2" placeholder="Observação (opcional): o que viu, apoio dado na app…"></textarea>
    ${campoFoto('ac-foto', 'Fotografia da equipa a trabalhar (obrigatória)')}
    <img id="ac-prev" alt="" style="display:none;width:100%;max-height:180px;object-fit:cover;border-radius:10px;margin-top:8px">
    <div id="ac-msg"></div>
    <button class="btn" id="ac-gravar" onclick="gravarAcomp('${esc(id)}')">Gravar</button><button class="btn sec" onclick="LS.del('rascAcomp');abrirFicha('${esc(id)}')">Cancelar</button>`);
  if (r?.obs) $('#ac-obs').value = r.obs;
  if (r?.outra) $('#ac-act-o').value = r.outra;
  const guardar = () => rascGuardar('rascAcomp', { perfil: S.perfil?.id, area: id, camara: false, obs: $('#ac-obs').value, act: $('#ac-act .chip.on')?.dataset.k || null, outra: $('#ac-act-o').value });
  document.querySelectorAll('#ac-act .chip').forEach((b) => b.onclick = () => { document.querySelectorAll('#ac-act .chip').forEach((c) => c.classList.toggle('on', c === b)); $('#ac-act-o').hidden = b.dataset.k !== 'outra'; guardar(); });
  $('#ac-obs').addEventListener('input', guardar); $('#ac-act-o').addEventListener('input', guardar); guardar();
  ligarFoto('ac-foto', 'rascAcomp', (foto) => { S.acompFoto = foto; const img = $('#ac-prev'); if (foto) { img.src = URL.createObjectURL(foto); img.style.display = ''; } else img.style.display = 'none'; });
}
async function gravarAcomp(id) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  const act = $('#ac-act .chip.on')?.dataset.k, outra = $('#ac-act-o').value.trim();
  if (!act) { alert('Escolha a actividade que acompanhou.'); return; }
  if (act === 'outra' && outra.length < 3) { $('#ac-act-o').focus(); alert('Escreva a actividade que acompanhou.'); return; }
  if (!S.acompFoto) { alert('Tire a fotografia da equipa a trabalhar.'); return; }
  $('#ac-gravar').disabled = true; $('#ac-msg').innerHTML = '<p class="pequeno">A ler o GPS…</p>';
  let g; try { g = await validarPosicao(a); } catch (e) { $('#ac-gravar').disabled = false; $('#ac-msg').innerHTML = `<div class="msg erro">${esc(e.message)}</div>`; return; }
  if (g.valido === false) { $('#ac-gravar').disabled = false; $('#ac-msg').innerHTML = `<div class="msg erro">Está a ${g.dist} m do campo. O acompanhamento regista-se no campo (até ${g.poligono ? CFG.margemPoligono + ' m da borda' : CFG.margemGPS + ' m'}).${dicaGpsFraco(g)}</div>`; return; }
  const x = { id: crypto.randomUUID(), area_id: id, data: hojeISO(), feito_em: new Date().toISOString(), lat: g.lat, lon: g.lon, precisao_m: g.precisao, distancia_m: g.dist, observacao: $('#ac-obs').value.trim() || null, actividade: act, actividade_outra: act === 'outra' ? outra : null };
  try { await FOTOS.guardar('acomp-' + x.id, S.acompFoto); } catch { S.fotosMem = { ...(S.fotosMem || {}), ['acomp-' + x.id]: S.acompFoto }; }
  const f = LS.get('filaAcomp', []); f.push(x); LS.set('filaAcomp', f); LS.del('rascAcomp');
  actSync(); aviso('Acompanhamento registado.', 'ok'); abrirFicha(id); sincronizar(true);
}
async function removerAcomp(cid) {
  if (!confirm('Remover este acompanhamento (registo feito por engano)?')) return;
  const loc = LS.get('filaAcomp', []), x = loc.find((y) => y.id === cid);
  if (x) { LS.set('filaAcomp', loc.filter((y) => y.id !== cid)); try { await FOTOS.apagar('acomp-' + cid); } catch {} actSync(); return abrirFicha(x.area_id); }
  if (!navigator.onLine) return aviso('Precisa de rede para remover um acompanhamento já enviado.', 'erro');
  const r = await sb.rpc('remover_acompanhamento', { p_id: cid }); if (r.error) return aviso(r.error.message, 'erro');
  aviso('Acompanhamento removido.', 'ok'); if (S.fichaAberta) abrirFicha(S.fichaAberta);
}
async function enviarAcomp() {
  for (const x of LS.get('filaAcomp', [])) {
    let foto = null; try { foto = await FOTOS.ler('acomp-' + x.id); } catch {} foto = foto || S.fotosMem?.['acomp-' + x.id] || null;
    if (!foto) { LS.set('filaAcomp', LS.get('filaAcomp', []).filter((y) => y.id !== x.id)); aviso('Um acompanhamento perdeu a fotografia no telefone e não foi gravado. Registe-o de novo.', 'erro'); continue; }
    const caminho = `${S.perfil.id}/acomp-${x.id}.jpg`;
    const up = await sb.storage.from('rega-fotos').upload(caminho, foto, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; marcarRecusa('filaAcomp', x, erroFoto(up.error), 'rega-fotos'); continue; }
    const arg = { p_id: x.id, p_area: x.area_id, p_feito_em: x.feito_em, p_lat: x.lat, p_lon: x.lon, p_precisao: x.precisao_m, p_distancia: x.distancia_m, p_foto: caminho, p_obs: x.observacao };
    const r = x.actividade ? await sb.rpc('gravar_acompanhamento2', { ...arg, p_actividade: x.actividade, p_outra: x.actividade_outra || null }) : await sb.rpc('gravar_acompanhamento', arg);   // v277
    if (r.error && erroPassageiro(r.error)) return r.error.message;
    if (r.error) { marcarRecusa('filaAcomp', x, r.error, 'acompanhamentos'); continue; }
    LS.set('filaAcomp', LS.get('filaAcomp', []).filter((y) => y.id !== x.id));
    try { await FOTOS.apagar('acomp-' + x.id); } catch {}
  }
  return null;
}
// ---------- Inventário de plantas mórbidas (v251, 21/11/2026, Valdo: "Sim"; método do Paulo Dias de 20/11/2026) ----------
// Em cada campo visitado, o técnico ou o supervisor observa uma amostra de plantas e conta as mórbidas (plantas fracas, estioladas
// por falta de água, que recebem 20 L em cada rega). % = mórbidas ÷ amostra × 100. Duas fotografias obrigatórias: o campo com as
// plantas mórbidas e a amostra; o técnico com o activista. GPS no campo (como o acompanhamento). Valdo: "sairmos dos relatórios
// manuais e WhatsApp para os sistemas". Sem rede: fila filaMorb; fotografias no telefone (IndexedDB morb-<id>-campo / -equipa).
const podeMorb = () => PODE_COORD.includes(S.perfil?.papel) && !S.perfil?.so_teste;
const pctMorb = (m, n) => (n > 0 ? Math.round((100 * m) / n) : null);
function ecraMorbidas(id, r) {
  const a = S.areas.find((x) => x.id === id); if (!a || !podeMorb()) return;
  S.morbFotos = { campo: null, equipa: null }; if (!r) LS.del('rascMorb');
  // v254 (21/11/2026, Valdo): a app diz quantas plantas verificar (amostra de Cochran, como a monitoria, a partir das plantas no campo)
  // e a pessoa escolhe o percurso que usou (X, W, Z, Diagonal). Número de plantas da base (vivas, senão mudas plantadas); corrige-se no campo.
  S.morbP = { metodo: r?.metodo || null, N: r?.N != null ? Number(r.N) || 0 : plantasN(a), Ncorr: !!r?.Ncorr, nMexido: !!r?.nMexido };
  const N0 = plantasN(a);
  const prev = (k) => `<img id="mb-p${k}" alt="" style="display:none;width:100%;max-height:160px;object-fit:cover;border-radius:10px;margin-top:6px">`;
  folha(`<h2>🩺 Inventário de plantas mórbidas</h2>${r?.camara ? AVISO_CAMARA : ''}
    <p class="pequeno">${esc(a.produtor)} · ${esc(a.pr)}-${a.area_n ?? '—'} · ${esc(a.comunidade)}${a.activista_id ? ` · <span class="sem-trad">${esc(nomeAct(a.activista_id))}</span>` : ''}</p>
    <p class="pequeno">Observe uma amostra de plantas do campo e conte as plantas mórbidas: fracas, estioladas por falta de água. Estas plantas recebem 20 L em cada rega.</p>
    <div class="cartao" style="margin-top:6px"><div class="lin"><span>Plantas no campo</span><b id="mb-Nv">${S.morbP.N ? num(S.morbP.N) : '—'}</b></div>
      <p class="pequeno" id="mb-Nfonte" style="margin:4px 0 0">${N0 ? `Da base (${plantasTxt(a)}).` : 'A base não tem o número de plantas deste campo. Conte as plantas e escreva o número.'}</p>
      <div id="mb-Nedit" ${N0 && !S.morbP.Ncorr ? 'hidden' : ''}><label>Plantas que existem hoje no campo<input id="mb-N" type="number" inputmode="numeric" min="1" max="50000" value="${S.morbP.N || ''}"></label></div>
      ${N0 && !S.morbP.Ncorr ? '<button class="chip" id="mb-Nmudar" style="margin-top:6px">O número de plantas mudou? Corrigir</button>' : ''}
      <div class="lin" style="margin-top:6px"><span>Plantas a verificar</span><b id="mb-alvo">—</b></div></div>
    <label>Percurso que vai usar no campo (obrigatório)</label>${escolha('mb-metodo', Object.keys(METODOS).map((k) => [k, k]))}
    <div id="mb-desenho" style="display:flex;gap:12px;align-items:center;margin-top:8px"></div>
    <label>Plantas observadas (amostra)<input id="mb-n" type="number" inputmode="numeric" min="1" max="5000"></label>
    <div id="mb-nmsg"></div>
    <label>Destas, plantas mórbidas<input id="mb-m" type="number" inputmode="numeric" min="0" max="5000"></label>
    <div id="mb-pct"></div>
    ${campoFoto('mb-fc', 'Fotografia do campo com as plantas mórbidas e a amostra (obrigatória)')}${prev('c')}
    ${campoFoto('mb-fe', 'Fotografia do técnico com o activista (obrigatória)')}${prev('e')}
    <textarea id="mb-obs" rows="2" placeholder="Observação (opcional)"></textarea>
    <div id="mb-msg"></div>
    <button class="btn" id="mb-gravar" onclick="gravarMorb('${esc(id)}')">Gravar</button><button class="btn sec" onclick="LS.del('rascMorb');abrirFicha('${esc(id)}')">Cancelar</button>`);
  if (r) { if (r.n != null && r.n !== '') $('#mb-n').value = r.n; if (r.m != null) $('#mb-m').value = r.m; if (r.obs) $('#mb-obs').value = r.obs; }
  const guardar = () => { rascGuardar('rascMorb', { perfil: S.perfil?.id, area: id, n: $('#mb-n').value, m: $('#mb-m').value, obs: $('#mb-obs').value,
    metodo: S.morbP.metodo, N: S.morbP.N, Ncorr: S.morbP.Ncorr, nMexido: S.morbP.nMexido }); amostraMorbEcra(); pctMorbEcra(); };
  ['#mb-m', '#mb-obs'].forEach((k) => $(k).addEventListener('input', guardar));
  $('#mb-n').addEventListener('input', () => { S.morbP.nMexido = true; guardar(); });
  $('#mb-N').addEventListener('input', () => { S.morbP.N = parseInt($('#mb-N').value, 10) || 0; S.morbP.Ncorr = true; $('#mb-Nv').textContent = S.morbP.N ? num(S.morbP.N) : '—';
    $('#mb-Nfonte').textContent = 'Corrigido no campo. A app recalcula as plantas a verificar.'; guardar(); });
  if ($('#mb-Nmudar')) $('#mb-Nmudar').onclick = () => { $('#mb-Nedit').hidden = false; $('#mb-Nmudar').remove(); $('#mb-N').focus(); };
  if (S.morbP.Ncorr) $('#mb-Nfonte').textContent = 'Corrigido no campo. A app recalcula as plantas a verificar.';
  document.querySelectorAll('#mb-metodo .chip').forEach((b) => { b.classList.toggle('on', b.dataset.v === S.morbP.metodo); b.onclick = () => {
    document.querySelectorAll('#mb-metodo .chip').forEach((x) => x.classList.toggle('on', x === b)); S.morbP.metodo = b.dataset.v; guardar(); }; });
  guardar();
  const mostrar = (k, foto) => { const img = $('#mb-p' + (k === 'campo' ? 'c' : 'e')); if (!img) return; if (foto) { img.src = URL.createObjectURL(foto); img.style.display = ''; } else img.style.display = 'none'; };
  for (const [k, cid] of [['campo', 'mb-fc'], ['equipa', 'mb-fe']]) {
    ligarFoto(cid, 'rascMorb', async (foto) => { S.morbFotos[k] = foto; mostrar(k, foto); if (foto) { try { await FOTOS.guardar('morbr-' + k, foto); rascGuardar('rascMorb', { ['f_' + k]: true }); } catch {} } });
    if (r?.['f_' + k]) FOTOS.ler('morbr-' + k).then((f) => { if (f && $('#mb-fc')) { S.morbFotos[k] = f; mostrar(k, f); } }).catch(() => {});
  }
}
// Amostra do inventário (21/11/2026, Valdo: "Vamos usar a amostragem mais segura"): Cochran 95 %, com p = 50 % (a proporção de
// plantas mórbidas não é conhecida; 50 % dá a amostra maior) e correcção para população finita. Margem ±5 % desde a v304
// (01/12/2026, Valdo: "5%"; antes ±15 %): 50 plantas → 45, 165 → 116, 300 → 169, 1000 → 278. A monitoria continua com ±15 %.
const MORB_MARGEM = 0.05;
const amostraMorb = (N) => tamanhoAmostra(N, 0.5, MORB_MARGEM);
// plantas a verificar (amostra de Cochran, como a monitoria) e o desenho do percurso; o nº de plantas observadas começa com esse número
function amostraMorbEcra() {
  const P = S.morbP, e = $('#mb-alvo'); if (!P || !e) return;
  const alvo = amostraMorb(P.N);
  e.innerHTML = alvo ? (alvo >= P.N ? `${num(alvo)} <span>(todas)</span>` : `${num(alvo)} <span>de</span> ${num(P.N)}`) : '—';
  if (alvo && !P.nMexido && $('#mb-n')) $('#mb-n').value = alvo;
  $('#mb-desenho').innerHTML = P.metodo ? desenhoMetodo(P.metodo) + `<p class="pequeno" style="margin:0">Siga o percurso ${esc(P.metodo)} e observe as plantas a intervalos regulares${alvo && P.N > alvo ? ` (cerca de 1 em cada ${Math.max(1, Math.round(P.N / alvo))})` : ' (todas as plantas)'}.</p>` : '';
  const n = parseInt($('#mb-n')?.value, 10), w = $('#mb-nmsg');
  if (w) w.innerHTML = alvo && n > 0 && n < alvo ? `<div class="msg info"><span>Observou menos plantas do que as plantas a verificar</span> (${num(alvo)}). <span>Se puder, observe mais plantas.</span></div>` : '';
}
function pctMorbEcra() {
  const n = parseInt($('#mb-n')?.value, 10), m = parseInt($('#mb-m')?.value, 10), e = $('#mb-pct'); if (!e) return;
  if (!(n > 0) || isNaN(m)) { e.innerHTML = ''; return; }
  e.innerHTML = m > n ? '<div class="msg erro">As plantas mórbidas não podem passar as plantas observadas.</div>'
    : `<div class="msg info">🩺 <b>${pctMorb(m, n)} %</b> <span>de plantas mórbidas</span> (${num(m)} <span>de</span> ${num(n)})</div>`;
}
async function gravarMorb(id) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  const n = parseInt($('#mb-n').value, 10), m = parseInt($('#mb-m').value, 10), msg = (t) => { $('#mb-msg').innerHTML = `<div class="msg erro">${t}</div>`; };
  if (!S.morbP?.metodo) return msg('Escolha o percurso que usou no campo (X, W, Z ou Diagonal).');
  if (!(S.morbP.N >= 1)) return msg('Escreva o número de plantas que existem hoje no campo.');
  if (!(n >= 1)) return msg('Escreva o número de plantas observadas.');
  if (isNaN(m) || m < 0) return msg('Escreva o número de plantas mórbidas (0 se nenhuma).');
  if (m > n) return msg('As plantas mórbidas não podem passar as plantas observadas.');
  if (!S.morbFotos?.campo) return msg('Tire a fotografia do campo com as plantas mórbidas e a amostra.');
  if (!S.morbFotos?.equipa) return msg('Tire a fotografia do técnico com o activista.');
  $('#mb-gravar').disabled = true; $('#mb-msg').innerHTML = '<p class="pequeno">A ler o GPS…</p>';
  let g; try { g = await validarPosicao(a); } catch (e) { $('#mb-gravar').disabled = false; return msg(esc(e.message)); }
  if (g.valido === false) { $('#mb-gravar').disabled = false; return msg(`Está a ${g.dist} m do campo. O inventário regista-se no campo (até ${g.poligono ? CFG.margemPoligono + ' m da borda' : CFG.margemGPS + ' m'}).${dicaGpsFraco(g)}`); }
  const x = { id: crypto.randomUUID(), area_id: id, data: hojeISO(), feito_em: new Date().toISOString(), amostra: n, morbidas: m, lat: g.lat, lon: g.lon, precisao_m: g.precisao, distancia_m: g.dist, observacao: $('#mb-obs').value.trim() || null,
    metodo: S.morbP.metodo, plantas_campo: S.morbP.N, plantas_alvo: amostraMorb(S.morbP.N) || null, campo_corrigido: !!S.morbP.Ncorr };
  for (const k of ['campo', 'equipa']) { try { await FOTOS.guardar(`morb-${x.id}-${k}`, S.morbFotos[k]); } catch { S.fotosMem = { ...(S.fotosMem || {}), [`morb-${x.id}-${k}`]: S.morbFotos[k] }; } }
  const f = LS.get('filaMorb', []); f.push(x); LS.set('filaMorb', f); LS.del('rascMorb');
  try { await FOTOS.apagar('morbr-campo'); await FOTOS.apagar('morbr-equipa'); } catch {}
  actSync(); aviso(`Inventário registado: ${pctMorb(m, n)} % de plantas mórbidas.`, 'ok'); abrirFicha(id); sincronizar(true);
}
const morbLocais = (id) => LS.get('filaMorb', []).filter((x) => !id || x.area_id === id).map((x) => ({ ...x, quem: S.perfil?.nome, meu: true, local: true }));
function linhaMorb(c) {
  const ft = (cam, t) => (cam && fotoVisivel(cam) ? ` <button class="chip" onclick="verFoto('rega-fotos','${esc(cam)}','${esc(t)}')">📷 ${t}</button>` : '');
  const rem = c.meu ? ` <button class="chip" onclick="removerMorb('${esc(c.id)}')">Remover (engano)</button>` : '';
  return `<div class="pequeno" style="padding:4px 0;border-bottom:1px solid var(--linha,#e5e5e5)">🩺 <b>${fmtData(c.data)}</b> · <span class="sem-trad">${esc(c.quem || '?')}</span>: <b>${pctMorb(c.morbidas, c.amostra)} %</b> (${num(c.morbidas)} <span>de</span> ${num(c.amostra)} <span>plantas observadas</span>)${c.metodo ? ` · <span>percurso</span> ${esc(c.metodo)}` : ''}${c.plantas_alvo ? ` · <span>a verificar:</span> ${num(c.plantas_alvo)}` : ''}${c.observacao ? ` · <span class="sem-trad">${esc(c.observacao)}</span>` : ''}${c.local ? ' · <span>no telefone</span>' : ''}${ft(c.foto_campo, 'Campo')}${ft(c.foto_equipa, 'Técnico e activista')}${rem}</div>`;
}
async function morbidasDoCampo(id) {
  const loc = morbLocais(id); let serv = [];
  if (navigator.onLine) { try { const r = await sb.rpc('inventarios_morbidas_campo', { p_area: id }); if (!r.error && Array.isArray(r.data)) serv = r.data; } catch {} }
  const el = $('#f-morb'); if (!el || S.fichaAberta !== id) return;
  const l = [...loc, ...serv.filter((y) => !loc.some((z) => z.id === y.id))];
  el.innerHTML = l.length ? `<div class="cartao" style="margin-top:10px"><h3 style="font-size:14px;margin:0 0 4px">🩺 Inventários de plantas mórbidas</h3>${l.map(linhaMorb).join('')}</div>` : '';
}
async function removerMorb(cid) {
  if (!confirm('Remover este inventário (registo feito por engano)?')) return;
  const loc = LS.get('filaMorb', []), x = loc.find((y) => y.id === cid);
  if (x) { LS.set('filaMorb', loc.filter((y) => y.id !== cid)); for (const k of ['campo', 'equipa']) { try { await FOTOS.apagar(`morb-${cid}-${k}`); } catch {} } actSync(); return abrirFicha(x.area_id); }
  if (!navigator.onLine) return aviso('Precisa de rede para remover um inventário já enviado.', 'erro');
  const r = await sb.rpc('remover_inventario_morbidas', { p_id: cid }); if (r.error) return aviso(r.error.message, 'erro');
  aviso('Inventário removido.', 'ok'); if (S.fichaAberta) abrirFicha(S.fichaAberta);
}
async function enviarMorb() {
  L: for (const x of LS.get('filaMorb', [])) {
    const fotos = {};
    for (const k of ['campo', 'equipa']) { let f = null; try { f = await FOTOS.ler(`morb-${x.id}-${k}`); } catch {} fotos[k] = f || S.fotosMem?.[`morb-${x.id}-${k}`] || null; }
    if (!fotos.campo || !fotos.equipa) { LS.set('filaMorb', LS.get('filaMorb', []).filter((y) => y.id !== x.id)); aviso('Um inventário de plantas mórbidas perdeu as fotografias no telefone e não foi gravado. Registe-o de novo.', 'erro'); continue; }
    const cam = { campo: `${S.perfil.id}/morb-${x.id}-campo.jpg`, equipa: `${S.perfil.id}/morb-${x.id}-equipa.jpg` };
    for (const k of ['campo', 'equipa']) { const up = await sb.storage.from('rega-fotos').upload(cam[k], fotos[k], { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; marcarRecusa('filaMorb', x, erroFoto(up.error), 'rega-fotos'); continue L; } }
    const base = { p_id: x.id, p_area: x.area_id, p_feito_em: x.feito_em, p_amostra: x.amostra, p_morbidas: x.morbidas, p_lat: x.lat, p_lon: x.lon,
      p_precisao: x.precisao_m, p_distancia: x.distancia_m, p_foto_campo: cam.campo, p_foto_equipa: cam.equipa, p_obs: x.observacao };
    // v254: com o percurso e as plantas a verificar; um registo da v251–v253 ainda na fila (sem percurso) vai pela função antiga
    const r = x.metodo ? await sb.rpc('gravar_inventario_morbidas2', { ...base, p_metodo: x.metodo, p_plantas_campo: x.plantas_campo ?? null, p_plantas_alvo: x.plantas_alvo ?? null, p_campo_corrigido: !!x.campo_corrigido })
      : await sb.rpc('gravar_inventario_morbidas', base);
    if (r.error && erroPassageiro(r.error)) return r.error.message;
    if (r.error) { marcarRecusa('filaMorb', x, r.error, 'inventarios_morbidas'); continue; }
    LS.set('filaMorb', LS.get('filaMorb', []).filter((y) => y.id !== x.id));
    for (const k of ['campo', 'equipa']) { try { await FOTOS.apagar(`morb-${x.id}-${k}`); } catch {} }
    S._morbEnviado = true;
  }
  if (S._morbEnviado) { S._morbEnviado = false; carregarNMorb().catch(() => {}); }
  if (S._crEnviado) { S._crEnviado = false; carregarCr().catch(() => {}); }   // v279
  return null;
}
// v252 (21/11/2026, Valdo: "Sim"): campos com inventário na lista (filtro e etiqueta), no mapa (🩺) e a partir da tabela do painel.
// Conta do servidor (morbidas_por_campo, guardada no telefone) e os inventários ainda no telefone (o mais recente ganha).
const VER_MORB = ['tecnico', 'supervisor', 'gestor', 'director', 'me', 'cliente'];
const verMorb = () => VER_MORB.includes(S.perfil?.papel);
function infoMorb(id) {
  if (!verMorb()) return null;
  const sv = (S.nMorb || {})[id] || null, loc = morbLocais(id).sort((a, b) => String(b.feito_em).localeCompare(String(a.feito_em)));
  if (!sv && !loc.length) return null;
  const u = loc[0] && (!sv || String(loc[0].data) >= String(sv.ultima)) ? { ultima: loc[0].data, amostra: loc[0].amostra, morbidas: loc[0].morbidas } : sv;
  return { n: (sv?.n || 0) + loc.length, ultima: u.ultima, pct: pctMorb(u.morbidas, u.amostra) };
}
function tagMorb(id) {
  const m = infoMorb(id); if (!m) return '';
  return `<span class="tag t-plantas">🩺 ${m.pct} % <span>mórbidas</span> · ${fmtData(m.ultima)}</span>`;
}
async function carregarNMorb() {
  if (!verMorb() || !navigator.onLine) return;
  const r = await sb.rpc('morbidas_por_campo');
  if (!r.error && Array.isArray(r.data)) { S.nMorb = Object.fromEntries(r.data.map((x) => [x.area_id, { n: x.n, ultima: x.ultima, amostra: x.amostra, morbidas: x.morbidas }])); LS.set('nMorb', S.nMorb); if ($('#e-lista')?.classList.contains('on')) desenharLista(); desenharMapa(); }
}
// chamado pela tabela do painel (iframe da mesma origem): abre a ficha do campo por cima do painel
function abrirCampoDoPainel(id) {
  if (!S.areas.some((x) => x.id === id)) { aviso('Este campo não está no seu telefone (saiu da rega ou não é dos campos que vê).', 'erro'); return false; }
  abrirFicha(id); return true;
}
// ---------- Cava-roda e mulching quando não há rega (ramo cc-manutencao, decisões do Valdo de 13–14/11/2026) ----------
// Quando falta o tuk-tuk, ou por outra razão não há rega, a equipa faz cava-roda e mulching nos campos da sua lista (ou em apoio).
// Segue o padrão da rega: motivo → (início do dia) → entrada com GPS e fotografia → fotografia durante → saída com GPS, plantas com
// cava-roda e com mulching feitas hoje e fotografia. Conta como dia de trabalho. Não se começa depois das 15:30; a que está em curso
// pode ser terminada. Pode ser no mesmo dia que uma rega (antes ou depois), mas nunca as duas em curso ao mesmo tempo.
// Técnico, supervisor e gestor podem registar pela equipa (motivo obrigatório). Funciona sem rede (fila filaAct, fotografias em IndexedDB).
// Fim do trabalho no campo (Valdo, 14/11/2026): depois das 15:30 não se começa nada novo (rega nem cava-roda), salvo com «horas extras»
// activadas pelo técnico, pelo supervisor ou pelo gestor para essa equipa nesse dia. O que está em curso pode ser terminado. «Fechar o dia» fica às 18:00.
// Só vale para o que conta para a equipa (regas reais e cava-roda); as regas de teste do técnico/supervisor não têm limite.
const HORA_LIMITE_INICIO = '15:00';
const ACT_HORA_LIMITE = HORA_LIMITE_INICIO;
const MOTIVOS_ACT = [['tuk_tuk', 'O tuk-tuk não chegou'], ['avaria_tuk_tuk', 'Tuk-tuk avariado ou sem combustível'], ['avaria_camiao', 'Camião avariado'],
  ['sem_agua', 'Sem água na fonte ou no poço'], ['chuva', 'Choveu: não foi preciso regar'], ['material', 'Falta de material (bidões, regadores)'], ['outro', 'Outro motivo']];
const MANUT_COM_ACT = ['Quiwia', 'Farol'];   // só para o aviso no ecrã; quem decide é o servidor (manutencao_comunidades)
const FOTOS_ACT = { entrada: 'Fotografia do início', durante: 'Fotografia durante o trabalho', saida: 'Fotografia do fim' };
const actCurso = () => LS.get('actCurso');
const filaAct = () => LS.get('filaAct', []) || [];
const horaMinMaputo = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Maputo', hour12: false }).slice(0, 5);   // «HH:MM»
// na simulação pode-se escolher a hora (sessionStorage rega.demo.hora, «HH:MM»), para mostrar antes e depois das 15:30 a qualquer hora
// na simulação pode-se escolher a hora (sessionStorage rega.demo.hora, «HH:MM»); vale para a rega e para a cava-roda
const horaSimulada = () => { if (window.DEMO) { try { const h = sessionStorage.getItem('rega.demo.hora'); if (/^\d\d:\d\d$/.test(h || '')) return h; } catch {} } return null; };
const horaTrabalho = () => (typeof window.__HORA_TESTE === 'string' ? window.__HORA_TESTE : null) || horaSimulada() || horaMinMaputo();   // __HORA_TESTE: só nos testes
const dentroHora = () => horaTrabalho() <= HORA_LIMITE_INICIO;
const actDentroHora = dentroHora;
// horas extras de hoje para uma equipa: do servidor (LS horasExtras) ou activadas neste telefone e ainda por enviar
const horasExtras = (act, dia = hojeISO()) => !act ? null : (LS.get('horasExtras', []) || []).find((h) => h.activista_id === act && h.data === dia)
  || (LS.get('filaAlt', []) || []).filter((x) => x.tipo === 'horas_extras' && x.activista_id === act && x.data === dia).map((x) => ({ ...x, por: S.perfil?.nome, em: x.em, local: true }))[0] || null;
const podeComecar = (act) => dentroHora() || !!horasExtras(act);
const actDe = (a) => (souActivista() ? S.perfil?.activista_id : a?.activista_id);
const textoHorasExtras = (h) => `⏰ <span>Horas extras hoje, activadas por</span> <b class="sem-trad">${esc(h.por || '')}</b> <span>às</span> ${fmtHora(h.em)}${h.local ? ' (<span>por enviar</span>)' : ''}`;
const MSG_DEPOIS = 'Depois das 15:00 não se começa uma rega nem cava-roda e mulching. Só com horas extras activadas pelo técnico, pelo supervisor ou pelo gestor para esta equipa, hoje.';
async function carregarHorasExtras() {
  if (!navigator.onLine) return;
  try { const r = await sb.rpc('horas_extras_lista'); if (!r.error && Array.isArray(r.data)) LS.set('horasExtras', r.data); } catch {}
}
// técnico/supervisor: activar as horas extras de uma equipa para hoje (funciona sem rede; fica quem activou e a hora)
const podeActivarHE = () => ['tecnico', 'supervisor', 'gestor'].includes(S.perfil?.papel) && !S.perfil?.so_teste;   // gestor: 15/11/2026, Valdo
function activarHorasExtras(act) {
  if (!podeActivarHE() || horasExtras(act)) return;
  if (!confirm(`Activar horas extras hoje para a equipa de ${nomeAct(act)}? Depois das 15:00 a equipa pode começar regas e cava-roda e mulching. Fica registado que foi activado por si, a esta hora.`)) return;
  const f = LS.get('filaAlt', []); f.push({ id: crypto.randomUUID(), tipo: 'horas_extras', he_id: crypto.randomUUID(), activista_id: act, data: hojeISO(), em: new Date().toISOString() }); LS.set('filaAlt', f);
  actSync(); sincronizar(true); aviso('Horas extras activadas.', 'ok'); if ($('#e-hoje')?.classList.contains('on')) desenharHoje();
}
// cancelar as horas extras de hoje (v244, 17/11/2026, sugestão do Essumaila: activadas por engano). Por enviar: sai da fila; já no servidor: precisa de rede
const botaoCancelarHE = (act) => podeActivarHE() && horasExtras(act) ? ` <button class="chip he-cancel" onclick="cancelarHorasExtras('${esc(act)}')">✕ <span>Cancelar (engano)</span></button>` : '';
async function cancelarHorasExtras(act) {
  const h = horasExtras(act); if (!h || !podeActivarHE()) return;
  if (!confirm(`Cancelar as horas extras de hoje da equipa de ${nomeAct(act)}? Só se a equipa ainda não começou nenhuma rega nem cava-roda e mulching depois das 15:00.`)) return;
  const redesenhar = () => { if ($('#e-hoje')?.classList.contains('on')) desenharHoje(); if (S.fichaAberta && $('#folha')?.classList.contains('on') && $('#he-ficha')) abrirFicha(S.fichaAberta); };
  if (h.local) {
    LS.set('filaAlt', (LS.get('filaAlt', []) || []).filter((x) => !(x.tipo === 'horas_extras' && x.activista_id === act && x.data === h.data)));
    actSync(); aviso('Horas extras canceladas.', 'ok'); redesenhar(); return;
  }
  if (!navigator.onLine) { aviso('Sem rede: para cancelar as horas extras é preciso ter rede.', 'erro'); return; }
  try {
    const r = await sb.rpc('cancelar_horas_extras', { p_id: h.id });
    if (r.error) throw r.error;
    LS.set('horasExtras', (LS.get('horasExtras', []) || []).filter((x) => x.id !== h.id));
    aviso('Horas extras canceladas.', 'ok'); redesenhar();
  } catch (e) {
    const m = String(e?.message || e);
    aviso(semRede(e) ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : /já começou trabalho/.test(m) ? 'A equipa já começou trabalho depois das 15:00: as horas extras não se podem cancelar.' : m, 'erro');
  }
}
const linhaHorasExtras = (e) => { const h = horasExtras(e.id);
  return h ? `<div class="pequeno he-ok" style="margin:0 0 6px 8px">${textoHorasExtras(h)}${botaoCancelarHE(e.id)}</div>`
    : podeActivarHE() ? `<div style="margin:0 0 6px 8px"><button class="chip he-btn" onclick="activarHorasExtras('${esc(e.id)}')">⏰ <span>Activar horas extras hoje</span></button></div>` : ''; };
// quem pode: o activista nos campos da sua lista ou em apoio; técnico/supervisor/gestor pela equipa (campo da sua lista, com activista)
function podeAct(a) {
  if (!a || S.perfil?.so_teste) return false;
  if (souActivista()) return !!S.perfil.activista_id && (a.activista_id === S.perfil.activista_id || !!apoioMeu(a.id));
  return podeTecEquipa(a) || podeSemEquipa(a);
}
function botaoAct(a) {
  if (!podeAct(a)) return '';
  if (!podeComecar(actDe(a))) return `<p class="pequeno" style="margin:6px 0;text-align:center">🌱 <span>Cava-roda e mulching: depois das 15:00 só com horas extras.</span></p>`;
  return `<button class="btn ${regaOn() ? 'sec' : 'principal'}" id="b-act" onclick="ecraActMotivo('${esc(a.id)}')">🌱 <span>${regaOn() ? 'Cava-roda e mulching (sem rega)' : 'Manutenção (cava-roda e mulching)'}</span></button>${regaOn() || a.activista_id ? '' : '<p class="pequeno" style="margin:4px 0;text-align:center">Campo sem activista: fica registado sem equipa, como feito por si.</p>'}`;
}
// 1. motivo (constrangimento), sempre; e, para o técnico/supervisor, porque regista pela equipa
function ecraActMotivo(id) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  if (LS.get('emCurso')) return abrirFicha(id, '<div class="msg erro">Tem uma rega em curso. Marque primeiro a saída da rega.</div>');
  if (actCurso()) return abrirFicha(actCurso().area_id);
  if (pltCurso()) return abrirFicha(pltCurso().area_id);   // v300
  if (!podeComecar(actDe(a))) return abrirFicha(id, `<div class="msg erro">${MSG_DEPOIS}</div>`);
  if (!confirmarActRepetida(a)) return;   // v332
  const tec = !souActivista() && !!a.activista_id;   // v288: campo sem activista = sem equipa, não se pergunta porque regista pela equipa
  // v277: com a rega desligada não se pergunta porque não há rega (motivo «rega_desligada»); o activista passa logo à entrada
  if (!regaOn() && !tec) { S.actPend = { id, motivo: 'rega_desligada', motivo_texto: null, motivo_tecnico: null }; return actEntrada(id); }
  const sr = !regaOn();
  folha(`<h2>🌱 Cava-roda e mulching</h2><p class="pequeno"><span class="sem-trad">${esc(a.produtor || '')} · ${esc(a.pr || '')}-${a.area_n ?? '—'}</span> · ${esc(a.comunidade || '')}</p>
    <div class="msg info"><span>${sr ? 'Conta como dia de trabalho. Fotografia no início, durante e no fim, e o GPS no campo.' : 'Quando não há rega, a equipa faz cava-roda e mulching nos campos. Conta como dia de trabalho. Como na rega: fotografia no início, durante e no fim, e o GPS no campo.'}</span></div>
    ${tec ? `<div class="msg info"><span>Fica registado em nome da equipa de</span> <b class="sem-trad">${esc(nomeAct(a.activista_id))}</b>, <span>como feito por si.</span></div>` : ''}
    ${sr ? '' : `<label>Porque não há rega agora? (obrigatório)</label><div class="chips" id="ac-mot">${MOTIVOS_ACT.map(([k, t]) => `<button class="chip" data-k="${k}">${t}</button>`).join('')}</div>
    <textarea id="ac-mtx" rows="2" placeholder="Observação (obrigatória em «Outro motivo» e na falta de material)"></textarea>`}
    ${tec ? `<label>Porque regista pela equipa? (obrigatório)</label><div class="chips" id="ac-tec">${MOTIVOS_TEC.slice(0, 2).concat('Outro motivo').map((m, k) => `<button class="chip" data-k="${k}">${m}</button>`).join('')}</div>
      <textarea id="ac-ttx" rows="2" placeholder="Explique (obrigatório em «Outro motivo»)"></textarea>` : ''}
    <button class="btn" id="ac-ok">Continuar</button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Voltar</button>`);
  ['#ac-mot', '#ac-tec'].forEach((g) => document.querySelectorAll(`${g} .chip`).forEach((b) => b.onclick = () => document.querySelectorAll(`${g} .chip`).forEach((c) => c.classList.toggle('on', c === b))));
  $('#ac-ok').onclick = () => {
    const k = sr ? 'rega_desligada' : $('#ac-mot .chip.on')?.dataset.k, txt = sr ? '' : $('#ac-mtx').value.trim();
    if (!k) { alert('Escolha porque não há rega.'); return; }
    if (['outro', 'material'].includes(k) && txt.length < 3) { alert('Escreva o motivo.'); return; }
    let mtec = null;
    if (tec) {
      const t = $('#ac-tec .chip.on')?.dataset.k, tt = $('#ac-ttx').value.trim();
      if (t == null) { alert('Escolha porque regista pela equipa.'); return; }
      if (+t === 2 && tt.length < 3) { alert('Escreva porque regista pela equipa.'); return; }
      mtec = (+t === 2 ? 'Outro motivo' : MOTIVOS_TEC[+t]) + (tt ? ': ' + tt : '');
    }
    S.actPend = { id, motivo: k, motivo_texto: txt || null, motivo_tecnico: mtec };
    actEntrada(id);
  };
}
// v332 (04/12/2026, sugestão do Samugi pelo 💡): com a rega desligada o botão começa logo a entrada; depois de marcar o fim,
// um toque no mesmo campo começava outra cava-roda por engano. Campo já trabalhado hoje ou com tudo feito → confirmar antes.
function actHojeNoCampo(id) {
  const h = hojeISO();
  return [...filaAct(), ...(LS.get('actFeitas', []) || [])].filter((x) => x.area_id === id && (x.data || diaDe(x.entrada_em)) === h);
}
function confirmarActRepetida(a) {
  const hoje = actHojeNoCampo(a.id), t = totaisAct(a.id), n = plantasN(a), completo = n > 0 && t.c >= n && t.m >= n;
  if (!hoje.length && !completo) return true;
  const fim = hoje.map((x) => x.saida_em).filter(Boolean).sort().pop();
  const txt = (hoje.length ? `Já marcou cava-roda e mulching neste campo hoje${fim ? ` (fim às ${fmtHora(fim)})` : ''}.` : 'A cava-roda e o mulching deste campo já estão completos.')
    + ' Começar outra vez neste campo? Se quer ir para outro campo, toque em «Cancelar» e abra o outro campo.';
  return confirm(txt);
}
// 2. início do dia (activista) e entrada com GPS
async function actEntrada(id) {
  const a = S.areas.find((x) => x.id === id), pend = S.actPend;
  if (!a || !pend || pend.id !== id) return abrirFicha(id);
  if (!podeComecar(actDe(a))) return abrirFicha(id, `<div class="msg erro">${MSG_DEPOIS}</div>`);
  if (souActivista() && S.perfil.activista_id && !jornadaHoje()) return ecraJornada('act:' + id);   // conta como dia de trabalho
  folha(FOLHA_GPS('A confirmar que está no campo.'));
  let g; try { g = await validarPosicao(a); } catch (e) { return abrirFicha(id, `<div class="msg erro">${esc(e.message)}</div>`); }
  if (g.valido === false) return abrirFicha(id, `<div class="msg erro">Está a ${g.dist} m do campo (precisão ±${g.precisao} m). Só pode começar a cava-roda e o mulching até ${g.poligono ? CFG.margemPoligono + ' m da borda' : CFG.margemGPS + ' m'} do campo.${dicaGpsFraco(g)}</div>${campoJunto(id, g)}`);
  const apoio = apoioMeu(id);
  const x = { id: crypto.randomUUID(), area_id: id, produtor: a.produtor || null, comunidade: a.comunidade || null,
    activista_id: souActivista() ? S.perfil.activista_id : a.activista_id, motivo: pend.motivo, motivo_texto: pend.motivo_texto, motivo_tecnico: pend.motivo_tecnico,
    apoio_id: apoio ? apoio.id : null, entrada_em: new Date().toISOString(), entrada_lat: g.lat, entrada_lon: g.lon, entrada_precisao_m: g.precisao, entrada_dist_m: g.dist, fotos: {} };
  S.actPend = null; LS.set('actCurso', x);
  ecraFotoAct('entrada', `<div class="msg ok">Início marcado às ${fmtHora(x.entrada_em)}${g.dist === 0 ? ' · dentro do campo' : g.dist != null ? ` · a ${g.dist} m do campo` : ''}.</div>`);
}
// 3. fotografias (início, durante; a do fim tira-se no ecrã do fim)
async function guardarFotoAct(tipo, foto, meta) {
  const x = actCurso(); if (!x || !foto) return false;
  const k = `act-${x.id}-${tipo}`;
  try { foto = await carimbarFoto(foto, meta || { origem: null, tirada: null, fonte: null }); } catch {}
  try { await FOTOS.guardar(k, foto); } catch { S.fotosMem = { ...(S.fotosMem || {}), [k]: foto }; }
  x.fotos = { ...(x.fotos || {}), [tipo]: new Date().toISOString() }; LS.set('actCurso', x); LS.del('rascAct');
  return true;
}
function ecraFotoAct(tipo, nota = '', r = null) {
  const x = actCurso(); if (!x) return;
  const ajuda = { entrada: 'Fotografia da equipa no campo, ao começar.', durante: 'Fotografia da equipa a fazer a cava-roda ou o mulching.' }[tipo];
  folha(`${nota}${r?.camara ? AVISO_CAMARA : ''}<h2>${FOTOS_ACT[tipo]}</h2><p class="pequeno">${ajuda} <span>Obrigatória.</span></p>
    ${campoFoto('fa-foto', FOTOS_ACT[tipo])}
    <button class="btn sec" onclick="LS.del('rascAct');abrirFicha('${esc(x.area_id)}')">${tipo === 'entrada' ? 'Tirar depois' : 'Voltar'}</button>`);
  rascGuardar('rascAct', { perfil: S.perfil?.id, tipo, camara: false });
  ligarFoto('fa-foto', 'rascAct', async (foto, meta) => {
    if (!foto) return;
    await guardarFotoAct(tipo, foto, meta);
    abrirFicha(x.area_id, `<div class="msg ok">${FOTOS_ACT[tipo]} guardada.</div>`);
  });
}
// cartão na ficha com a actividade em curso
function fichaActCurso(x) {
  const f = x.fotos || {};
  const lin = (t) => `<div class="lin"><span>📷 ${FOTOS_ACT[t]}</span><b>${f[t] ? `<span style="color:var(--ok,#2e7d32)">✓ ${fmtHora(f[t])}</span> <button class="chip" onclick="ecraFotoAct('${t}')">Tirar outra</button>` : `<button class="chip" onclick="ecraFotoAct('${t}')">Tirar</button>`}</b></div>`;
  return `<div class="msg info" id="act-curso">🌱 <span>Cava-roda e mulching em curso desde</span> ${fmtHora(x.entrada_em)} · <span>${esc(nomeMotivoAct(x.motivo))}</span>${x.motivo_tecnico ? `<br>🤝 <span>Pela equipa de</span> <b class="sem-trad">${esc(nomeAct(x.activista_id))}</b>` : ''}</div>
    <div class="cartao" style="margin:8px 0"><div class="lin"><span><b>Fotografias</b></span><span class="pequeno">obrigatórias</span></div>${lin('entrada')}${lin('durante')}
    <p class="pequeno" style="margin:4px 0 0">A fotografia do fim tira-se ao marcar o fim.</p></div>
    <button class="btn aviso" id="b-act-fim" onclick="ecraFimAct()">Terminei — marcar o fim</button>
    <button class="btn sec" onclick="anularAct()">↩️ Anular (comecei por engano)</button>`;
}
// Totais feitos no campo (todos os dias, não só hoje): o servidor soma os registos (actividades_campo_lista); o telefone guarda
// essa soma (LS actTot) e junta o que ainda está na fila. Faltam = plantas vivas − feitas (nunca abaixo de 0).
function totaisAct(id) {
  const t = (LS.get('actTot', {}) || {})[id] || { c: 0, m: 0 };
  return filaAct().filter((x) => x.area_id === id).reduce((r, x) => ({ c: r.c + (x.cavaroda || 0), m: r.m + (x.mulching || 0) }), { c: t.c || 0, m: t.m || 0 });
}
function somarActTot(id, c, m) { const o = LS.get('actTot', {}) || {}, t = o[id] || { c: 0, m: 0 }; o[id] = { c: (t.c || 0) + c, m: (t.m || 0) + m }; LS.set('actTot', o); }
// «Cava-roda: feitas A de B · faltam C» / «Cava-roda completa»
function linhaFaltaAct(rot, completo, feitas, n) {
  if (!n) return `<div class="lin"><span>${rot}</span><b><span>feitas</span> ${num(feitas)}</b></div>`;
  return feitas >= n ? `<div class="lin act-falta"><span>${rot}</span><b style="color:var(--ok,#2e7d32)">✓ <span>${completo}</span> (${num(Math.min(feitas, n))} <span>de</span> ${num(n)})</b></div>`
    : `<div class="lin act-falta"><span>${rot}</span><b><span>feitas</span> ${num(feitas)} <span>de</span> ${num(n)} · <span>faltam</span> ${num(n - feitas)}</b></div>`;
}
const resumoFaltaAct = (a) => { const t = totaisAct(a.id), n = plantasN(a);
  return linhaFaltaAct('Cava-roda:', 'Cava-roda completa', t.c, n) + linhaFaltaAct('Mulching:', 'Mulching completo', t.m, n); };
// v321 (03/12/2026, Valdo): números da cava-roda e do mulching diferentes no mesmo dia → motivo obrigatório
const MOTIVOS_DIF_ACT = [['material', 'Faltou material de mulching'], ['cover', 'Refizemos o mulching (cover) em plantas que já tinham'], ['outro', 'Outro motivo']];
const nomeDifAct = (k) => (MOTIVOS_DIF_ACT.find((m) => m[0] === k) || [k, k])[1];
const MOTIVOS_MUL_CONC = [['material', 'Faltou material de mulching'], ['outro', 'Outro motivo']];
const nomeMotivoAct = (k) => k === 'rega_desligada' ? 'Actividade do dia (sem rega)' : (MOTIVOS_ACT.find((m) => m[0] === k) || [k, k])[1];   // v277
function anularAct() {
  const x = actCurso(); if (!x) return;
  if (!confirm('Anular a cava-roda e o mulching em curso? Nada fica registado.')) return;
  for (const t of Object.keys(x.fotos || {})) FOTOS.apagar(`act-${x.id}-${t}`).catch(() => {});
  LS.del('actCurso'); LS.del('rascAct'); problemaApp('actividade_anulada', 'Cava-roda e mulching anulados', { area: x.area_id, entrada: x.entrada_em });
  abrirFicha(x.area_id);
}
// 4. fim: plantas feitas hoje, pessoas, observação, fotografia e GPS
function ecraFimAct(msg = '', r = null) {
  const x = actCurso(); if (!x) return;
  const a = S.areas.find((y) => y.id === x.area_id);
  if (!a) return fichaEmCursoFora(x.area_id);
  if (!x.fotos?.entrada || !x.fotos?.durante) { alert('Tire primeiro a fotografia do início e a fotografia durante o trabalho.'); return abrirFicha(x.area_id); }
  const n = plantasN(a), man = MANUT_COM_ACT.includes(a.comunidade), rs = x.rascFim || {};
  const pess = rs.pessoas ?? (x.motivo_tecnico ? presTec(x.activista_id)?.pessoas : jornadaHoje()?.pessoas) ?? '';
  S.actFoto = null;
  folha(`${msg}${r?.camara ? AVISO_CAMARA : ''}<h2>🌱 <span>Fim da cava-roda e do mulching</span></h2><p class="pequeno"><span class="sem-trad">${esc(a.produtor || '')} · ${esc(a.pr || '')}-${a.area_n ?? '—'}</span> · <span>início às</span> ${fmtHora(x.entrada_em)}</p>
    <p class="pequeno"><span>Plantas vivas no campo:</span> <b>${n ? num(n) : '—'}</b></p>
    <label>Plantas com cava-roda feitas hoje<input id="af-cav" type="number" inputmode="numeric" min="0" max="${n || 20000}" value="${rs.cav ?? ''}"></label>
    <label>Plantas com mulching feitas hoje<input id="af-mul" type="number" inputmode="numeric" min="0" max="${n || 20000}" value="${rs.mul ?? ''}"></label>
    <div id="af-dif"${rs.cav !== undefined && rs.cav !== '' && rs.mul !== undefined && rs.mul !== '' && String(rs.cav) !== String(rs.mul) ? '' : ' style="display:none"'}>
      <label><span>Os números são diferentes. Porquê? (obrigatório)</span></label>
      <div class="chips" id="af-dm">${MOTIVOS_DIF_ACT.map(([k, t]) => `<button class="chip${rs.dm === k ? ' on' : ''}" data-k="${k}">${t}</button>`).join('')}</div>
      <textarea id="af-dt" rows="2" placeholder="Explique (obrigatório em «Outro motivo»)">${esc(rs.dt || '')}</textarea></div>
    <div id="af-aviso"></div>
    ${man ? `<div class="msg info"><span>Em Quiwia e Farol estes números somam-se ao total da manutenção deste campo, até às plantas vivas do campo.</span></div>` : ''}
    <label>Pessoas que trabalharam neste campo<input id="af-pess" type="number" inputmode="numeric" min="1" max="30" value="${pess}"></label>
    <textarea id="af-obs" rows="2" placeholder="Observação (opcional)">${esc(rs.obs || '')}</textarea>
    ${campoFoto('af-foto', FOTOS_ACT.saida + ' (obrigatória)')}
    <img id="af-prev" alt="" style="display:none;width:100%;max-height:180px;object-fit:cover;border-radius:10px;margin-top:8px">
    <div id="af-msg"></div>
    <button class="btn" id="af-ok" onclick="marcarFimAct()">Marcar o fim e guardar</button><button class="btn sec" onclick="abrirFicha('${esc(x.area_id)}')">Voltar</button>`);
  // v321 (03/12/2026, Valdo): dois números (cava-roda e mulching do dia); se forem diferentes, a equipa diz porquê
  let dm = rs.dm || null;
  const guardar = () => { const y = actCurso(); if (!y) return; const c = $('#af-cav').value, m = $('#af-mul').value;
    $('#af-dif').style.display = c !== '' && m !== '' && parseInt(c, 10) !== parseInt(m, 10) ? '' : 'none';
    y.rascFim = { cav: c, mul: m, dm, dt: $('#af-dt').value, pessoas: $('#af-pess').value, obs: $('#af-obs').value }; LS.set('actCurso', y); avisoAct(n); };
  document.querySelectorAll('#af-dm .chip').forEach((b) => b.onclick = () => { dm = b.dataset.k; document.querySelectorAll('#af-dm .chip').forEach((x) => x.classList.toggle('on', x === b)); guardar(); });
  ['#af-cav', '#af-mul', '#af-pess', '#af-obs', '#af-dt'].forEach((s) => $(s).addEventListener('input', guardar)); avisoAct(n);
  rascGuardar('rascAct', { perfil: S.perfil?.id, tipo: 'saida', camara: false });
  ligarFoto('af-foto', 'rascAct', (foto, meta) => { S.actFoto = foto; S.actFotoMeta = meta; const img = $('#af-prev'); if (foto) { img.src = URL.createObjectURL(foto); img.style.display = ''; } else img.style.display = 'none'; });
}
function avisoAct(n) {
  const c = parseInt($('#af-cav')?.value, 10) || 0, m = parseInt($('#af-mul')?.value, 10) || 0, e = $('#af-aviso'); if (!e) return;
  if (n && (c > n || m > n)) { e.innerHTML = `<div class="msg erro"><span>Escreveu mais plantas do que as plantas vivas do campo</span> (${num(n)}). <span>Conte de novo.</span></div>`; return; }
  const x = actCurso(); if (!n || !x) { e.innerHTML = ''; return; }
  const t = totaisAct(x.area_id), fc = Math.max(0, n - t.c - c), fm = Math.max(0, n - t.m - m);
  const ant = t.c || t.m ? `<div class="pequeno"><span>Já feitas neste campo em dias anteriores:</span> <span>cava-roda</span> ${num(t.c)} · <span>mulching</span> ${num(t.m)}</div>` : '';
  const partes = [fc ? `<span>Faltam</span> ${num(fc)} <span>plantas para cava-roda</span>` : `✓ <span>Cava-roda completa</span>`, fm ? `<span>Faltam</span> ${num(fm)} <span>plantas para mulching</span>` : `✓ <span>Mulching completo</span>`];
  e.innerHTML = `<div class="msg info" id="af-falta">${partes.join(' · ')} <span>neste campo.</span>${ant}</div>`;
}
async function marcarFimAct() {
  const x = actCurso(); if (!x) return;
  const a = S.areas.find((y) => y.id === x.area_id); if (!a) return fichaEmCursoFora(x.area_id);
  const n = plantasN(a), cav = $('#af-cav').value === '' ? 0 : parseInt($('#af-cav').value, 10), mul = $('#af-mul').value === '' ? 0 : parseInt($('#af-mul').value, 10);
  const pessoas = parseInt($('#af-pess').value, 10), erro = (t) => { $('#af-msg').innerHTML = `<div class="msg erro">${t}</div>`; };
  if (!(cav >= 0) || !(mul >= 0)) return erro('Escreva números de plantas válidos.');
  if (cav + mul < 1) return erro('Escreva quantas plantas tiveram cava-roda ou mulching hoje (pelo menos 1).');
  if (n && (cav > n || mul > n)) return erro(`Escreveu mais plantas do que as plantas vivas do campo (${num(n)}). Conte de novo.`);
  const dm = cav !== mul ? (actCurso()?.rascFim?.dm || null) : null, dt = cav !== mul ? $('#af-dt').value.trim() : '';
  if (cav !== mul && !dm) return erro('Os números da cava-roda e do mulching são diferentes: escolha porquê.');
  if (dm === 'outro' && dt.length < 3) return erro('Explique porque os números são diferentes.');
  const fm = dm === 'material';
  if (!(pessoas >= 1 && pessoas <= 30)) return erro('Escreva quantas pessoas trabalharam (1 a 30).');
  if (!S.actFoto) return erro('Tire a fotografia do fim.');
  $('#af-ok').disabled = true; $('#af-msg').innerHTML = '<p class="pequeno">A ler o GPS…</p>';
  let g; try { g = await validarPosicao(a); } catch (e) { $('#af-ok').disabled = false; return erro(esc(e.message)); }
  if (g.valido === false) { $('#af-ok').disabled = false; return erro(`O fim não foi gravado. Está a ${g.dist} m do campo (precisão ±${g.precisao} m). Marque o fim no campo (até ${g.poligono ? CFG.margemPoligono + ' m da borda' : CFG.margemGPS + ' m'}).${dicaGpsFraco(g)}`); }
  await guardarFotoAct('saida', S.actFoto, S.actFotoMeta);
  const y = actCurso() || x, { fotos, rascFim, ...base } = y;
  const reg = { ...base, saida_em: new Date().toISOString(), saida_lat: g.lat, saida_lon: g.lon, saida_precisao_m: g.precisao, saida_dist_m: g.dist,
    cavaroda: cav, mulching: mul, falta_mulching: fm, dif_motivo: dm, dif_texto: dt || null, pessoas, observacao: $('#af-obs').value.trim() || null, data: y.entrada_em ? new Date(y.entrada_em).toLocaleDateString('sv-SE') : hojeISO(), fotos: Object.keys(fotos || {}) };
  const f = filaAct(); f.push(reg); LS.set('filaAct', f); LS.del('actCurso'); LS.del('rascAct'); S.actFoto = null;
  const j = jornadaHoje(); if (souActivista() && j && j.pessoas !== pessoas) { j.pessoas = pessoas; LS.set('jornada', j); }
  actSync(); aviso(`Cava-roda e mulching guardados: ${num(cav)} cava-roda · ${num(mul)} mulching.`, 'ok'); abrirFicha(x.area_id); sincronizar(true);
}
// envio: as três fotografias para rega-fotos e depois a RPC; recusado fica no telefone, marcado (como a rega, v233)
async function enviarAct() {
  L: for (const x of [...filaAct()].sort((p, q) => (p._recusa ? 1 : 0) - (q._recusa ? 1 : 0))) {
    const { _recusa, fotos, produtor, comunidade, ...p } = x, cam = {};
    for (const t of ['entrada', 'durante', 'saida']) {
      const k = `act-${x.id}-${t}`; let b = null; try { b = await FOTOS.ler(k); } catch {} b = b || S.fotosMem?.[k] || null;
      const caminho = `${S.perfil.id}/${k}.jpg`;
      if (b) { const up = await sb.storage.from('rega-fotos').upload(caminho, b, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; marcarRecusa('filaAct', x, erroFoto(up.error), 'rega-fotos'); continue L; } cam[t] = caminho; }
      else if (x._enviadas?.[t]) cam[t] = x._enviadas[t];
    }
    if (!cam.entrada || !cam.durante || !cam.saida) {
      // v260: as fotografias só se apagam depois de o servidor aceitar; sem elas, o registo pode já estar no servidor (ficou no telefone por engano)
      const q = await sb.rpc('gravar_actividade', { p: { ...p, foto_entrada: '', foto_durante: '', foto_saida: '' } });
      if (q.error && erroPassageiro(q.error)) return q.error.message;
      if (!q.error && q.data?.ja) { LS.set('filaAct', filaAct().filter((y) => y.id !== x.id)); continue; }
      marcarRecusa('filaAct', x, { code: 'FOTO', message: 'Faltam fotografias no telefone' }, 'actividades_campo'); continue;
    }
    const r = await sb.rpc('gravar_actividade', { p: { ...p, foto_entrada: cam.entrada, foto_durante: cam.durante, foto_saida: cam.saida } });
    if (r.error && erroPassageiro(r.error)) return r.error.message;
    if (r.error) { LS.set('filaAct', filaAct().map((y) => y.id === x.id ? { ...y, _enviadas: cam } : y)); marcarRecusa('filaAct', x, r.error, 'actividades_campo'); continue; }
    LS.set('filaAct', filaAct().filter((y) => y.id !== x.id)); somarActTot(x.area_id, x.cavaroda || 0, x.mulching || 0); S._crEnviado = true;
    { const sem = new Date(Date.now() - 7 * 864e5).toISOString(); LS.set('actFeitas', [...(LS.get('actFeitas', []) || []).filter((y) => (y.entrada_em || '') >= sem && y.id !== x.id), { id: x.id, area_id: x.area_id, entrada_em: x.entrada_em, saida_em: x.saida_em || null, cavaroda: x.cavaroda || 0, mulching: x.mulching || 0 }]); }   // v277: para o Hoje
    for (const t of ['entrada', 'durante', 'saida']) { try { await FOTOS.apagar(`act-${x.id}-${t}`); } catch {} }
    const ex = r.data?.excedente; if (ex && (ex.cavaroda || ex.mulching)) aviso(`Manutenção: o total do campo ${produtor || x.area_id} chegou às plantas vivas; ${num((ex.cavaroda || 0) + (ex.mulching || 0))} plantas a mais não contaram no total.`, 'info');
  }
  return null;
}
// ===== v300 (30/11/2026, Valdo: «o módulo do plantio pode ser colocado mesmo sem termos já área de 2027»): Plantio, fase 2a da Agrotecnia =====
// Só nos campos da campanha do plantio (config plantio_campanha = 2027; areas.campanha vem do NAVUNA quando as áreas de 2027 forem carregadas).
// 4 etapas, cada uma registada como a cava-roda: início com GPS e fotografia, fotografia durante, fim com a quantidade feita, as pessoas, a
// fotografia e o GPS. Na preparação das covas a app calcula os insumos pelas doses por cova (orçamento 2026-27, folha INSUMOS, tabela
// principal: calcário 0,2 kg, superfosfato 0,3 kg, hidrogel 0,02 kg; Valdo, 30/11/2026). Chegada das mudas: quantas, em que transporte
// (tuk-tuk com o código, camião ou tractor), fotografia e GPS. Tudo funciona sem rede (filas filaPlt e filaMudas).
const ETAPAS_PLT = [['demarcacao', 'Demarcação', 'Covas marcadas', '📍'], ['abertura', 'Abertura de covas', 'Covas abertas', '⛏'],
  ['preparacao', 'Preparação das covas', 'Covas preparadas', '🧪'], ['plantio', 'Plantio', 'Mudas plantadas', '🌳']];
// v335 (05/12/2026, Valdo: «A preparação e plantio devem estar juntos sempre»): regista-se num só registo, «Preparação e plantio» (uma só
// quantidade: covas preparadas e plantadas). O servidor guarda as duas etapas (preparação com os insumos, e plantio), por isso os totais
// continuam por etapa. Meta do dia (plantio_metas, por equipa): soma das partes do dia de cada etapa (quantidade ÷ meta da etapa); a
// preparação e o plantio contam como uma só tarefa (em cada campo, a maior das duas quantidades ÷ meta da preparação).
const ET_PP = 'preparacao_plantio';
const ETAPAS_REG = [ETAPAS_PLT[0], ETAPAS_PLT[1], [ET_PP, 'Preparação e plantio', 'Covas preparadas e plantadas', '🌳']];
const ETAPAS_DIA = [ETAPAS_PLT[0], ETAPAS_PLT[1], ['pp', 'Preparação e plantio', 'Covas preparadas e plantadas', '🌳']];
const etapaDia = (k) => (k === 'preparacao' || k === 'plantio' || k === ET_PP ? 'pp' : k);
const TRANSP_PLT = [['tuktuk', '🛺 Tuk-tuk'], ['camiao', '🚚 Camião'], ['tractor', '🚜 Tractor']];
const DOSES_PLT = { calcario: 0.2, superfosfato: 0.3, hidrogel: 0.02 };   // só se o telefone ainda não tem a config do servidor
// v316 (02/12/2026, Guidion: «a app está congelada»): com 1 900 campos, ler o telefone (localStorage) uma vez por campo, várias vezes por
// desenho, prendia a app vários segundos (num telefone fraco, mais de 20 s). A configuração lê-se no máximo uma vez por segundo e a lista dos
// campos do plantio calcula-se uma vez por lista de campos.
const pltCfg = () => {
  const n = Date.now(); if (S._pltC && n - S._pltC.t < 1000) return S._pltC.v;
  const c = LS.get('plantioCfg', null) || {}, v = { campanha: +(c.campanha || 2027), doses: { ...DOSES_PLT, ...(c.doses || {}) }, teste: c.teste === true };
  S._pltC = { t: n, v }; return v;
};
const campoPlantio = (a) => !!a && a.campanha != null && +a.campanha === pltCfg().campanha;
const camposPlantio = () => { const c = pltCfg().campanha, L = S.areas || []; if (S._cpC && S._cpC.a === L && S._cpC.c === c && S._cpC.n === L.length) return S._cpC.v; const v = L.filter(campoPlantio); S._cpC = { a: L, c, n: L.length, v }; return v; };
// v301 (01/12/2026, Valdo: «O plantio vai começar em Fevereiro, mas eu queria que o módulo já estivesse ligado para teste»): com o teste
// ligado (config plantio_teste), técnico, supervisor e gestor registam o plantio em qualquer campo que vêem, como teste: não conta para a
// equipa nem nos relatórios; vê-se na ficha do campo e no painel («Ver os registos de teste»). Os campos da campanha 2027 ficam reais.
const PAPEIS_PLT_TESTE = ['tecnico', 'supervisor', 'gestor'];
const pltTesteOn = () => pltCfg().teste && PAPEIS_PLT_TESTE.includes(S.perfil?.papel);
const pltTeste = (a) => !!a && !campoPlantio(a) && pltTesteOn();
const AVISO_PLT_TESTE = '<div class="msg info" id="plt-teste-av">🧪 <span>Plantio em teste: este registo não conta para a equipa nem nos relatórios. Serve para experimentar a app antes do plantio.</span></div>';
function botoesPltTeste(a) {
  if (!pltTeste(a)) return '';
  return `<div class="cartao" style="margin:8px 0" id="plt-teste-bts"><h3 style="font-size:14px;margin:0 0 4px">🌳 <span>Plantio (teste)</span></h3>
    <p class="pequeno">Para experimentar o registo do plantio neste campo. Não conta para a equipa nem nos relatórios.</p>
    <button class="btn sec" id="b-plt-t" onclick="ecraPltEtapa('${esc(a.id)}', true)">🌳 <span>Plantio: registar um teste</span></button>
    <button class="btn sec" id="b-mudas-t" onclick="ecraMudas('${esc(a.id)}', '', null, true)">🚚 <span>Chegada das mudas: registar um teste</span></button></div>`;
}
const pltCurso = () => LS.get('pltCurso');
const filaPlt = () => LS.get('filaPlt', []) || [];
const filaMudas = () => LS.get('filaMudas', []) || [];
const nomeEtapa = (k) => ([...ETAPAS_PLT, ...ETAPAS_REG, ...ETAPAS_DIA].find((e) => e[0] === k) || [k, k])[1];
const qtdEtapa = (k) => ([...ETAPAS_PLT, ...ETAPAS_REG, ...ETAPAS_DIA].find((e) => e[0] === k) || [k, k, 'Quantidade'])[2];
const FOTOS_PLT = { entrada: 'Fotografia do início', durante: 'Fotografia durante o trabalho', saida: 'Fotografia do fim' };
// insumos da preparação das covas: covas × dose por cova
const insumosPlt = (covas) => { const d = pltCfg().doses; return { calcario_kg: Math.round(covas * d.calcario * 100) / 100, superfosfato_kg: Math.round(covas * d.superfosfato * 100) / 100, hidrogel_kg: Math.round(covas * d.hidrogel * 1000) / 1000 }; };
const textoInsumos = (i) => `<span>Calcário</span> ${String(i.calcario_kg).replace('.', ',')} kg · <span>superfosfato simples</span> ${String(i.superfosfato_kg).replace('.', ',')} kg · <span>hidrogel</span> ${String(i.hidrogel_kg).replace('.', ',')} kg`;
async function carregarPltCfg() {
  try { const r = await sb.from('config').select('chave,valor').in('chave', ['plantio_campanha', 'plantio_doses', 'plantio_teste']); if (r.error || !Array.isArray(r.data)) return;
    const c = {}; for (const x of r.data) { if (x.chave === 'plantio_campanha') c.campanha = +x.valor; if (x.chave === 'plantio_doses' && x.valor) c.doses = { calcario: +x.valor.calcario, superfosfato: +x.valor.superfosfato, hidrogel: +x.valor.hidrogel }; if (x.chave === 'plantio_teste') c.teste = x.valor === true || x.valor === 'true'; }
    LS.set('plantioCfg', c); S._pltC = null; } catch {}
}
async function carregarPltTot() {
  if (!navigator.onLine || !S.perfil) return;
  if (camposPlantio().length) { try { const r = await sb.rpc('plantio_campos'); if (!r.error && Array.isArray(r.data)) { const o = {}; for (const x of r.data) o[x.area_id] = x; LS.set('pltTot', o); } } catch {} }
  if (pltTesteOn()) { try { const r = await sb.rpc('plantio_campos_teste'); if (!r.error && Array.isArray(r.data)) { const o = {}; for (const x of r.data) o[x.area_id] = x; LS.set('pltTotT', o); } } catch {} }   // v301
}
// totais do campo: servidor (pltTot) + o que ainda está no telefone
function totaisPlt(id, teste = false) {   // v301: teste = só os registos de teste (pltTotT); senão só os reais
  const t = { demarcacao: 0, abertura: 0, preparacao: 0, plantio: 0, mudas: 0, ...((LS.get(teste ? 'pltTotT' : 'pltTot', {}) || {})[id] || {}) };
  for (const x of filaPlt()) if (x.area_id === id && !!x.teste === teste) for (const k of x.etapa === ET_PP ? ['preparacao', 'plantio'] : [x.etapa]) t[k] = (t[k] || 0) + (x.quantidade || 0);
  for (const x of filaMudas()) if (x.area_id === id && !!x.teste === teste) t.mudas = (t.mudas || 0) + (x.mudas || 0);
  return t;
}
function somarPltTot(id, k, q, teste = false) { const ch = teste ? 'pltTotT' : 'pltTot', o = LS.get(ch, {}) || {}, t = o[id] || {}; for (const e of k === ET_PP ? ['preparacao', 'plantio'] : [k]) t[e] = (t[e] || 0) + q; o[id] = t; LS.set(ch, o); }
// situação do campo na vista «Plantio»: a etapa mais adiantada com trabalho
function situacaoPlt(a) {
  const s0 = situacaoPlt0(a);   // v336: área de 2027 que sobrepõe campos de campanhas anteriores: cor e nome à parte
  if (sobrepoe(a).length) return { cod: 'pltsob', txt: 'Sobrepõe campo de campanha anterior' + (s0.cod === 'pltpor' ? '' : ' · ' + s0.txt) };
  return s0;
}
const sobrepoe = (a) => (a && Array.isArray(a.sobrepoe) ? a.sobrepoe : []);
// v336: aviso na ficha do campo de 2027 que sobrepõe campos já plantados
function avisoSobrepoe(a) {
  const L = sobrepoe(a); if (!L.length) return '';
  const it = L.map((x) => { const b = (S.areas || []).find((y) => y.id === x.id); return `<li><b class="sem-trad">${esc(x.id)}</b>${b ? ` · <span class="sem-trad">${esc(b.produtor || '')}</span>` : ''} · <span>campanha</span> ${esc(x.campanha)} · ${x.ponto ? '<span>o ponto do campo fica dentro desta área (sem limite medido)</span>' : `${x.pct} % <span>desta área</span>`}${b ? ` <button class="chip" style="padding:2px 8px;margin-left:4px" onclick="abrirFicha('${esc(x.id)}')">Abrir</button>` : ''}</li>`; }).join('');
  return `<div class="msg" id="f-sob" style="background:#f3e5f5;color:#4a148c;border-left:4px solid #8e24aa"><div><b>⚠️ <span>Esta área medida para 2027 sobrepõe campos de campanhas anteriores que já estão na app:</span></b></div><ul style="margin:6px 0 6px 18px;padding:0">${it}</ul><div class="pequeno">Pode ser um campo antigo dado de novo pelo produtor. Confirme no campo se é terreno novo antes de plantar.</div></div>`;
}
function situacaoPlt0(a) {
  const t = totaisPlt(a.id, pltTeste(a)), c = pltCurso();   // v326: fora da campanha do plantio, os registos de teste
  if (t.plantio) return { cod: 'pltfeito', txt: `Plantio: ${num(t.plantio)} mudas plantadas` };
  for (const [k, nome, q] of ETAPAS_PLT.slice(0, 3).reverse()) if (t[k]) return { cod: 'pltcurso', txt: `${nome}: ${num(t[k])} ${q.toLowerCase()}` };
  if ((c && c.area_id === a.id) || t.mudas) return { cod: 'pltcurso', txt: t.mudas ? `Mudas no campo: ${num(t.mudas)}` : 'Plantio em curso' };
  return { cod: 'pltpor', txt: 'Plantio por começar' };
}
function linhasPlt(id, teste = false) {
  const t = totaisPlt(id, teste);
  return ETAPAS_PLT.map(([k, nome, q, ic]) => `<div class="lin"><span>${ic} ${nome}</span><b>${t[k] ? `${num(t[k])} <span class="pequeno">${q.toLowerCase()}</span>` : '<span class="pequeno">por fazer</span>'}</b></div>`).join('')
    + `<div class="lin"><span>🚚 <span>Mudas que chegaram ao campo</span></span><b>${t.mudas ? num(t.mudas) : '<span class="pequeno">nenhuma</span>'}</b></div>`;
}
// ficha: botões do plantio (campo da campanha do plantio, quem pode registar)
function botoesPlt(a) {
  if (!podeAct(a)) return '';
  if (!podeComecar(actDe(a))) return `<p class="pequeno" style="margin:6px 0;text-align:center">🌳 <span>Plantio: depois das 15:00 só com horas extras.</span></p>`;
  return `<button class="btn principal" id="b-plt" onclick="ecraPltEtapa('${esc(a.id)}')">🌳 <span>Plantio: registar o trabalho de hoje</span></button>
    <button class="btn sec" id="b-mudas" onclick="ecraMudas('${esc(a.id)}')">🚚 <span>Chegaram mudas ao campo</span></button>
    ${a.activista_id ? '' : '<p class="pequeno" style="margin:4px 0;text-align:center">Campo sem activista: fica registado sem equipa, como feito por si.</p>'}`;
}
// 1. etapa (e, para o técnico/supervisor, porque regista pela equipa)
function ecraPltEtapa(id, teste = false) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  if (LS.get('emCurso') || actCurso()) return abrirFicha(id, '<div class="msg erro">Tem outro trabalho em curso. Marque primeiro o fim.</div>');
  if (pltCurso()) return abrirFicha(pltCurso().area_id);
  if (teste && !pltTeste(a)) return abrirFicha(id);
  if (!teste && !podeComecar(actDe(a))) return abrirFicha(id, `<div class="msg erro">${MSG_DEPOIS}</div>`);
  const tec = !teste && !souActivista() && !!a.activista_id, t = totaisPlt(id, teste);
  const prox = !t.demarcacao ? 'demarcacao' : !t.abertura ? 'abertura' : ET_PP;   // v335
  folha(`<h2>🌳 Plantio${teste ? ' <span>(teste)</span>' : ''}</h2><p class="pequeno"><span class="sem-trad">${esc(a.produtor || '')} · ${esc(a.pr || '')}-${a.area_n ?? '—'}</span> · ${esc(a.comunidade || '')}</p>
    ${teste ? AVISO_PLT_TESTE : ''}<div class="cartao" style="margin:6px 0">${linhasPlt(id, teste)}</div>
    ${teste ? '<p class="pequeno">Como no plantio a sério: fotografia no início, durante e no fim, e o GPS no campo.</p>' : '<div class="msg info"><span>Conta como dia de trabalho. Como na manutenção: fotografia no início, durante e no fim, e o GPS no campo.</span></div>'}
    ${tec ? `<div class="msg info"><span>Fica registado em nome da equipa de</span> <b class="sem-trad">${esc(nomeAct(a.activista_id))}</b>, <span>como feito por si.</span></div>` : ''}
    <label>Que etapa vão fazer agora? (obrigatório)</label><div class="chips" id="pl-et">${ETAPAS_REG.map(([k, n, , ic]) => `<button class="chip${k === prox ? ' on' : ''}" data-k="${k}">${ic} ${n}</button>`).join('')}</div>
    ${tec ? `<label>Porque regista pela equipa? (obrigatório)</label><div class="chips" id="pl-tec">${MOTIVOS_TEC.slice(0, 2).concat('Outro motivo').map((m, k) => `<button class="chip" data-k="${k}">${m}</button>`).join('')}</div>
      <textarea id="pl-ttx" rows="2" placeholder="Explique (obrigatório em «Outro motivo»)"></textarea>` : ''}
    <button class="btn" id="pl-ok">Continuar</button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Voltar</button>`);
  ['#pl-et', '#pl-tec'].forEach((g) => document.querySelectorAll(`${g} .chip`).forEach((b) => b.onclick = () => document.querySelectorAll(`${g} .chip`).forEach((c) => c.classList.toggle('on', c === b))));
  $('#pl-ok').onclick = () => {
    const et = $('#pl-et .chip.on')?.dataset.k; if (!et) { alert('Escolha a etapa.'); return; }
    let mtec = null;
    if (tec) {
      const k = $('#pl-tec .chip.on')?.dataset.k, tt = $('#pl-ttx').value.trim();
      if (k == null) { alert('Escolha porque regista pela equipa.'); return; }
      if (+k === 2 && tt.length < 3) { alert('Escreva porque regista pela equipa.'); return; }
      mtec = (+k === 2 ? 'Outro motivo' : MOTIVOS_TEC[+k]) + (tt ? ': ' + tt : '');
    }
    S.pltPend = { id, etapa: et, motivo_tecnico: mtec, teste: !!teste };
    pltEntrada(id);
  };
}
// 2. início do dia (activista) e início com GPS
async function pltEntrada(id) {
  const a = S.areas.find((x) => x.id === id), pend = S.pltPend;
  if (!a || !pend || pend.id !== id) return abrirFicha(id);
  if (!pend.teste && !podeComecar(actDe(a))) return abrirFicha(id, `<div class="msg erro">${MSG_DEPOIS}</div>`);
  if (!pend.teste && souActivista() && S.perfil.activista_id && !jornadaHoje()) return ecraJornada('plt:' + id);
  folha(FOLHA_GPS('A confirmar que está no campo.'));
  let g; try { g = await validarPosicao(a); } catch (e) { return abrirFicha(id, `<div class="msg erro">${esc(e.message)}</div>`); }
  if (g.valido === false) return abrirFicha(id, `<div class="msg erro">Está a ${g.dist} m do campo (precisão ±${g.precisao} m). Só pode começar o trabalho até ${g.poligono ? CFG.margemPoligono + ' m da borda' : CFG.margemGPS + ' m'} do campo.${dicaGpsFraco(g)}</div>${campoJunto(id, g)}`);
  const apoio = pend.teste ? null : apoioMeu(id);
  const x = { id: crypto.randomUUID(), area_id: id, produtor: a.produtor || null, comunidade: a.comunidade || null, etapa: pend.etapa, teste: !!pend.teste,
    activista_id: pend.teste ? null : souActivista() ? S.perfil.activista_id : a.activista_id, motivo_tecnico: pend.teste ? null : pend.motivo_tecnico, apoio_id: apoio ? apoio.id : null,
    entrada_em: new Date().toISOString(), entrada_lat: g.lat, entrada_lon: g.lon, entrada_precisao_m: g.precisao, entrada_dist_m: g.dist, fotos: {} };
  S.pltPend = null; LS.set('pltCurso', x);
  ecraFotoPlt('entrada', `<div class="msg ok"><span>${nomeEtapa(x.etapa)}</span>: <span>início marcado às</span> ${fmtHora(x.entrada_em)}${g.dist === 0 ? ' · dentro do campo' : g.dist != null ? ` · a ${g.dist} m do campo` : ''}.</div>`);
}
// 3. fotografias (início, durante; a do fim tira-se no ecrã do fim)
async function guardarFotoPlt(tipo, foto, meta) {
  const x = pltCurso(); if (!x || !foto) return false;
  const k = `plt-${x.id}-${tipo}`;
  try { foto = await carimbarFoto(foto, meta || { origem: null, tirada: null, fonte: null }); } catch {}
  try { await FOTOS.guardar(k, foto); } catch { S.fotosMem = { ...(S.fotosMem || {}), [k]: foto }; }
  x.fotos = { ...(x.fotos || {}), [tipo]: new Date().toISOString() }; LS.set('pltCurso', x); LS.del('rascPlt');
  return true;
}
function ecraFotoPlt(tipo, nota = '', r = null) {
  const x = pltCurso(); if (!x) return;
  const ajuda = { entrada: 'Fotografia da equipa no campo, ao começar.', durante: 'Fotografia da equipa a trabalhar.' }[tipo];
  folha(`${nota}${r?.camara ? AVISO_CAMARA : ''}<h2>${FOTOS_PLT[tipo]}</h2><p class="pequeno">${ajuda} <span>Obrigatória.</span></p>
    ${campoFoto('pf-foto', FOTOS_PLT[tipo])}
    <button class="btn sec" onclick="LS.del('rascPlt');abrirFicha('${esc(x.area_id)}')">${tipo === 'entrada' ? 'Tirar depois' : 'Voltar'}</button>`);
  rascGuardar('rascPlt', { perfil: S.perfil?.id, tipo, camara: false });
  ligarFoto('pf-foto', 'rascPlt', async (foto, meta) => {
    if (!foto) return;
    await guardarFotoPlt(tipo, foto, meta);
    abrirFicha(x.area_id, `<div class="msg ok">${FOTOS_PLT[tipo]} guardada.</div>`);
  });
}
function fichaPltCurso(x) {
  const f = x.fotos || {};
  const lin = (t) => `<div class="lin"><span>📷 ${FOTOS_PLT[t]}</span><b>${f[t] ? `<span style="color:var(--ok,#2e7d32)">✓ ${fmtHora(f[t])}</span> <button class="chip" onclick="ecraFotoPlt('${t}')">Tirar outra</button>` : `<button class="chip" onclick="ecraFotoPlt('${t}')">Tirar</button>`}</b></div>`;
  return `${x.teste ? AVISO_PLT_TESTE : ''}<div class="msg info" id="plt-curso">🌳 <span>${nomeEtapa(x.etapa)}</span> <span>em curso desde</span> ${fmtHora(x.entrada_em)}${x.teste ? ' · 🧪 <span>teste</span>' : ''}${x.motivo_tecnico ? `<br>🤝 <span>Pela equipa de</span> <b class="sem-trad">${esc(nomeAct(x.activista_id))}</b>` : ''}</div>
    <div class="cartao" style="margin:8px 0"><div class="lin"><span><b>Fotografias</b></span><span class="pequeno">obrigatórias</span></div>${lin('entrada')}${lin('durante')}
    <p class="pequeno" style="margin:4px 0 0">A fotografia do fim tira-se ao marcar o fim.</p></div>
    <button class="btn aviso" id="b-plt-fim" onclick="ecraFimPlt()">Terminei — marcar o fim</button>
    <button class="btn sec" onclick="anularPlt()">↩️ Anular (comecei por engano)</button>`;
}
function anularPlt() {
  const x = pltCurso(); if (!x) return;
  if (!confirm('Anular o trabalho do plantio em curso? Nada fica registado.')) return;
  for (const t of Object.keys(x.fotos || {})) FOTOS.apagar(`plt-${x.id}-${t}`).catch(() => {});
  LS.del('pltCurso'); LS.del('rascPlt'); problemaApp('plantio_anulado', 'Plantio anulado', { area: x.area_id, etapa: x.etapa, entrada: x.entrada_em });
  abrirFicha(x.area_id);
}
// 4. fim: quantidade feita hoje, pessoas, observação, fotografia e GPS
function ecraFimPlt(msg = '', r = null) {
  const x = pltCurso(); if (!x) return;
  const a = S.areas.find((y) => y.id === x.area_id); if (!a) return fichaEmCursoFora(x.area_id);
  if (!x.fotos?.entrada || !x.fotos?.durante) { alert('Tire primeiro a fotografia do início e a fotografia durante o trabalho.'); return abrirFicha(x.area_id); }
  const rs = x.rascFim || {}, pess = rs.pessoas ?? (x.motivo_tecnico ? presTec(x.activista_id)?.pessoas : jornadaHoje()?.pessoas) ?? '';
  S.pltFoto = null;
  folha(`${msg}${r?.camara ? AVISO_CAMARA : ''}<h2>🌳 <span>Fim:</span> <span>${nomeEtapa(x.etapa)}</span></h2><p class="pequeno"><span class="sem-trad">${esc(a.produtor || '')} · ${esc(a.pr || '')}-${a.area_n ?? '—'}</span> · <span>início às</span> ${fmtHora(x.entrada_em)}</p>
    ${x.teste ? AVISO_PLT_TESTE : ''}<div class="cartao" style="margin:6px 0">${linhasPlt(a.id, !!x.teste)}</div>
    <label><span>${qtdEtapa(x.etapa)} hoje</span><input id="pf-q" type="number" inputmode="numeric" min="1" max="20000" value="${rs.q ?? ''}"></label>
    <div id="pf-aviso"></div>
    <label>Pessoas que trabalharam neste campo<input id="pf-pess" type="number" inputmode="numeric" min="1" max="30" value="${pess}"></label>
    <textarea id="pf-obs" rows="2" placeholder="Observação (opcional)">${esc(rs.obs || '')}</textarea>
    ${campoFoto('pf-fim', FOTOS_PLT.saida + ' (obrigatória)')}
    <img id="pf-prev" alt="" style="display:none;width:100%;max-height:180px;object-fit:cover;border-radius:10px;margin-top:8px">
    <div id="pf-msg"></div>
    <button class="btn" id="pf-ok" onclick="marcarFimPlt()">Marcar o fim e guardar</button><button class="btn sec" onclick="abrirFicha('${esc(x.area_id)}')">Voltar</button>`);
  const guardar = () => { const y = pltCurso(); if (!y) return; y.rascFim = { q: $('#pf-q').value, pessoas: $('#pf-pess').value, obs: $('#pf-obs').value }; LS.set('pltCurso', y); avisoPlt(); };
  ['#pf-q', '#pf-pess', '#pf-obs'].forEach((s) => $(s).addEventListener('input', guardar)); avisoPlt();
  rascGuardar('rascPlt', { perfil: S.perfil?.id, tipo: 'saida', camara: false });
  ligarFoto('pf-fim', 'rascPlt', (foto, meta) => { S.pltFoto = foto; S.pltFotoMeta = meta; const img = $('#pf-prev'); if (foto) { img.src = URL.createObjectURL(foto); img.style.display = ''; } else img.style.display = 'none'; });
}
// avisos (não bloqueiam): mais do que a etapa anterior; plantio acima das mudas que chegaram; insumos da preparação
function avisoPlt() {
  const x = pltCurso(), e = $('#pf-aviso'); if (!x || !e) return;
  const q = parseInt($('#pf-q')?.value, 10) || 0, t = totaisPlt(x.area_id, !!x.teste), et = x.etapa === ET_PP ? 'preparacao' : x.etapa, i = ETAPAS_PLT.findIndex((y) => y[0] === et);
  const av = [];
  if (i > 0) { const [ka, na, qa] = ETAPAS_PLT[i - 1]; if (t[et] + q > t[ka]) av.push(`<span>Com estas, ficam</span> ${num(t[et] + q)} <span>neste campo, mais do que as</span> ${num(t[ka])} <span>${qa.toLowerCase()}</span> <span>na etapa anterior</span> (<span>${na}</span>).`); }
  if ((x.etapa === 'plantio' || x.etapa === ET_PP) && t.plantio + q > t.mudas) av.push(`<span>Ficam</span> ${num(t.plantio + q)} <span>mudas plantadas, mais do que as</span> ${num(t.mudas)} <span>mudas registadas como chegadas ao campo.</span>`);
  e.innerHTML = (av.length ? `<div class="msg info" id="pf-av">⚠️ ${av.join('<br>')} <span>Confirme os números (pode guardar na mesma).</span></div>` : '')
    + ((x.etapa === 'preparacao' || x.etapa === ET_PP) && q > 0 ? `<div class="msg info" id="pf-ins">🧪 <span>Insumos para</span> ${num(q)} <span>covas</span>: ${textoInsumos(insumosPlt(q))}<div class="pequeno"><span>Doses por cova do orçamento 2026-27 (folha Insumos).</span></div></div>` : '');
}
async function marcarFimPlt() {
  const x = pltCurso(); if (!x) return;
  const a = S.areas.find((y) => y.id === x.area_id); if (!a) return fichaEmCursoFora(x.area_id);
  const q = parseInt($('#pf-q').value, 10), pessoas = parseInt($('#pf-pess').value, 10), erro = (t) => { $('#pf-msg').innerHTML = `<div class="msg erro">${t}</div>`; };
  if (!(q >= 1 && q <= 20000)) return erro(`Escreva ${qtdEtapa(x.etapa).toLowerCase()} hoje (pelo menos 1).`);
  if (!(pessoas >= 1 && pessoas <= 30)) return erro('Escreva quantas pessoas trabalharam (1 a 30).');
  if (!S.pltFoto) return erro('Tire a fotografia do fim.');
  $('#pf-ok').disabled = true; $('#pf-msg').innerHTML = '<p class="pequeno">A ler o GPS…</p>';
  let g; try { g = await validarPosicao(a); } catch (e) { $('#pf-ok').disabled = false; return erro(esc(e.message)); }
  if (g.valido === false) { $('#pf-ok').disabled = false; return erro(`O fim não foi gravado. Está a ${g.dist} m do campo (precisão ±${g.precisao} m). Marque o fim no campo (até ${g.poligono ? CFG.margemPoligono + ' m da borda' : CFG.margemGPS + ' m'}).${dicaGpsFraco(g)}`); }
  await guardarFotoPlt('saida', S.pltFoto, S.pltFotoMeta);
  const y = pltCurso() || x, { fotos, rascFim, ...base } = y;
  const reg = { ...base, saida_em: new Date().toISOString(), saida_lat: g.lat, saida_lon: g.lon, saida_precisao_m: g.precisao, saida_dist_m: g.dist,
    quantidade: q, pessoas, observacao: $('#pf-obs').value.trim() || null, data: y.entrada_em ? new Date(y.entrada_em).toLocaleDateString('sv-SE') : hojeISO(), fotos: Object.keys(fotos || {}) };
  LS.set('filaPlt', [...filaPlt(), reg]); LS.del('pltCurso'); LS.del('rascPlt'); S.pltFoto = null;
  const j = jornadaHoje(); if (souActivista() && j && j.pessoas !== pessoas) { j.pessoas = pessoas; LS.set('jornada', j); }
  actSync(); aviso(reg.teste ? 'Teste guardado: não conta para a equipa.' : `${nomeEtapa(reg.etapa)} guardada: ${num(q)} ${qtdEtapa(reg.etapa).toLowerCase()}.`, 'ok'); abrirFicha(x.area_id); sincronizar(true);
}
// chegada das mudas ao campo: quantas, transporte (tuk-tuk com o código, camião ou tractor), fotografia e GPS
function ecraMudas(id, msg = '', r = null, teste = null) {
  const a = S.areas.find((x) => x.id === id); if (!a) return;
  const rs0 = LS.get('rascMudasForm') || {}; if (teste == null) teste = rs0.id === id ? !!rs0.t : false;   // v301: o rascunho lembra se era teste
  if (teste && !pltTeste(a)) return abrirFicha(id);
  const tec = !teste && !souActivista() && !!a.activista_id, rs = rs0.id === id ? rs0 : {};
  const tuks = S.tuks || [];
  S.mudasFoto = null;
  folha(`${msg}${r?.camara ? AVISO_CAMARA : ''}<h2>🚚 <span>Chegaram mudas ao campo</span>${teste ? ' <span>(teste)</span>' : ''}</h2><p class="pequeno"><span class="sem-trad">${esc(a.produtor || '')} · ${esc(a.pr || '')}-${a.area_n ?? '—'}</span> · ${esc(a.comunidade || '')}</p>${teste ? AVISO_PLT_TESTE : ''}
    <label>Quantas mudas chegaram?<input id="mu-n" type="number" inputmode="numeric" min="1" max="20000" value="${rs.n ?? ''}"></label>
    <label>Transporte (obrigatório)</label><div class="chips" id="mu-tr">${TRANSP_PLT.map(([k, t]) => `<button class="chip${rs.tr === k ? ' on' : ''}" data-k="${k}">${t}</button>`).join('')}</div>
    <div id="mu-tuk" style="display:${rs.tr === 'tuktuk' ? '' : 'none'}"><label>Que tuk-tuk? (o código escrito no tuk-tuk)<select id="mu-cod"><option value="">— Escolha o tuk-tuk —</option>${tuks.map((c) => `<option${rs.cod === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}<option value="__outro">Não sei o código / outro</option></select></label>
      <input id="mu-out" placeholder="Escreva o código ou como é o tuk-tuk" style="display:none" value="${esc(rs.out || '')}"></div>
    ${tec ? `<label>Porque regista pela equipa? (obrigatório)</label><input id="mu-tec" placeholder="Ex.: o activista não está" value="${esc(rs.tec || '')}">` : ''}
    <textarea id="mu-obs" rows="2" placeholder="Observação (opcional)">${esc(rs.obs || '')}</textarea>
    ${campoFoto('mu-foto', 'Fotografia das mudas no campo (obrigatória)')}
    <img id="mu-prev" alt="" style="display:none;width:100%;max-height:180px;object-fit:cover;border-radius:10px;margin-top:8px">
    <div id="mu-msg"></div>
    <button class="btn" id="mu-ok">Guardar</button><button class="btn sec" onclick="LS.del('rascMudasForm');abrirFicha('${esc(id)}')">Voltar</button>`);
  const guardar = () => LS.set('rascMudasForm', { id, t: !!teste, n: $('#mu-n').value, tr: $('#mu-tr .chip.on')?.dataset.k || null, cod: $('#mu-cod').value, out: $('#mu-out').value, tec: $('#mu-tec')?.value || '', obs: $('#mu-obs').value });
  const verOut = () => { $('#mu-out').style.display = $('#mu-cod').value === '__outro' ? '' : 'none'; };
  document.querySelectorAll('#mu-tr .chip').forEach((b) => b.onclick = () => { document.querySelectorAll('#mu-tr .chip').forEach((c) => c.classList.toggle('on', c === b)); $('#mu-tuk').style.display = b.dataset.k === 'tuktuk' ? '' : 'none'; guardar(); });
  $('#mu-cod').onchange = () => { verOut(); guardar(); }; verOut();
  ['#mu-n', '#mu-out', '#mu-obs', '#mu-tec'].forEach((s) => $(s)?.addEventListener('input', guardar));
  rascGuardar('rascMudas', { perfil: S.perfil?.id, area: id, camara: false });
  ligarFoto('mu-foto', 'rascMudas', (foto, meta) => { S.mudasFoto = foto; S.mudasFotoMeta = meta; const img = $('#mu-prev'); if (foto) { img.src = URL.createObjectURL(foto); img.style.display = ''; } else img.style.display = 'none'; });
  $('#mu-ok').onclick = async () => {
    const n = parseInt($('#mu-n').value, 10), tr = $('#mu-tr .chip.on')?.dataset.k, cod = $('#mu-cod').value, out = $('#mu-out').value.trim(), mtec = $('#mu-tec')?.value.trim() || null;
    const erro = (t) => { $('#mu-msg').innerHTML = `<div class="msg erro">${t}</div>`; };
    if (!(n >= 1 && n <= 20000)) return erro('Escreva quantas mudas chegaram.');
    if (!tr) return erro('Escolha o transporte.');
    if (tr === 'tuktuk' && !cod) return erro('Escolha o tuk-tuk.');
    if (tr === 'tuktuk' && cod === '__outro' && out.length < 2) return erro('Escreva o código ou como é o tuk-tuk.');
    if (tec && (!mtec || mtec.length < 3)) return erro('Escreva porque regista pela equipa.');
    if (!S.mudasFoto) return erro('Tire a fotografia das mudas.');
    $('#mu-ok').disabled = true; $('#mu-msg').innerHTML = '<p class="pequeno">A ler o GPS…</p>';
    let g; try { g = await validarPosicao(a); } catch (e) { $('#mu-ok').disabled = false; return erro(esc(e.message)); }
    if (g.valido === false) { $('#mu-ok').disabled = false; return erro(`Não foi gravado. Está a ${g.dist} m do campo (precisão ±${g.precisao} m). Registe as mudas no campo.${dicaGpsFraco(g)}`); }
    const reg = { id: crypto.randomUUID(), area_id: id, produtor: a.produtor || null, teste: !!teste, activista_id: teste ? null : souActivista() ? S.perfil.activista_id : a.activista_id, apoio_id: teste ? null : apoioMeu(id)?.id || null,
      chegada_em: new Date().toISOString(), mudas: n, transporte: tr, veiculo: tr === 'tuktuk' ? (cod === '__outro' ? out : cod) : null, motivo_tecnico: tec ? mtec : null,
      lat: g.lat, lon: g.lon, precisao_m: g.precisao, dist_m: g.dist, observacao: $('#mu-obs').value.trim() || null };
    let foto = S.mudasFoto; try { foto = await carimbarFoto(foto, S.mudasFotoMeta || { origem: null, tirada: null, fonte: null }); } catch {}
    try { await FOTOS.guardar(`mudas-${reg.id}`, foto); } catch { S.fotosMem = { ...(S.fotosMem || {}), [`mudas-${reg.id}`]: foto }; }
    LS.set('filaMudas', [...filaMudas(), reg]); LS.del('rascMudasForm'); LS.del('rascMudas'); S.mudasFoto = null;
    actSync(); aviso(teste ? 'Teste guardado: não conta para a equipa.' : `Mudas guardadas: ${num(n)}.`, 'ok'); abrirFicha(id); sincronizar(true);
  };
}
// envio (como a cava-roda): fotografias para rega-fotos e depois a RPC; recusado fica no telefone, marcado
async function enviarPlt() {
  L: for (const x of [...filaPlt()].sort((p, q) => (p._recusa ? 1 : 0) - (q._recusa ? 1 : 0))) {
    const { _recusa, _enviadas, fotos, produtor, comunidade, ...p } = x, cam = {};
    for (const t of ['entrada', 'durante', 'saida']) {
      const k = `plt-${x.id}-${t}`; let b = null; try { b = await FOTOS.ler(k); } catch {} b = b || S.fotosMem?.[k] || null;
      const caminho = `${S.perfil.id}/${k}.jpg`;
      if (b) { const up = await sb.storage.from('rega-fotos').upload(caminho, b, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; marcarRecusa('filaPlt', x, erroFoto(up.error), 'rega-fotos'); continue L; } cam[t] = caminho; }
      else if (_enviadas?.[t]) cam[t] = _enviadas[t];
    }
    if (!cam.entrada || !cam.durante || !cam.saida) {
      const q = await sb.rpc('gravar_plantio', { p: { ...p, foto_entrada: '', foto_durante: '', foto_saida: '' } });
      if (q.error && erroPassageiro(q.error)) return q.error.message;
      if (!q.error && q.data?.ja) { LS.set('filaPlt', filaPlt().filter((y) => y.id !== x.id)); continue; }
      marcarRecusa('filaPlt', x, { code: 'FOTO', message: 'Faltam fotografias no telefone' }, 'plantio_registos'); continue;
    }
    const r = await sb.rpc('gravar_plantio', { p: { ...p, foto_entrada: cam.entrada, foto_durante: cam.durante, foto_saida: cam.saida } });
    if (r.error && erroPassageiro(r.error)) return r.error.message;
    if (r.error) { LS.set('filaPlt', filaPlt().map((y) => y.id === x.id ? { ...y, _enviadas: cam } : y)); marcarRecusa('filaPlt', x, r.error, 'plantio_registos'); continue; }
    LS.set('filaPlt', filaPlt().filter((y) => y.id !== x.id)); if (!r.data?.ja) somarPltTot(x.area_id, x.etapa, x.quantidade || 0, !!x.teste); guardarPltEnviado(x);
    for (const t of ['entrada', 'durante', 'saida']) { try { await FOTOS.apagar(`plt-${x.id}-${t}`); } catch {} }
  }
  for (const x of [...filaMudas()].sort((p, q) => (p._recusa ? 1 : 0) - (q._recusa ? 1 : 0))) {
    const { _recusa, _enviada, produtor, ...p } = x, k = `mudas-${x.id}`;
    let b = null; try { b = await FOTOS.ler(k); } catch {} b = b || S.fotosMem?.[k] || null;
    let caminho = _enviada || null;
    if (b) { caminho = `${S.perfil.id}/${k}.jpg`; const up = await sb.storage.from('rega-fotos').upload(caminho, b, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; marcarRecusa('filaMudas', x, erroFoto(up.error), 'rega-fotos'); continue; } }
    const r = await sb.rpc('gravar_mudas', { p: { ...p, foto_path: caminho || '' } });
    if (r.error && erroPassageiro(r.error)) return r.error.message;
    if (r.error) { LS.set('filaMudas', filaMudas().map((y) => y.id === x.id ? { ...y, _enviada: caminho } : y)); marcarRecusa('filaMudas', x, r.error, 'plantio_mudas'); continue; }
    LS.set('filaMudas', filaMudas().filter((y) => y.id !== x.id)); if (!r.data?.ja) somarPltTot(x.area_id, 'mudas', x.mudas || 0, !!x.teste);
    try { await FOTOS.apagar(k); } catch {}
  }
  return null;
}
// ficha: o plantio deste campo (servidor + o que está no telefone)
async function plantioDoCampo(id) {
  const loc = filaPlt().filter((x) => x.area_id === id).map((x) => ({ ...x, quem: S.perfil?.nome, local: true }));
  const locM = filaMudas().filter((x) => x.area_id === id).map((x) => ({ ...x, quem: S.perfil?.nome, local: true }));
  let serv = { registos: [], mudas: [] };
  if (navigator.onLine) { try { const r = await sb.rpc('plantio_campo', { p_area: id }); if (!r.error && r.data) serv = r.data; } catch {} }
  const el = $('#f-plt'); if (!el || S.fichaAberta !== id) return;
  const R = [...loc, ...(serv.registos || []).filter((s) => !loc.some((y) => y.id === s.id))], M = [...locM, ...(serv.mudas || []).filter((s) => !locM.some((y) => y.id === s.id))];
  const aa = S.areas.find((y) => y.id === id), soTeste = !campoPlantio(aa);   // v301: campo fora da campanha = só registos de teste
  if (soTeste && !R.length && !M.length) { el.innerHTML = ''; return; }
  const tt = (c) => c.teste ? ' · 🧪 <span>teste</span>' : '';
  const foto = (c, t) => c[`foto_${t}`] ? `<button class="chip" onclick="verFoto('rega-fotos', '${esc(c['foto_' + t])}', '${esc(FOTOS_PLT[t])}')">📷 <span>${{ entrada: 'Início', durante: 'Durante', saida: 'Fim' }[t]}</span></button>` : '';
  el.innerHTML = `<div class="cartao" style="margin-top:10px" id="plt-res"><h3 style="font-size:14px;margin:0 0 4px">🌳 <span>Plantio deste campo</span>${soTeste ? ' <span>(teste)</span>' : ''}</h3>${linhasPlt(id, soTeste)}
    ${R.map((c) => `<div style="padding:4px 0;border-top:1px solid var(--linha,#e5e5e5)"><div><b>${nomeEtapa(c.etapa)}</b> · ${fmtData(c.data)} ${fmtHora(c.entrada_em)}–${fmtHora(c.saida_em)} · <b>${num(c.quantidade)}</b> <span>${qtdEtapa(c.etapa).toLowerCase()}</span>${tt(c)}${c.local ? ' · <span class="pequeno">por enviar</span>' : ''}</div>
      <div class="pequeno">${c.pessoas ? `${num(c.pessoas)} <span>pessoas</span> · ` : ''}<span class="sem-trad">${esc(c.equipa || c.quem || '')}</span>${c.motivo_tecnico ? ` · 🤝 <span class="sem-trad">${esc(c.motivo_tecnico)}</span>` : ''}${c.observacao ? ` · <span class="sem-trad">${esc(c.observacao)}</span>` : ''}</div>
      ${c.etapa === 'preparacao' || c.etapa === ET_PP ? `<div class="pequeno">🧪 ${textoInsumos(c.insumos && c.insumos.calcario_kg != null ? c.insumos : insumosPlt(c.quantidade || 0))}</div>` : ''}
      ${c.local ? '' : `<div>${foto(c, 'entrada')}${foto(c, 'durante')}${foto(c, 'saida')}</div>`}</div>`).join('')}
    ${M.map((m) => `<div style="padding:4px 0;border-top:1px solid var(--linha,#e5e5e5)"><div>🚚 <b>${num(m.mudas)}</b> <span>mudas chegaram</span> · ${fmtData((m.chegada_em || '').slice(0, 10))} ${fmtHora(m.chegada_em)}${tt(m)}${m.local ? ' · <span class="pequeno">por enviar</span>' : ''}</div>
      <div class="pequeno"><span>${(TRANSP_PLT.find((t) => t[0] === m.transporte) || ['', m.transporte])[1]}</span>${m.veiculo ? ` <span class="sem-trad">${esc(m.veiculo)}</span>` : ''} · <span class="sem-trad">${esc(m.equipa || m.quem || '')}</span>${m.observacao ? ` · <span class="sem-trad">${esc(m.observacao)}</span>` : ''}</div>
      ${!m.local && m.foto_path ? `<button class="chip" onclick="verFoto('rega-fotos', '${esc(m.foto_path)}', 'Mudas no campo')">📷 <span>Mudas</span></button>` : ''}</div>`).join('')}</div>`;
}
// ficha: actividades deste campo (servidor + as que ainda estão no telefone)
async function actividadesDoCampo(id) {
  const loc = filaAct().filter((x) => x.area_id === id).map((x) => ({ ...x, quem: S.perfil?.nome, equipa: x.activista_id ? nomeAct(x.activista_id) : null, local: true }));
  let serv = [];
  if (navigator.onLine) { try { const r = await sb.rpc('actividades_campo_lista', { p_area: id });
    if (!r.error && r.data && Array.isArray(r.data.lista)) { serv = r.data.lista; const o = LS.get('actTot', {}) || {}; o[id] = { c: r.data.cavaroda || 0, m: r.data.mulching || 0 }; LS.set('actTot', o); } } catch {} }
  const el = $('#f-cav'), l = [...loc, ...serv.filter((s) => !loc.some((y) => y.id === s.id))], a = S.areas.find((y) => y.id === id), t = totaisAct(id);
  if (!el || !a || (!l.length && !t.c && !t.m && !podeAct(a))) return;
  const res = `<div id="act-tot">${resumoFaltaAct(a)}</div><div id="f-conc"></div>`;
  if (!l.length) { el.innerHTML = `<div class="cartao" style="margin-top:10px"><h3 style="font-size:14px;margin:0 0 4px">🌱 <span>Cava-roda e mulching deste campo</span></h3>${res}</div>`; blocoConclusao(id, '#f-conc'); return; }
  const foto = (c, t) => c[`foto_${t}`] ? `<button class="chip" onclick="verFoto('rega-fotos', '${esc(c['foto_' + t])}', '${esc(FOTOS_ACT[t])}')">📷 <span>${{ entrada: 'Início', durante: 'Durante', saida: 'Fim' }[t]}</span></button>` : '';
  el.innerHTML = `<div class="cartao" style="margin-top:10px"><h3 style="font-size:14px;margin:0 0 4px">🌱 <span>Cava-roda e mulching deste campo</span></h3>${res}` + l.map((c) => `<div style="padding:4px 0;border-bottom:1px solid var(--linha,#e5e5e5)">
    <div><b>${fmtData(c.data)}</b> · ${fmtHora(c.entrada_em)}–${fmtHora(c.saida_em)} · <span>cava-roda</span> ${num(c.cavaroda)} · <span>mulching</span> ${num(c.mulching)}${c.pessoas ? ` · ${num(c.pessoas)} <span>pessoas</span>` : ''}${c.dif_motivo ? ` · ⚠️ <span>${esc(nomeDifAct(c.dif_motivo))}</span>${c.dif_texto ? `: <span class="sem-trad">${esc(c.dif_texto)}</span>` : ''}` : c.falta_mulching ? ' · ⚠️ <span>faltou material de mulching</span>' : ''}</div>
    <div class="pequeno"><span>${esc(nomeMotivoAct(c.motivo))}</span>${c.motivo_texto ? ` · <span class="sem-trad">${esc(c.motivo_texto)}</span>` : ''} · ${c.equipa ? `<span class="sem-trad">${esc(c.equipa)}</span>` : `<span>sem equipa</span> · <span>registado por</span> <span class="sem-trad">${esc(c.quem || '')}</span>`}${c.equipa && c.motivo_tecnico ? ` · 🤝 <span>registado por</span> <span class="sem-trad">${esc(c.quem || '')}</span>` : ''}${c.local ? ' · <span>no telefone (por enviar)</span>' : ''}${c.excedente ? ` · <span>a mais no total da manutenção:</span> ${num(c.excedente)}` : ''}</div>
    ${c.observacao ? `<div class="pequeno sem-trad">${esc(c.observacao)}</div>` : ''}${c.local ? '' : `<div class="chips" style="margin-top:4px">${foto(c, 'entrada')}${foto(c, 'durante')}${foto(c, 'saida')}</div>`}</div>`).join('') + '</div>';
  blocoConclusao(id, '#f-conc');
}
// v248 (20/11/2026, Valdo): sobrevivência indicativa. Quando todas as plantas vivas encontradas têm cava-roda e mulching, o técnico ou
// o supervisor conclui o campo: sobrevivência indicativa = plantas com cava-roda ÷ plantas instaladas. Não muda as vivas da base; com
// menos plantas do que as vivas da base, o servidor pede uma recontagem ao M&E (quem dá a sobrevivência real).
const EST_REC_CONC = { por_encaminhar: 'por encaminhar a um oficial', encaminhada: 'com o oficial de M&E', enviada: 'por validar pelo M&E', validada: 'validada', recusada: 'recusada pelo M&E (volta ao oficial)', cancelada: 'cancelada' };
const souConclui = () => ['tecnico', 'supervisor', 'gestor'].includes(S.perfil?.papel) && !S.perfil?.so_teste;
const pctSob = (c, i) => (i > 0 ? Math.round(1000 * Math.min(c, i) / i) / 10 : null);
async function blocoConclusao(id, sel) {
  const o0 = LS.get('conclusoes', {}) || {}; let d = o0[id] || null;
  const a = S.areas.find((x) => x.id === id) || camposManut().find((x) => x.id === id) || {};
  if (navigator.onLine) { try { const r = await sb.rpc('conclusao_campo', { p_area: id }); if (!r.error && r.data) { d = r.data; const o = LS.get('conclusoes', {}) || {}; o[id] = d; LS.set('conclusoes', o); const cc = LS.get('crConc', {}) || {}; if (d.conclusao) cc[id] = 1; else delete cc[id]; LS.set('crConc', cc); } } catch {} }
  const el = $(sel); if (!el || S.fichaAberta !== id) return;
  const pend = (LS.get('filaAlt', []) || []).find((x) => x.tipo === 'concluir' && x.area_id === id);
  const t = totaisAct(id), cav = d ? Math.max(d.cavaroda || 0, d.fonte === 'actividades' ? t.c : 0) : t.c, inst = d ? d.instaladas : a.instaladas, viv = d ? d.vivas : a.vivas;
  const mul = d ? Math.max(d.mulching || 0, d.fonte === 'actividades' ? t.m : 0) : t.m;
  const c = d?.conclusao;
  if (c) {
    el.innerHTML = `<div class="msg ok" style="margin-top:8px">🌱 <b><span>Sobrevivência indicativa:</span> ${c.sobrevivencia != null ? String(c.sobrevivencia).replace('.', ',') + ' %' : '—'}</b> (${num(c.cavaroda)} <span>de</span> ${num(c.instaladas)} <span>plantas instaladas</span>)<br>
      <span class="pequeno"><span>Concluído em</span> ${fmtData(String(c.em).slice(0, 10))}${c.quem ? ` · <span class="sem-trad">${esc(c.quem)}</span>` : ''} · <span>Vivas na base:</span> ${num(c.vivas_base || 0)}</span>
      ${c.mulching != null && c.mulching < c.cavaroda ? `<br><span class="pequeno">⚠️ <span>Mulching em</span> ${num(c.mulching)} <span>de</span> ${num(c.cavaroda)} <span>plantas com cava-roda</span>${c.motivo_mulching ? ` · <span>${esc((MOTIVOS_MUL_CONC.find((m) => m[0] === c.motivo_mulching) || [0, c.motivo_mulching])[1])}</span>` : ''}${c.motivo_mulching_texto ? `: <span class="sem-trad">${esc(c.motivo_mulching_texto)}</span>` : ''}</span>` : ''}
      ${c.recontagem ? `<br><span class="pequeno">📋 <span>Recontagem pedida ao M&E (automática)</span>${c.recontagem_estado ? ` · <span>${esc(EST_REC_CONC[c.recontagem_estado] || c.recontagem_estado)}</span>` : ''}</span>` : ''}
      <br><span class="pequeno">É indicativa: não muda as plantas vivas da base. A sobrevivência real é a da recontagem do M&E.</span></div>
      ${(c.meu || S.perfil?.papel === 'gestor') && souConclui() ? `<button class="chip" onclick="ecraAnularConclusao('${esc(id)}','${esc(c.id)}')">↩️ Anular a conclusão (engano)</button>` : ''}`;
    return;
  }
  if (pend) { el.innerHTML = `<div class="msg info" style="margin-top:8px">🌱 <span>Concluído no telefone: é enviado quando houver rede.</span> <span>Sobrevivência indicativa:</span> ${pctSob(cav, inst) != null ? String(pctSob(cav, inst)).replace('.', ',') + ' %' : '—'}</div>`; return; }
  const pode = d ? d.pode : souConclui() && (S.perfil?.papel === 'gestor' || meuCampo(a));
  if (!pode || !(cav > 0)) { el.innerHTML = ''; return; }
  el.innerHTML = `<p class="pequeno" style="margin:8px 0 4px">Quando todas as plantas vivas encontradas no campo já têm cava-roda e mulching, conclua o campo: a app calcula a sobrevivência indicativa.</p>
    <button class="btn sec" id="b-concluir" onclick="ecraConcluir('${esc(id)}', ${cav}, ${inst || 0}, ${viv || 0}, ${mul || 0})">✓ <span>Concluir o campo: todas as plantas vivas já feitas</span></button>`;
}
function ecraConcluir(id, cav, inst, viv, mul = cav) {
  const a = S.areas.find((x) => x.id === id) || camposManut().find((x) => x.id === id) || {}, p = pctSob(cav, inst);
  const cc = Math.min(cav, inst), mm = Math.min(mul, inst), faltaMul = mm < cc;   // v321: menos mulching do que cava-roda → motivo obrigatório
  if (!(inst > 0)) { aviso('Este campo não tem plantas instaladas na base: não se calcula a sobrevivência.', 'erro'); return; }
  folha(`<h2>🌱 <span>Concluir a cava-roda e o mulching</span></h2>
    <p class="pequeno sem-trad">${esc(a.produtor || id)} · ${esc(id)}</p>
    <div class="cartao"><div class="lin"><span>Plantas com cava-roda</span><b>${num(cc)}</b></div><div class="lin"><span>Plantas com mulching</span><b>${num(mm)}</b></div>
      <div class="lin"><span>Plantas instaladas</span><b>${num(inst)}</b></div><div class="lin"><span>Plantas vivas na base</span><b>${num(viv)}</b></div>
      <div class="lin"><span>Sobrevivência indicativa</span><b>${p != null ? String(p).replace('.', ',') + ' %' : '—'}</b></div></div>
    <div class="msg info"><span>Confirme que todas as plantas vivas encontradas no campo já têm cava-roda e mulching.</span>${Math.min(cav, inst) < viv ? ` <span>Fica pedida uma recontagem ao M&E: há menos plantas com cava-roda do que as vivas da base.</span>` : ''}</div>
    ${faltaMul ? `<div class="msg erro" id="cc-mul"><span>Há</span> ${num(cc - mm)} <span>plantas com cava-roda sem mulching. Todas as plantas devem ter cava-roda e mulching: diga porque faltam (obrigatório).</span></div>
      <div class="chips" id="cc-mm">${MOTIVOS_MUL_CONC.map(([k, t]) => `<button class="chip" data-k="${k}">${t}</button>`).join('')}</div>
      <textarea id="cc-mt" rows="2" placeholder="Explique (obrigatório em «Outro motivo»)"></textarea>` : ''}
    <div id="cc-msg"></div>
    <button class="btn" id="cc-ok">✓ <span>Concluir</span></button><button class="btn sec" onclick="abrirFicha('${esc(id)}')">Voltar</button>`);
  let mot = null;
  document.querySelectorAll('#cc-mm .chip').forEach((b) => b.onclick = () => { mot = b.dataset.k; document.querySelectorAll('#cc-mm .chip').forEach((x) => x.classList.toggle('on', x === b)); });
  $('#cc-ok').onclick = () => {
    const mt = faltaMul ? $('#cc-mt').value.trim() : '', erro = (t) => { $('#cc-msg').innerHTML = `<div class="msg erro">${t}</div>`; };
    if (faltaMul && !mot) return erro('Escolha porque faltam plantas com mulching.');
    if (faltaMul && mot === 'outro' && mt.length < 3) return erro('Explique porque faltam plantas com mulching.');
    const f = LS.get('filaAlt', []); if (!f.some((x) => x.tipo === 'concluir' && x.area_id === id)) f.push({ id: crypto.randomUUID(), tipo: 'concluir', area_id: id, em: new Date().toISOString(), mot_mul: faltaMul ? mot : null, mot_mul_txt: faltaMul && mt ? mt : null }); LS.set('filaAlt', f);
    aviso(navigator.onLine ? 'Campo concluído.' : 'Campo concluído. É enviado quando houver rede.', 'ok'); actSync(); sincronizar(true);
    camposManut().some((x) => x.id === id) && !S.areas.some((x) => x.id === id) ? abrirFichaManut(id) : abrirFicha(id);
  };
}
function ecraAnularConclusao(id, cid) {
  const volta = () => (camposManut().some((x) => x.id === id) && !S.areas.some((x) => x.id === id) ? abrirFichaManut(id) : abrirFicha(id));
  folha(`<h2>↩️ <span>Anular a conclusão</span></h2>
    <p class="pequeno">A sobrevivência indicativa deixa de contar. Se a recontagem pedida ainda não foi encaminhada a um oficial, fica cancelada.</p>
    <label><span>Porque anula a conclusão? (obrigatório)</span><textarea id="ac-mot" rows="2"></textarea></label><div id="ac-msg"></div>
    <button class="btn" id="ac-ok">Anular a conclusão</button><button class="btn sec" id="ac-volta">Voltar</button>`);
  $('#ac-volta').onclick = volta;
  $('#ac-ok').onclick = async () => {
    const mot = $('#ac-mot').value.trim();
    if (mot.length < 3) { $('#ac-msg').innerHTML = '<div class="msg erro">Escreva o motivo.</div>'; return; }
    if (!navigator.onLine) { $('#ac-msg').innerHTML = '<div class="msg erro">Precisa de rede para anular a conclusão.</div>'; return; }
    $('#ac-ok').disabled = true;
    const r = await sb.rpc('anular_conclusao_cavaroda', { p_id: cid, p_motivo: mot });
    if (r.error) { $('#ac-ok').disabled = false; $('#ac-msg').innerHTML = `<div class="msg erro">${esc(semRede(r.error) ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : r.error.message)}</div>`; return; }
    const o = LS.get('conclusoes', {}) || {}; delete o[id]; LS.set('conclusoes', o); aviso('Conclusão anulada.', 'ok'); volta();
  };
}
// «O meu dia» (técnico/supervisor): o que a equipa fez hoje de cava-roda e mulching
// v301: o plantio (registos reais) também conta como actividade do dia
const temAct = (e) => !!(e && (e.actividade || e.plantio));
const linhaPltEquipa = (e) => e.plantio ? `<div class="pequeno" style="margin:0 0 6px 8px">🌳 ${ETAPAS_PLT.filter(([k]) => e.plantio[k]).map(([k, , q]) => `<span>${q}</span> ${num(e.plantio[k])}`).join(' · ')} (${num(e.plantio.campos || 0)} <span>campos</span>)</div>` : '';
const nomeActEq = (e) => [e.actividade ? '🌱 <span>Cava-roda e mulching</span>' : '', e.plantio ? '🌳 <span>Plantio</span>' : ''].filter(Boolean).join(' · ');
// ===== v333 (04/12/2026, Valdo: «Aprovo o desenho»; «Ainda não há plantio, pode é se testar o plantio»): o plantio de hoje no Hoje =====
// Técnico, supervisor e gestor: uma tabela por equipa e etapa (campos, quanto fez hoje, meta do dia, %, pessoas). Activista: uma linha por
// etapa («Abertura de covas: 120 de 200 (60 %)»). Servidor: plantio_hoje (real e, com o plantio em teste, os testes) + o que está no telefone.
// Meta do dia = meta por pessoa por dia (config plantio_metas) × pessoas; enquanto não houver metas, «por definir».
// v334 (05/12/2026, Valdo: cada campo 140 covas; por equipa por dia: demarcação e abertura 3 campos, preparação e plantio 5 campos no mesmo dia):
// com plantio_metas.por = 'equipa', a meta do dia é a da equipa (não se multiplica pelas pessoas).
let _pltHojeEm = 0;
async function carregarPltHoje(forcar) {
  const papel = S.perfil?.papel, real = camposPlantio().length > 0, teste = pltTesteOn();
  if (!navigator.onLine || !(real || teste) || !['activista', 'tecnico', 'supervisor', 'gestor', 'director', 'me'].includes(papel)) return;
  if (!forcar && Date.now() - _pltHojeEm < 60000) return; _pltHojeEm = Date.now();
  const [r, t] = await Promise.all([real ? sb.rpc('plantio_hoje', { p_teste: false }) : Promise.resolve({ data: null }), teste ? sb.rpc('plantio_hoje', { p_teste: true }) : Promise.resolve({ data: null })]);
  const v = { d: hojeISO(), real: r.error ? (LS.get('pltHoje') || {}).real || null : r.data, teste: t.error ? (LS.get('pltHoje') || {}).teste || null : t.data };
  if (v.real?.metas || v.teste?.metas) v.metas = v.real?.metas || v.teste?.metas;
  LS.set('pltHoje', v);
}
const metaPltDia = (k) => { const m = (LS.get('pltHoje') || {}).metas; const v = m && +m[k === 'pp' || k === ET_PP ? 'preparacao' : k]; return v > 0 ? v : null; };
// v333: o que este telefone já enviou (2 dias), para o Hoje não perder o registo enquanto o servidor não é lido outra vez
function guardarPltEnviado(x) { const L = (LS.get('pltEnviados', []) || []).filter((y) => y.data >= diaDe(Date.now() - 86400000) && y.id !== x.id); const { fotos, _enviadas, _recusa, ...r } = x; L.push(r); LS.set('pltEnviados', L.slice(-200)); }
// registos de hoje: servidor + fila do telefone (por enviar) + os enviados por este telefone, sem repetir
function regsPltHoje(teste) {
  const h = hojeISO(), c = LS.get('pltHoje') || {}, srv = c.d === h ? ((teste ? c.teste : c.real)?.registos || []) : [];
  const ids = new Set(srv.map((x) => x.id)), eu = S.perfil?.nome || '';
  const loc = [...filaPlt().map((x) => ({ ...x, _fila: true })), ...(LS.get('pltEnviados', []) || [])].filter((x) => !!x.teste === !!teste && x.data === h && !ids.has(x.id) && ids.add(x.id)).map((x) => { const a = (S.areas || []).find((y) => y.id === x.area_id) || {};
    return { ...x, equipa: x.activista_id ? nomeAct(x.activista_id) : null, quem: eu, eu: true, produtor: a.produtor || x.produtor, pr: a.pr, area_n: a.area_n, comunidade: a.comunidade, local: !!x._fila }; });
  return [...srv, ...loc];
}
function gruposPltHoje(L, teste) {
  const g = new Map();
  for (const x of L) { const ke = teste ? 'u:' + (x.quem || '') : (x.activista_id || 'u:' + (x.quem || '')), ed = etapaDia(x.etapa), k = ke + '|' + ed;
    const o = g.get(k) || { eq: teste ? `🧪 ${x.quem || ''}` : (x.equipa || `${x.quem || ''} (sem equipa)`), ke, etapa: ed, q: 0, campos: new Map(), cp: new Map(), local: 0 };
    if (ed === 'pp') { const c = o.cp.get(x.area_id) || { p: 0, l: 0 }; if (x.etapa !== 'plantio') c.p += x.quantidade || 0; if (x.etapa !== 'preparacao') c.l += x.quantidade || 0; o.cp.set(x.area_id, c); }   // v335: em cada campo, a maior das duas
    else o.q += x.quantidade || 0;
    o.campos.set(x.area_id, x.produtor || x.area_id); if (x.local) o.local++; g.set(k, o); }
  for (const o of g.values()) if (o.etapa === 'pp') o.q = [...o.cp.values()].reduce((n, c) => n + Math.max(c.p, c.l), 0);
  const pes = new Map(); for (const x of L) { const ke = teste ? 'u:' + (x.quem || '') : (x.activista_id || 'u:' + (x.quem || '')); pes.set(ke, Math.max(pes.get(ke) || 0, x.pessoas || 0)); }
  return [...g.values()].map((o) => ({ ...o, pessoas: pes.get(o.ke) || 0 })).sort((a, b) => a.eq.localeCompare(b.eq) || ETAPAS_DIA.findIndex((e) => e[0] === a.etapa) - ETAPAS_DIA.findIndex((e) => e[0] === b.etapa));
}
// v335: a parte do dia de cada equipa = soma de (quantidade ÷ meta) das etapas desse dia
function diaPltEquipas(G) { const m = new Map(); for (const o of G) { const mt = metaTxtPlt(o), d = m.get(o.ke) || { eq: o.eq, f: 0, falta: false, n: 0 }; d.n++; if (mt) d.f += o.q / mt; else d.falta = true; m.set(o.ke, d); } return m; }
const metaPltPorEq = () => ((LS.get('pltHoje') || {}).metas || {}).por === 'equipa';
const metaTxtPlt = (o) => { const m = metaPltDia(o.etapa); return !m ? null : metaPltPorEq() ? m : (o.pessoas ? m * o.pessoas : null); };
function tabelaPltHoje(teste) {
  const G = gruposPltHoje(regsPltHoje(teste), teste), c = pltCurso(), emCurso = c && !!c.teste === !!teste;
  if (!G.length && !emCurso) return teste ? '<p class="pequeno">🧪 <span>Nenhum registo de teste do plantio hoje.</span></p>' : '<p class="pequeno"><span>Nenhum registo do plantio hoje.</span></p>';
  const cor = (pct) => `<b style="color:${pct >= 100 ? 'var(--ok,#2e7d32)' : pct >= 70 ? '#b26a00' : '#c62828'}">${pct} %</b>`, DIA = diaPltEquipas(G);
  const linhas = G.map((o, i) => { const mt = metaTxtPlt(o), pct = mt ? Math.round(100 * o.q / mt) : null, d = DIA.get(o.ke), ult = !G[i + 1] || G[i + 1].ke !== o.ke;
    const tot = ult && d && d.n > 1 ? `<tr class="plt-dia"><td class="sem-trad">${esc(o.eq)}</td><td colspan="4"><b>Dia (soma das etapas)</b></td><td class="n">${d.falta ? '—' : cor(Math.round(100 * d.f))}</td><td class="n">${o.pessoas || '—'}</td></tr>` : '';
    return `<tr><td class="sem-trad">${esc(o.eq)}</td><td>${nomeEtapa(o.etapa)}</td><td class="sem-trad">${[...o.campos.values()].map(esc).join(', ')}</td><td class="n">${num(o.q)}${o.local ? ' <span class="pequeno">(no telefone)</span>' : ''}</td>
      <td class="n">${mt ? num(mt) : '<span class="pequeno">por definir</span>'}</td><td class="n">${pct != null ? cor(pct) : '—'}</td><td class="n">${o.pessoas || '—'}</td></tr>${tot}`; }).join('');
  return (G.length ? `<div style="overflow-x:auto" id="plt-hoje-${teste ? 't' : 'r'}"><table><tr><th>Equipa</th><th>Etapa</th><th>Campos</th><th class="n">Hoje</th><th class="n">Meta do dia</th><th class="n">%</th><th class="n">Pessoas</th></tr>${linhas}</table></div>` : '')
    + (emCurso ? `<p class="pequeno">🌳 <span>Tem em curso neste telefone:</span> ${nomeEtapa(c.etapa)} · <span class="sem-trad">${esc(((S.areas || []).find((a) => a.id === c.area_id) || {}).produtor || '')}</span></p>` : '')
    + `<p class="pequeno"><span>Hoje = covas marcadas, abertas, ou preparadas e plantadas.</span> ${metaPltDia('demarcacao') || metaPltDia('abertura') || metaPltDia('preparacao') || metaPltDia('plantio') ? (metaPltPorEq() ? '<span>Meta do dia = meta por equipa por dia.</span> <span>Num dia com várias etapas, a % do dia é a soma das partes de cada etapa.</span>' : '<span>Meta do dia = meta por pessoa por dia × pessoas.</span>') : '<span>A meta do dia aparece quando as metas por etapa estiverem definidas.</span>'}</p>`;
}
function cartaoPltHoje() {
  const papel = S.perfil?.papel; if (!['tecnico', 'supervisor', 'gestor', 'director', 'me'].includes(papel)) return '';
  const real = camposPlantio().length > 0, teste = pltTesteOn(); if (!real && !teste) return '';
  return `<div class="cartao" id="hoje-plt"><h2>🌳 <span>Plantio de hoje</span></h2>${real ? tabelaPltHoje(false) : ''}${teste ? `${real ? '<h3 style="font-size:14px;margin:10px 0 4px">🧪 <span>Testes</span></h3>' : `<div class="msg info">🧪 <span>Ainda não há campos da campanha de 2027: aqui aparecem os registos de teste de hoje (não contam para as equipas).</span></div>`}${tabelaPltHoje(true)}` : ''}</div>`;
}
// activista: uma linha por etapa feita hoje pela sua equipa
function linhaPltActHoje() {
  if (!camposPlantio().length) return '';
  const G = gruposPltHoje(regsPltHoje(false).filter((x) => x.activista_id === S.perfil?.activista_id), false);
  if (!G.length) return `<div class="lin"><span>Plantio hoje</span><b>—</b></div>`;
  const d = [...diaPltEquipas(G).values()][0];
  return G.map((o) => { const mt = metaTxtPlt(o);
    return `<div class="lin"><span>🌳 ${nomeEtapa(o.etapa)}</span><b>${num(o.q)}${mt ? ` <span>de</span> ${num(mt)} (${Math.round(100 * o.q / mt)} %)` : ` <span class="pequeno">· <span>meta por definir</span></span>`}</b></div>`; }).join('')
    + (d && d.n > 1 && !d.falta ? `<div class="lin" id="plt-dia-act"><span>🎯 <span>Dia (soma das etapas)</span></span><b>${Math.round(100 * d.f)} %</b></div>` : '');
}
const linhaActEquipa = (e) => linhaPltEquipa(e) + (!e.actividade ? '' : `<div class="pequeno" style="margin:0 0 6px 8px">🌱 <span>Cava-roda</span> ${num(e.actividade.cavaroda || 0)} · <span>Mulching</span> ${num(e.actividade.mulching || 0)} (${num(e.actividade.campos || 0)} <span>campos</span>)</div>`);
// v195 (02/11/2026, sugestão do Raul pelo 💡 às 09:47): ao confirmar uma rega com ⚠️, contou menos plantas vivas do que as regadas
// e a app mandava "corrigir na ficha", mas não encontrava onde (a lista das regas fica no fim da ficha). Agora abre logo a correcção.
async function corrigirRegaAgora(rid, areaId, contadas) {
  const tem = () => (S.regasCampo?.[areaId] || []).some((x) => x.id === rid && x.saida_em);
  if (!tem() && navigator.onLine) { try { const r = await sb.rpc('regas_campo', { p_area: areaId }); if (!r.error && Array.isArray(r.data)) (S.regasCampo ||= {})[areaId] = r.data; } catch {} }
  const ar = S.areas.find((x) => x.id === areaId);
  if (tem() && ar && PODE_CORRIGIR_PLANTAS.includes(S.perfil?.papel) && meuCampo(ar)) return ecraCorrigirPlantas(rid, areaId, contadas);
  abrirFicha(areaId);
}
// v241: linha do tuk-tuk em «Regas deste campo» e correcção (técnico, supervisor e gestor; o activista não)
const TUK_CHEG = { nova: 'viagem nova', mesmo_tanque: 'a mesma água do campo anterior', ja_estava: 'a água já estava no campo' };
function linhaTukRega(v, areaId, podeCorr) {
  if (!v.agua_em && !v.tuk_chegada) return '';
  const nome = v.tuk_codigo || v.tuk_outro, bt = podeCorr && v.saida_em && (S.tuks || []).length ? `<div style="margin-top:4px"><button class="chip" onclick="ecraCorrigirTuk('${esc(v.id)}','${esc(areaId)}')">🛺 Corrigir o tuk-tuk</button></div>` : '';
  return `<div class="pequeno">💧 <span>Água às</span> ${v.agua_em ? fmtHora(v.agua_em) : '—'} · 🛺 ${nome ? `<b class="sem-trad">${esc(nome)}</b>${v.tuk_chegada && v.tuk_chegada !== 'nova' ? ` · <span>${TUK_CHEG[v.tuk_chegada] || ''}</span>` : ''}` : '<span>sem tuk-tuk registado</span>'}${v.tukPend ? ' · <span>Correcção no telefone: é enviada quando houver rede.</span>' : v.tuk_corrigido_em ? ' · <span>corrigido</span>' : ''}${Array.isArray(v.tuk_extra) && v.tuk_extra.length ? `<div>💧 <span>Mais água:</span> ${v.tuk_extra.map((x) => `${x.em ? fmtHora(x.em) : '—'} 🛺 <b class="sem-trad">${esc(x.codigo || x.outro || '')}</b>`).join(' · ')}</div>` : ''}${bt}</div>`;
}
function ecraCorrigirTuk(rid, areaId) {
  const v = (S.regasCampo?.[areaId] || []).find((x) => x.id === rid), a = S.areas.find((x) => x.id === areaId);
  if (!v || !a) return;
  folha(`<h2>🛺 Corrigir o tuk-tuk</h2><p class="pequeno">${esc(a.produtor)} · ${fmtData(v.data)} · ${fmtHora(v.entrada_em)}–${fmtHora(v.saida_em)} · ${esc(v.quem || '')}</p>
    <div class="lin"><span>Tuk-tuk gravado</span><b class="sem-trad">${esc(v.tuk_codigo || v.tuk_outro || '—')}</b></div>
    <label>Tuk-tuk certo<select id="ct-cod" onchange="$('#ct-out-l').style.display = this.value === '?' ? '' : 'none'">${opcoesTuk()}</select></label>
    <label id="ct-out-l" style="display:none">Escreva o que sabe do tuk-tuk (ou «não sei»)<input id="ct-out" type="text" maxlength="60"></label>
    <label>Como chegou a água<select id="ct-cheg"><option value="nova">O tuk-tuk chegou com água nova (viagem nova)</option><option value="mesmo_tanque">A mesma água do campo anterior</option><option value="ja_estava">A água já estava no campo</option></select></label>
    <label>Motivo da correcção<textarea id="ct-mot" rows="2"></textarea></label>
    <p class="pequeno">Fica registado quem corrigiu, quando, o que estava e o motivo. Funciona sem rede.</p>
    <button class="btn" onclick="gravarCorrecaoTuk('${esc(rid)}','${esc(areaId)}')">Gravar a correcção</button>
    <button class="btn sec" onclick="abrirFicha('${esc(areaId)}')">Voltar</button>`);
  if (v.tuk_chegada) $('#ct-cheg').value = v.tuk_chegada;
}
function gravarCorrecaoTuk(rid, areaId) {
  const c = $('#ct-cod').value, out = $('#ct-out').value.trim(), mot = $('#ct-mot').value.trim();
  if (!c) return alert('Escolha o tuk-tuk. O código está escrito no tuk-tuk.');
  if (c === '?' && out.length < 2) return alert('Escreva o que sabe do tuk-tuk (ou «não sei»).');
  if (mot.length < 3) return alert('Escreva o motivo da correcção.');
  const f = LS.get('filaAlt', []).filter((x) => !(x.tipo === 'tuk_rega' && x.registo_id === rid)); LS.set('filaAlt', f);
  porNaFilaAlt({ tipo: 'tuk_rega', area_id: areaId, registo_id: rid, codigo: c === '?' ? null : c, outro: c === '?' ? out : null, chegada: $('#ct-cheg').value, motivo: mot, em: new Date().toISOString() });
  abrirFicha(areaId, '<div class="msg ok">Correcção guardada.</div>');
}
function ecraCorrigirPlantas(rid, areaId, contadas) {
  const v = (S.regasCampo?.[areaId] || []).find((x) => x.id === rid), a = S.areas.find((x) => x.id === areaId);
  if (!v || !a) return;
  folha(`<h2>Corrigir as plantas regadas</h2><p class="pequeno">${esc(a.produtor)} · ${fmtData(v.data)} · ${fmtHora(v.entrada_em)}–${fmtHora(v.saida_em)} · ${esc(v.quem || '')}</p>
    <div class="lin"><span>Plantas regadas gravadas</span><b>${num(v.plantas_regadas)}</b></div>
    <div class="lin"><span>Na base</span><b>${plantasTxt(a)}</b></div>
    ${contadas >= 0 ? `<div class="lin"><span>Plantas vivas que contou no campo</span><b>${num(contadas)}</b></div>` : ''}
    <label>Número certo de plantas regadas<input id="cp-n" type="number" inputmode="numeric" min="0"></label>
    <label>Motivo da correcção<textarea id="cp-mot" rows="2" placeholder="Ex.: esqueceu-se de mudar o número"></textarea></label>
    <p class="pequeno">Fica registado quem corrigiu, quando, o número que estava e o motivo. Funciona sem rede.</p><div id="cp-msg"></div>
    <button class="btn" onclick="gravarCorrecaoPlantas('${esc(rid)}','${esc(areaId)}')">Gravar a correcção</button>
    <button class="btn sec" onclick="abrirFicha('${esc(areaId)}')">Voltar</button>`);
}
function gravarCorrecaoPlantas(rid, areaId) {
  const a = S.areas.find((x) => x.id === areaId), n = Number($('#cp-n').value), mot = $('#cp-mot').value.trim();
  if ($('#cp-n').value === '' || !Number.isInteger(n) || n < 0) return alert('Escreva o número de plantas regadas.');
  if (mot.length < 3) return alert('Escreva o motivo da correcção.');
  // v234 (11/11/2026, sugestão do Guidion pelo 💡 às 16:21): ele escrevia o mesmo número para confirmar a rega; o servidor não muda nada
  // com o mesmo número e o ⚠️ ficava. Agora a app diz que não há nada para corrigir e leva ao «✓ Está certo».
  const v = (S.regasCampo?.[areaId] || []).find((x) => x.id === rid);
  if (v && Number(v.plantas_regadas) === n) {
    const al = (LS.get('meuDia')?.d?.alertas || []).find((x) => x.registo_id === rid), el = $('#cp-msg');
    const h = `<div class="msg erro"><span>O número é igual ao que está gravado: não há nada para corrigir.</span>${al ? ' <span>Se a rega está certa, use «✓ Está certo».</span>' : ''}</div>`
      + (al ? `<button class="chip" onclick="ecraConfirmarRega('${esc(rid)}', '${esc(al.tipo)}', ${Number(al.plantas) || 0}, ${Number(al.base) || 0}, '${esc(areaId)}')">✓ Está certo</button>`
        // v257 (23/11/2026, sugestão do Guidion pelo 💡 às 11:52): numa rega sem aviso ⚠️ não havia botão e parecia que a app pedia outro número
        : `<div class="msg ok" id="cp-semaviso"><span>Esta rega não tem nenhum aviso ⚠️ por confirmar: não precisa de fazer mais nada.</span> <span>Se as plantas vivas do campo são menos do que as da base, peça uma recontagem das plantas.</span></div>`);
    if (el) el.innerHTML = h; else alert('O número é igual ao que está gravado: não há nada para corrigir.');
    return;
  }
  if (a && plantasN(a) > 0 && n > plantasN(a) && !confirm(`Escreveu ${n}, mas a base diz ${plantasTxt(a)}. Confirma?`)) return;   // v167: acima da base
  const f = LS.get('filaAlt', []).filter((x) => !(x.tipo === 'plantas_rega' && x.registo_id === rid)); LS.set('filaAlt', f);   // só a última correcção
  porNaFilaAlt({ tipo: 'plantas_rega', area_id: areaId, registo_id: rid, plantas: n, motivo: mot, em: new Date().toISOString() });
  abrirFicha(areaId, '<div class="msg ok">Correcção guardada.</div>');
}
async function monitoriasDoCampo(id) {
  const r = await sb.rpc('monitorias_campo', { p_area: id }); const el = $('#f-mon');
  if (r.error || !el || !Array.isArray(r.data) || !r.data.length) return;
  el.innerHTML = `<div class="cartao" style="margin-top:10px"><h2>Monitoria deste campo</h2>` + r.data.map((v) => `<div class="lin"><span>${fmtData(v.data_rega)} · ${esc(v.verificador || '')}</span><b>nota ${Number(v.nota).toLocaleString(LOC)}${v.solo_regado === false ? ' · <span style="color:#b42318">não regado</span>' : ''}
      ${fotoVisivel(v.foto_path) ? ` <button class="chip" onclick="verFoto('monitoria-fotos', '${esc(v.foto_path)}', 'Monitoria · rega de ${esc(fmtData(v.data_rega))} · nota ${esc(String(v.nota))}')">Ver fotografia</button>` : ''}</b></div>`).join('') + '</div>';
}

// ---------- avisos da monitoria à equipa (11/10/2026, Valdo) ----------
// Campos verificados nos últimos 14 dias com plantas sem solo húmido. Vermelho = campo não regado (< 80%).
async function carregarAvisos() {
  const r = await sb.rpc('avisos_monitoria');
  if (!r.error && Array.isArray(r.data)) { S.avisos = r.data; LS.set('avisos', S.avisos); }
}
const avisos = () => (Array.isArray(S.avisos) ? S.avisos : LS.get('avisos', []) || []);
// v196 (02/11/2026, sugestão do Nuro): as plantas mortas não contam no aviso (o servidor já não as conta em sem_rega).
const mortasAviso = (v) => (Number(v.mortas_sem) > 0 ? ` · mortas não contam: ${v.mortas_sem}` : '');
const textoAviso = (v) => `${v.sem_rega} de ${v.plantas_obs} plantas da amostra sem solo húmido${mortasAviso(v)} · nota ${Number(v.nota).toLocaleString(LOC)}`;
// Aviso a quem ainda não fez nenhuma rega de teste (v92, 21/10/2026, sugestão aceite pelo Valdo): técnico e supervisor.
// Desaparece logo que haja uma rega de teste (no servidor, na fila do telefone ou em curso).
// ---------- dia sem rega: constrangimento da equipa (v116, 26/10/2026, Valdo: "É preciso ter um campo de constrangimentos para
// casos de não haver rega para uma equipa, não chegar o tuk tuk") ----------
// O activista regista a sua equipa; técnico, supervisor e gestor as equipas que vêem. Funciona sem rede (fila 'dia_sem_rega').
const MOTIVOS_DSR = [['tuk_tuk', 'O tuk-tuk não chegou'], ['avaria_tuk_tuk', 'Tuk-tuk avariado ou sem combustível'], ['avaria_camiao', 'Camião avariado'], ['sem_agua', 'Sem água na fonte ou no poço'],
  ['chuva', 'Choveu: não foi preciso regar'], ['material', 'Falta de material (bidões, regadores)'], ['equipa', 'A equipa não compareceu'],
  ['regou_sem_registo', 'A equipa regou, mas não registou na app'], ['outro', 'Outro motivo']];
// v165 (31/10/2026, Valdo): observação obrigatória quando o motivo sozinho não explica. "Falta de material… têm que dizer que material
// faltou. Na equipa não compareceu, também é obrigatório dizer porquê. Isto o activista pode não saber, mas o técnico/supervisor tem que saber."
function obsDsr(mot) {
  if (mot === 'material') return 'Que material faltou?';
  if (mot === 'regou_sem_registo') return 'Porque não registou? (sem telemóvel, sem rede, GPS…)';
  if (mot === 'outro') return 'Escreva o motivo.';
  if (mot === 'equipa' && !souActivista()) return 'Porque é que a equipa não compareceu?';
  return null;
}
function ligarObsDsr(nome, obsId, lblId) {
  const upd = () => { const m = document.querySelector(`input[name="${nome}"]:checked`)?.value, q = m && obsDsr(m), l = $('#' + lblId);
    if (l) l.innerHTML = q ? `<span>Observação (obrigatória)</span>: <span>${q}</span>` : '<span>Observação (opcional)</span>'; };
  document.querySelectorAll(`input[name="${nome}"]`).forEach((x) => x.onchange = upd); upd();
}
const nomeMotivoDsr = (m) => (MOTIVOS_DSR.find((x) => x[0] === m) || [m, m])[1];
async function carregarDiasSemRega() {
  const de = new Date(Date.now() - 14 * 864e5).toLocaleDateString('sv-SE');
  const r = await sb.rpc('dias_sem_rega_lista', { p_de: de, p_ate: hojeISO() }); if (r.error || !Array.isArray(r.data)) return;
  const pend = LS.get('filaAlt', []).filter((x) => x.tipo === 'dia_sem_rega').map((x) => ({ ...x.d, pendente: true }));
  const rem = new Set(LS.get('filaAlt', []).filter((x) => x.tipo === 'dia_sem_rega_rem').map((x) => x.dsr_id));
  LS.set('diasSemRega', [...pend, ...r.data.filter((x) => !pend.some((y) => y.id === x.id) && !rem.has(x.id))]);
}
function equipasDsr() {
  if (souActivista()) return S.perfil.activista_id ? [S.activistas.find((t) => t.id === S.perfil.activista_id) || { id: S.perfil.activista_id, nome: S.perfil.nome }] : [];
  return (S.activistas || []).filter((t) => t.activo !== false && (S.perfil.papel === 'gestor' || (S.visiveis || []).includes(t.id))).sort((a, b) => a.nome.localeCompare(b.nome));
}
function cartaoDiaSemRega() {
  if (!PODE_REGAR.includes(S.perfil?.papel) || !equipasDsr().length) return '';
  const h = hojeISO(), ontem = new Date(Date.now() - 864e5).toLocaleDateString('sv-SE');
  // v279 (29/11/2026, Valdo: «estes dados são da rega… o cartão fique no modo expansível»): sem rega, só os registos desde o fim da rega;
  // o botão em cima e a lista fechada, abre ao tocar
  const L = (LS.get('diasSemRega', []) || []).filter((x) => diasRecentes(7).includes(x.data) && (regaOn() || (x.ate || x.data) >= REGA_FIM));
  return `<div class="cartao" style="border-left:4px solid var(--warn,#b26b00)"><h2 style="margin-top:0">⚠️ <span>Dia sem actividade</span></h2>
    <p class="pequeno">A equipa não pôde trabalhar (material, chuva, equipa ausente…)? Registe aqui o motivo.</p>
    <button class="btn sec" onclick="ecraDiaSemRega()">⚠️ Registar dia sem actividade</button>
    ${L.length ? `<details class="fi-mais" id="dsr-lista"${window.__TAR_ABERTAS ? ' open' : ''}><summary><span>Ver os registos dos últimos 7 dias</span> (${L.length})</summary>` : '<p class="pequeno">Nenhum dia sem actividade registado nos últimos 7 dias.</p>'}
    ${L.map((x) => `<div class="lin" style="display:block"><div><b class="sem-trad">${esc(x.activista || nomeAct(x.activista_id))}</b> · ${x.data === h ? '<span>hoje</span>' : x.data === ontem ? '<span>ontem</span>' : fmtData(x.data)}${x.ate ? ` <span>até</span> ${fmtData(x.ate)}` : ''}${x.produtor ? ` · <span class="sem-trad">${esc(x.produtor)}</span>` : ''}: <span>${nomeMotivoDsr(x.motivo)}</span>${x.todo_dia === false ? ' <span>(parte do dia)</span>' : ''}${x.pendente ? ' · <span>por enviar</span>' : ''}${x.por_confirmar ? ' · <span>por confirmar pelo técnico ou supervisor</span>' : x.confirmado_nome && x.papel_quem === 'activista' ? ` · ✓ <span>confirmado por</span> <span class="sem-trad">${esc(x.confirmado_nome)}</span>` : ''}</div>
      ${x.descricao ? `<div class="pequeno sem-trad">${esc(x.descricao)}</div>` : ''}${x.foto_path ? `<button class="chip" onclick="verFoto('rega-fotos', '${esc(x.foto_path)}', '${esc(x.activista || '')}')">📷 Fotografia</button>` : x.foto && x.pendente ? ' <span class="pequeno">📷</span>' : ''}${x.meu !== false ? `<button class="chip" onclick="removerDiaSemRega('${esc(x.id)}')">Remover (engano)</button>` : ''}</div>`).join('')}${L.length ? '</details>' : ''}</div>`;
}
const diasRecentes = (n) => Array.from({ length: n }, (_, i) => new Date(Date.now() - i * 864e5).toLocaleDateString('sv-SE'));
function ecraDiaSemRega(pre) {
  const eq = equipasDsr(); if (pre && !eq.some((t) => t.id === pre)) { const t = (S.activistas || []).find((x) => x.id === pre); if (t) eq.push(t); }
  if (!eq.length) return aviso('Sem equipas na sua lista.', 'erro');
  folha(`<h2>⚠️ <span>Dia sem actividade</span></h2>
    ${eq.length > 1 ? `<label>Equipa (activista)<select id="dsr-act" class="sem-trad"><option value="">—</option>${eq.map((t) => `<option value="${t.id}">${esc(t.nome)}</option>`).join('')}</select></label>` : `<p><b class="sem-trad">${esc(eq[0].nome)}</b></p><input type="hidden" id="dsr-act" value="${eq[0].id}">`}
    <div id="dsr-tel"></div>
    <label>Dia<select id="dsr-dia">${diasRecentes(7).map((d, i) => `<option value="${d}">${i === 0 ? 'Hoje' : i === 1 ? 'Ontem' : fmtData(d)}</option>`).join('')}</select></label>
    <p class="pequeno">Pode registar até 7 dias depois.</p>
    <label>Porque não houve actividade?</label>
    <div id="dsr-mot">${MOTIVOS_DSR.map(([k, t]) => `<label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="radio" name="dsr-m" value="${k}" style="width:auto"> <span>${t}</span></label>`).join('')}</div>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="dsr-todo" checked style="width:auto"> <span>Não houve actividade o dia todo</span></label>
    <p class="pequeno">Tire o visto se o trabalho parou a meio do dia.</p>
    <label><span id="dsr-obs-l">Observação (opcional)</span><textarea id="dsr-obs" rows="2" placeholder="Ex.: esperámos pelo tuk-tuk até às 10:00"></textarea></label>
    <label>Repetir até (opcional)<input id="dsr-ate" type="date"></label>
    <p class="pequeno">Se o mesmo motivo vale para os próximos dias (por exemplo, activista fora da rega), escolha até que dia. Fica registado para cada dia até essa data.</p>
    ${campoFoto('dsr-foto', 'Fotografia (opcional): a fonte sem água, a equipa à espera…')}<p class="pequeno" id="dsr-foto-ok"></p>
    <button class="btn" onclick="gravarDiaSemRega()">Guardar</button><button class="btn sec" onclick="fecharFolha()">Cancelar</button>`);
  S.dsrFoto = null; if (pre && $('#dsr-act') && $('#dsr-act').tagName === 'SELECT') $('#dsr-act').value = pre;
  const telAviso = () => { const a = $('#dsr-act').value, h = $('#dsr-dia').value === hojeISO() && a ? linhaTelEq(a) : ''; $('#dsr-tel').innerHTML = h ? `<div class="msg info">${h}</div>` : ''; };   // v315
  if ($('#dsr-act').tagName === 'SELECT') $('#dsr-act').addEventListener('change', telAviso);
  ligarObsDsr('dsr-m', 'dsr-obs', 'dsr-obs-l');
  const minAte = () => { const d = $('#dsr-dia').value; $('#dsr-ate').min = d; $('#dsr-ate').max = new Date(new Date(d + 'T12:00:00').getTime() + 30 * 864e5).toLocaleDateString('sv-SE'); };
  $('#dsr-dia').onchange = () => { minAte(); telAviso(); }; minAte(); telAviso();
  ligarFoto('dsr-foto', null, async (foto) => { S.dsrFoto = foto; $('#dsr-foto-ok').innerHTML = foto ? '<span style="color:var(--ok,#2e7d32)">✓ Fotografia junta</span>' : ''; });
}
// fotografia opcional (v117, 26/10/2026, Valdo: "Sim"): fica no telefone (IndexedDB dsr-<id>) até haver rede; rega-fotos/<perfil>/dsr-<id>.jpg
async function enviarDiaSemRega(d) {
  let foto = null, caminho = null;
  if (d.foto) { try { foto = await FOTOS.ler('dsr-' + d.id); } catch {} foto = foto || S.fotosMem?.['dsr-' + d.id] || null; }
  if (foto) { caminho = `${S.perfil.id}/dsr-${d.id}.jpg`; const up = await sb.storage.from('rega-fotos').upload(caminho, foto, { contentType: 'image/jpeg', upsert: true }); if (up.error) return { error: fotoRecusada(up.error) ? erroFoto(up.error) : { message: up.error.message } }; }
  const arg = { p_id: d.id, p_activista: d.activista_id, p_data: d.data, p_motivo: d.motivo, p_todo_dia: d.todo_dia, p_descricao: d.descricao, p_lat: d.lat, p_lon: d.lon, p_foto: caminho,
    p_area: d.area_id || null, p_entrada: d.entrada_em || null, p_ate: d.ate || null };
  const r = d.sem_act ? await sb.rpc('gravar_dia_sem_rega5', { ...arg, p_sem_act: d.sem_act }) : await sb.rpc('gravar_dia_sem_rega4', arg);   // v247
  if (!r.error && foto) { try { await FOTOS.apagar('dsr-' + d.id); } catch {} }
  return r;
}
async function gravarDiaSemRega() {
  const act = $('#dsr-act').value, mot = document.querySelector('input[name="dsr-m"]:checked')?.value, obs = $('#dsr-obs').value.trim();
  if (!act) return alert('Escolha a equipa.');
  if (!mot) return alert('Escolha o motivo.');
  if (obsDsr(mot) && obs.length < 3) { $('#dsr-obs').focus(); return alert(obsDsr(mot)); }
  const ate = $('#dsr-ate').value || null, dia = $('#dsr-dia').value;
  if (ate && (ate < dia || ate > $('#dsr-ate').max)) return alert('Data «repetir até» inválida (no máximo 30 dias).');
  const d = { id: crypto.randomUUID(), activista_id: act, activista: nomeAct(act), data: dia, ate: ate && ate > dia ? ate : null, motivo: mot, todo_dia: $('#dsr-todo').checked, descricao: obs || null,
    lat: S.pos ? +S.pos[0].toFixed(6) : null, lon: S.pos ? +S.pos[1].toFixed(6) : null, foto: !!S.dsrFoto };
  if (S.dsrFoto) { try { await FOTOS.guardar('dsr-' + d.id, S.dsrFoto); } catch { (S.fotosMem ||= {})['dsr-' + d.id] = S.dsrFoto; } S.dsrFoto = null; }
  // v247: o activista que regista hoje um dia sem rega passa logo à cava-roda e ao mulching (ou diz porque não)
  if (regaOn() && souActivista() && act === S.perfil?.activista_id && dia === hojeISO() && vaiFazerAct(null, mot)) return ecraDepoisSemRega(d);   // v277: só com a rega ligada
  await guardarDsrLocal(d);
  fecharFolha(); actSync(); sincronizar(true); aviso('Guardado. É enviado quando houver rede.', 'ok');
  if ($('#e-hoje')?.classList.contains('on')) desenharHoje();
}
// Entrada marcada mas não houve rega (v118, 27/10/2026, Tec. Shella pelo telefone do Eduardo: "a água não chega no campo e o activista fez
// foto de entrada logo cedo à espera de material… como registar que não regou?"): a entrada sai de curso e fica um "dia sem rega"
// ligado a este campo (com a hora da entrada e a fotografia da entrada). Nas regas de teste só se anula a entrada.
// v140 (29/10/2026, sugestão do Rotina Carlos pelo 💡: "diz que devo concluir o campo em curso. Mas quando clico em voltar no campo
// em curso não aceita"): a entrada em curso era de um campo que saiu da lista do activista (passou para outra equipa ou saiu da rega);
// a ficha não abria e a app ficava presa. Agora explica e deixa anular essa entrada.
function fichaEmCursoFora(id, nota = '') {
  const ent = LS.get('emCurso'); if (!ent || ent.area_id !== id) return;
  S.fichaAberta = id;
  folha(`${nota}<h2 style="margin-top:0">${esc(ent.produtor || id)}</h2><p class="pequeno sem-trad">${esc(id)}</p>
    <div class="msg erro"><span>Tem uma entrada marcada às</span> ${fmtHora(ent.entrada_em)} (${fmtData(String(ent.entrada_em).slice(0, 10))}) <span>neste campo, mas o campo já não está na sua lista (passou para outra equipa ou saiu da rega). Não dá para continuar esta rega.</span></div>
    <p class="pequeno">Anule a entrada para poder marcar a entrada noutro campo. Se regou este campo, diga ao técnico ou ao supervisor.</p>
    <button class="btn" onclick="anularEntradaFora()">↩️ Anular esta entrada</button>
    <button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
}
function anularEntradaFora() {
  const ent = LS.get('emCurso'); if (!ent) return fecharFolha();
  if (!confirm('Anular esta entrada? Não fica nenhuma rega neste campo.')) return;
  problemaApp('entrada_anulada', `Entrada anulada (campo fora da lista): ${ent.area_id}`, { area: ent.area_id, entrada_em: ent.entrada_em, anulada_em: new Date().toISOString(), fora_da_lista: true });
  anularEntrada(ent, '').then(() => { fecharFolha(); aviso('Entrada anulada. Já pode marcar a entrada noutro campo.', 'ok'); });
}
function ecraNaoRegou() {
  const ent = LS.get('emCurso'); if (!ent) return;
  const a = S.areas.find((x) => x.id === ent.area_id) || { id: ent.area_id };
  const conta = souActivista() || porEquipa(a);
  if (!conta) {
    if (!confirm('Anular esta entrada (rega de teste)? Não fica nenhum registo.')) return;
    return anularEntrada(ent, `<div class="msg ok">Entrada anulada.</div>`);
  }
  folha(`<h2>🚫 <span>Não houve rega neste campo</span></h2>
    <p class="pequeno"><span class="sem-trad">${esc(a.produtor || '')} · ${esc(a.pr || a.id)}</span> · <span>Entrada às</span> ${fmtHora(ent.entrada_em)}</p>
    <label>Porque não houve rega?</label>
    <div id="nr-mot">${MOTIVOS_DSR.filter(([k]) => k !== 'chuva' && k !== 'regou_sem_registo').map(([k, t]) => `<label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="radio" name="nr-m" value="${k}" style="width:auto"> <span>${t}</span></label>`).join('')}</div>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="nr-todo" style="width:auto"> <span>A equipa não vai regar mais nenhum campo hoje</span></label>
    <label><span id="nr-obs-l">Observação (opcional)</span><textarea id="nr-obs" rows="2" placeholder="Ex.: esperámos pelo tuk-tuk até às 10:00"></textarea></label>
    <p class="pequeno"><span>A entrada deixa de estar em curso e fica registado que este campo não foi regado.</span> ${ent.fotos?.entrada ? '<span>A fotografia da entrada fica junta.</span>' : ''}</p>
    <button class="btn aviso" onclick="gravarNaoRegou()">Guardar: não houve rega</button><button class="btn sec" onclick="abrirFicha('${esc(a.id)}')">Voltar</button>`);
  ligarObsDsr('nr-m', 'nr-obs', 'nr-obs-l');
}
async function gravarNaoRegou() {
  const ent = LS.get('emCurso'); if (!ent) return fecharFolha();
  const a = S.areas.find((x) => x.id === ent.area_id) || { id: ent.area_id };
  const mot = document.querySelector('input[name="nr-m"]:checked')?.value, obs = $('#nr-obs').value.trim();
  if (!mot) return alert('Escolha o motivo.');
  if (obsDsr(mot) && obs.length < 3) { $('#nr-obs').focus(); return alert(obsDsr(mot)); }
  const act = S.perfil.activista_id || a.activista_id;
  const d = { id: crypto.randomUUID(), activista_id: act, activista: nomeAct(act), data: hojeISO(), motivo: mot, todo_dia: $('#nr-todo').checked, descricao: obs || null,
    lat: ent.entrada_lat ?? null, lon: ent.entrada_lon ?? null, area_id: a.id, produtor: a.produtor || null, entrada_em: ent.entrada_em, foto: false };
  if (ent.fotos?.entrada && ent.reg_id) {                  // a fotografia da entrada passa a ser a fotografia deste registo
    const k = `${ent.reg_id}-entrada`; let b = null;
    try { b = await FOTOS.ler(k); } catch {} b = b || S.fotosMem?.[k] || null;
    if (b) { try { await FOTOS.guardar('dsr-' + d.id, b); } catch { (S.fotosMem ||= {})['dsr-' + d.id] = b; } d.foto = true; }
  }
  // v247 (20/11/2026, Valdo): sem rega, a equipa faz cava-roda e mulching; a app abre logo esse registo neste campo.
  // Para não o fazer, a pessoa diz porquê (fica no registo do dia sem rega, d.sem_act).
  if (vaiFazerAct(a, mot)) return ecraDepoisSemRega(d, { area: a.id, ent });
  await guardarDsrLocal(d);
  await anularEntrada(ent, `<div class="msg ok">Registado: não houve rega neste campo. É enviado quando houver rede.</div>`);
  sincronizar(true);
}
// v247: depois de «não houve rega» (neste campo ou o dia todo), cava-roda e mulching ou o motivo para não o fazer
const SEM_ACT_FORA = ['equipa', 'regou_sem_registo'];      // a equipa não está, ou regou: não faz sentido perguntar
function vaiFazerAct(a, mot) {
  if (SEM_ACT_FORA.includes(mot) || S.perfil?.so_teste) return false;
  const act = a ? (souActivista() ? S.perfil?.activista_id : a.activista_id) : S.perfil?.activista_id;
  if (!act || !podeComecar(act)) return false;          // depois das 15:30 sem horas extras não se começa
  return a ? podeAct(a) : souActivista() && camposAct().length > 0;
}
const camposAct = () => (S.areas || []).filter((a) => podeAct(a));
async function guardarDsrLocal(d) {
  const f = LS.get('filaAlt', []); f.push({ id: crypto.randomUUID(), tipo: 'dia_sem_rega', d }); LS.set('filaAlt', f);
  LS.set('diasSemRega', [{ ...d, pendente: true, meu: true }, ...(LS.get('diasSemRega', []) || [])]);
}
// motivo do dia sem rega → motivo da cava-roda (as mesmas chaves; o resto vai como «Outro motivo» com o texto)
function motivoActDe(d) {
  const k = MOTIVOS_ACT.some(([x]) => x === d.motivo) ? d.motivo : 'outro';
  const txt = k === 'outro' && d.motivo !== 'outro' ? [nomeMotivoDsr(d.motivo), d.descricao].filter(Boolean).join(': ') : d.descricao;
  return { motivo: k, motivo_texto: txt || null };
}
function ecraDepoisSemRega(d, o = {}) {
  S.semActPend = { d, ...o };
  const aqui = !!o.area, a = aqui ? S.areas.find((x) => x.id === o.area) : null;
  folha(`<h2>🌱 <span>Cava-roda e mulching</span></h2>
    <div class="msg info"><span>Não houve rega. Quando não há rega, a equipa faz cava-roda e mulching nos campos. Conta como dia de trabalho.</span></div>
    ${aqui ? `<p class="pequeno sem-trad">${esc(a?.produtor || '')} · ${esc(a?.pr || o.area)}${a?.area_n != null ? '-' + a.area_n : ''}</p>` : ''}
    <button class="btn principal" id="sa-sim">🌱 <span>${aqui ? 'Fazer agora cava-roda e mulching neste campo' : 'Fazer cava-roda e mulching: escolher o campo'}</span></button>
    <div id="sa-campos"></div>
    <button class="btn sec" id="sa-nao">Não vamos fazer cava-roda e mulching</button>
    <div id="sa-porque" style="display:none"><label><span>Porque não vão fazer cava-roda e mulching? (obrigatório)</span><textarea id="sa-txt" rows="2" placeholder="Ex.: não há enxadas; o campo já está todo feito"></textarea></label>
      <button class="btn aviso" id="sa-ok">Guardar</button></div>`);
  $('#sa-sim').onclick = () => aqui ? semActFazer(o.area) : semActEscolher();
  $('#sa-nao').onclick = () => { $('#sa-porque').style.display = ''; $('#sa-campos').innerHTML = ''; $('#sa-txt').focus(); };
  $('#sa-ok').onclick = async () => {
    const t = $('#sa-txt').value.trim();
    if (t.length < 5) { $('#sa-txt').focus(); return alert('Escreva porque não vão fazer cava-roda e mulching.'); }
    const p = S.semActPend; if (!p) return fecharFolha(); S.semActPend = null;
    p.d.sem_act = t; await guardarDsrLocal(p.d);
    if (p.ent) { await anularEntrada(p.ent, '<div class="msg ok">Registado: não houve rega neste campo nem cava-roda e mulching. É enviado quando houver rede.</div>'); }
    else { fecharFolha(); aviso('Guardado. É enviado quando houver rede.', 'ok'); if ($('#e-hoje')?.classList.contains('on')) desenharHoje(); }
    actSync(); sincronizar(true);
  };
}
// lista dos campos da equipa, os mais perto primeiro (o dia todo sem rega, registado no Hoje)
function semActEscolher() {
  const pos = S.pos, L = camposAct().map((a) => ({ a, m: pos ? distCampo(a, pos) : null })).sort((x, y) => (x.m ?? 1e12) - (y.m ?? 1e12)).slice(0, 12);
  $('#sa-porque').style.display = 'none';
  $('#sa-campos').innerHTML = L.length ? '<p class="pequeno">Escolha o campo onde a equipa está:</p>' + L.map(({ a, m }) => `<div class="lin"><span><span class="sem-trad">${esc(a.produtor || '')} · ${esc(a.pr || a.id)}${a.area_n != null ? '-' + a.area_n : ''}</span>${m != null ? ` · ${m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km'}` : ''}</span><button class="chip" onclick="semActFazer('${esc(a.id)}')">🌱 <span>Começar aqui</span></button></div>`).join('') : '<p class="pequeno">Sem campos na sua lista.</p>';
}
async function semActFazer(id) {
  const p = S.semActPend, a = S.areas.find((x) => x.id === id); if (!p || !a) return abrirFicha(id);
  S.semActPend = null;
  await guardarDsrLocal(p.d);
  if (p.ent) { for (const t of ['entrada', 'rega', 'saida']) { try { await FOTOS.apagar(`${p.ent.reg_id}-${t}`); } catch {} } LS.del('emCurso'); LS.del('rascFotoRega'); desenharMapa(); desenharLista(); }
  actSync(); sincronizar(true);
  const m = motivoActDe(p.d), tec = !souActivista();
  S.actPend = { id, ...m, motivo_tecnico: tec ? (p.ent?.motivo_tecnico || (semTelefone(a.activista_id) ? 'O activista não tem telemóvel' : 'Regista pela equipa')) : null };
  actEntrada(id);
}
// Entrada no campo errado (v119, 28/10/2026, Essumaila: "devia ter opção de voltar ou cancelar… o activista por falha clica no
// produtor que não estava previsto"): só na 1.ª hora e antes da fotografia da rega. Não fica rega; o servidor recebe o aviso
// em problemas_app (tipo 'entrada_anulada') para se poder acompanhar quem anula entradas.
function entradaEngano() {
  const ent = LS.get('emCurso'); if (!ent) return;
  const a = S.areas.find((x) => x.id === ent.area_id) || { id: ent.area_id };
  if (!confirm(`Anular a entrada em ${a.produtor || a.id} (${fmtHora(ent.entrada_em)})? Não fica nenhuma rega neste campo. Depois marque a entrada no campo certo.`)) return;
  problemaApp('entrada_anulada', `Entrada anulada: ${a.id}`, { area: a.id, entrada_em: ent.entrada_em, anulada_em: new Date().toISOString() });
  anularEntrada(ent, '<div class="msg ok">Entrada anulada. Marque a entrada no campo certo.</div>');
}
async function anularEntrada(ent, nota) {
  for (const t of ['entrada', 'rega', 'saida']) { try { await FOTOS.apagar(`${ent.reg_id}-${t}`); } catch {} }
  LS.del('emCurso'); LS.del('rascFotoRega'); actSync(); desenharMapa(); desenharLista();
  abrirFicha(ent.area_id, nota);
}
function removerDiaSemRega(id) {
  if (!confirm('Remover este registo (foi um engano)?')) return;
  const f = LS.get('filaAlt', []), i = f.findIndex((x) => x.tipo === 'dia_sem_rega' && x.d.id === id);
  if (i >= 0) f.splice(i, 1); else f.push({ id: crypto.randomUUID(), tipo: 'dia_sem_rega_rem', dsr_id: id });
  LS.set('filaAlt', f); LS.set('diasSemRega', (LS.get('diasSemRega', []) || []).filter((x) => x.id !== id));
  actSync(); sincronizar(true); if ($('#e-hoje')?.classList.contains('on')) desenharHoje();
}
function cartaoSemTelefone() {
  if (!['tecnico', 'supervisor', 'gestor'].includes(S.perfil?.papel)) return '';
  const L = (S.activistas || []).filter((t) => t.sem_telefone && t.activo !== false && (S.perfil.papel === 'gestor' || (S.visiveis || []).includes(t.id)));
  if (!L.length) return '';
  return `<div class="cartao" style="border-left:4px solid #0b6e8a"><h2 style="margin-top:0">📵 <span>Activistas sem telemóvel</span></h2>
    <p class="pequeno">As regas que registar nos campos destes activistas contam a sério para a equipa deles. Esteja com a equipa desde a entrada até à saída.</p>
    ${L.map((t) => `<div class="lin"><span class="sem-trad">${esc(t.nome)}</span><button class="chip" onclick="verCamposDe('${t.id}')">Ver os campos</button></div>`).join('')}</div>`;
}
// Todas as equipas do técnico/supervisor (gestor: todas), mesmo sem regas hoje (v112): comunidade, pessoas e telemóvel.
function cartaoEquipas() {
  if (!['tecnico', 'supervisor', 'gestor'].includes(S.perfil?.papel)) return '';
  const L = (S.activistas || []).filter((t) => t.activo !== false && (S.perfil.papel === 'gestor' || (S.visiveis || []).includes(t.id)));
  if (!L.length) return '';
  const nC = (id) => S.areas.filter((a) => a.activista_id === id).length;
  return `<div class="cartao"><details><summary><b>👥 <span>As minhas equipas</span> (${L.length})</b></summary>
    <p class="pequeno">Toque num activista para mudar a comunidade, as pessoas da equipa ou marcar que não tem telemóvel.</p>
    ${(() => {
      const linha = (t) => `<div class="lin"><span><span class="sem-trad">${esc(t.nome)}</span><br><span class="pequeno"><span class="sem-trad">${esc(t.comunidade_principal || '—')}</span> · ${nC(t.id)} <span>${nC(t.id) === 1 ? 'campo' : 'campos'}</span> · ${t.equipa_tamanho ? t.equipa_tamanho + ' <span>pessoas</span>' : '<span>equipa por definir</span>'}${t.sem_telefone ? ' · 📵' : ''}</span></span><button class="chip" onclick="ecraTamanho('${t.id}')">Alterar</button></div>`;
      if (S.perfil.papel === 'tecnico') return L.map(linha).join('');
      // v178 (01/11/2026, Valdo: "seria importante que aparecessem os técnicos e os activistas"): supervisor e gestor vêem as equipas por técnico
      const G = {}; L.forEach((t) => { const k = t.tecnico || ''; (G[k] ||= []).push(t); });
      return Object.keys(G).sort((x, y) => (x ? 0 : 1) - (y ? 0 : 1) || x.localeCompare(y)).map((k) => `<div class="pequeno" style="margin:10px 0 2px;font-weight:600">👷 ${k ? `<span>Técnico:</span> <span class="sem-trad">${esc(k)}</span>` : '<span>Sem técnico</span>'} · ${G[k].length} <span>${G[k].length === 1 ? 'activista' : 'activistas'}</span></div>` + G[k].map(linha).join('')).join('');
    })()}</details></div>`;
}
function verCamposDe(id) {
  if (listaPropria()) { S.filtro = 'meus'; LS.set('filtroSup', 'meus'); $('#f-ambito').value = 'meus'; }
  $('#f-sit').value = ''; $('#f-act').value = id; mudar('lista'); desenharLista();
}
// campos da lista sem activista (24/10/2026, Valdo: "não termos campos que não tenham equipas"): técnico e supervisor
function cartaoSemEquipa() {
  if (!['tecnico', 'supervisor'].includes(S.perfil?.papel)) return '';
  const L = porAtribuir(); if (!L.length) return '';
  const comProp = L.filter((a) => propostaId(a) && daMinhaEquipa(propostaId(a))).length;
  return `<div class="cartao" style="border-left:4px solid #c62828"><h2 style="margin-top:0">⚠️ <span>${L.length === 1 ? '1 campo sem equipa' : L.length + ' campos sem equipa'}</span></h2>
    <p class="pequeno">${comProp ? `<span>${comProp === 1 ? '1 tem proposta: basta confirmar.' : comProp + ' têm proposta: basta confirmar.'}</span> ` : ''}<span>Atribua cada campo a um activista da sua equipa.</span></p>
    <button class="btn" onclick="irPorAtribuir()">Atribuir os campos</button></div>`;
}
function irPorAtribuir() {
  if (listaPropria()) { S.filtro = 'meus'; LS.set('filtroSup', 'meus'); $('#f-ambito').value = 'meus'; }
  $('#f-sit').value = 'sem'; mudar('lista'); desenharLista();
}
function cartaoPrimeiroTeste() {
  if (!regaOn()) return '';   // v277: rega desligada
  if (!['tecnico', 'supervisor'].includes(S.perfil?.papel)) return '';
  const n = LS.get('nTestes', null);
  if (n == null || n > 0 || LS.get('emCurso') || filaRegistos().length || Object.keys(LS.get('meusTestes', {}) || {}).length) return '';
  return `<div class="cartao" style="border-left:4px solid #7b3fa0"><h2>🧪 Ainda não fez nenhuma rega de teste</h2>
    <p class="pequeno">A rega de teste serve para experimentar a app no campo. Não conta para a ronda nem para o painel. Funciona sem rede.</p>
    <ol class="pequeno" style="padding-left:18px;margin:6px 0">
      <li>Em Campos ou no Mapa, toque num campo de uma equipa sua.</li>
      <li>No campo, toque em «Cheguei — marcar entrada» e tire a fotografia da entrada.</li>
      <li>Durante a rega, tire a fotografia da rega.</li>
      <li>No fim, toque em «Terminei — marcar saída», escreva as plantas regadas e tire a fotografia da saída.</li>
    </ol>
    <p class="pequeno">Algum problema? Toque em 💡 no topo e junte a captura do ecrã.</p>
    <button class="btn sec" onclick="mudar('lista')">Abrir os campos</button></div>`;
}
// Sugestões feitas (v95, 22/10/2026, Valdo): quem enviou a sugestão vê no Hoje que ela foi feita; "OK" esconde-a no telefone.
async function carregarSugFeitas() {
  if (!S.perfil || S.perfil.papel === 'cliente') return;
  let r = await sb.rpc('minhas_respostas');                   // feitas, aprovadas e recusadas (v112)
  if (r.error && !semRede(r.error)) r = await sb.rpc('minhas_sugestoes_feitas');
  if (!r.error && Array.isArray(r.data)) { LS.set('sugFeitas', r.data); if ($('#e-hoje')?.classList.contains('on') && !$('#hoje-sugf') && cartaoSugFeitas()) desenharHoje(); }
}
// Respostas (v112, 26/10/2026, Valdo): quem enviou vê também quando a sugestão foi aprovada ou recusada, com a mensagem do
// gestor. Fica no telefone (funciona sem rede); "OK" esconde-a até o estado mudar outra vez.
const chaveResp = (x) => x.id + '|' + (x.estado || 'feita');
const RESP_TXT = { feita: ['Feita', 'var(--ok,#2e7d32)'], aprovada: ['Aprovada: vai ser feita', 'var(--warn,#b26b00)'], recusada: ['Não vai ser feita', 'var(--crit,#b42318)'] };
function cartaoSugFeitas() {
  const vistas = LS.get('sugVistas', []) || [], L = (LS.get('sugFeitas', []) || []).filter((x) => !vistas.includes(chaveResp(x)) && !vistas.includes(x.id + ((x.estado || 'feita') === 'feita' ? '' : '|x')));
  if (!L.length) return '';
  return `<div class="cartao" id="hoje-sugf" style="border-left:4px solid var(--ok,#2e7d32)"><h2>💡 <span>${L.length === 1 ? 'Resposta à sua sugestão' : 'Respostas às suas sugestões'}</span></h2>` +
    L.map((x) => { const [t, c] = RESP_TXT[x.estado || 'feita'] || RESP_TXT.feita;
      return `<div class="lin" style="display:block"><div class="sem-trad">«${esc(x.texto)}»</div>
      <div class="pequeno"><b style="color:${c}">${t}</b> · ${fmtData(String(x.avaliada_em).slice(0, 10))}</div>${x.nota ? `<div class="sem-trad" style="margin:4px 0;white-space:pre-wrap">${esc(x.nota)}</div>` : ''}
      <button class="chip" onclick="sugFeitaVista('${esc(chaveResp(x))}')">OK</button></div>`; }).join('') + '</div>';
}
function sugFeitaVista(id) {
  const v = LS.get('sugVistas', []) || []; if (!v.includes(id)) v.push(id); LS.set('sugVistas', v.slice(-200));
  const el = $('#hoje-sugf'); if (el) { const h = cartaoSugFeitas(); if (h) el.outerHTML = h; else el.remove(); }
}
// ---------- mensagens (v258, 23/11/2026, Valdo: "É uma função bastante útil"; "Consegues fazer com que a pessoa possa também responder?") ----------
// O gestor principal escreve a uma pessoa (Gestão › Mensagens). A pessoa vê-a ao abrir a app e no Hoje até tocar em «OK» ou responder.
// A resposta vai a quem mandou (aparece-lhe da mesma maneira e em Gestão › Mensagens). «OK» e as respostas ficam no telefone
// (rega.msgVistas) e vão ao servidor pela fila (filaAlt tipos 'msg_vista' e 'msg_resp'): funciona sem rede.
let _msgEm = 0;
async function carregarMensagens() {
  if (!S.perfil || window.DEMO) return;
  const { data, error } = await sb.rpc('minhas_mensagens');
  if (error || !Array.isArray(data)) return;
  _msgEm = Date.now(); LS.set('mensagens', data);
  somNovasMensagens();
  if ($('#e-hoje')?.classList.contains('on')) { const el = $('#hoje-msg'), h = cartaoMensagens(); if (el) { if (h) el.outerHTML = h; else el.remove(); } else if (h) $('#hoje').insertAdjacentHTML('afterbegin', h); }
}
const msgPorVer = () => { const v = LS.get('msgVistas', []) || []; return (LS.get('mensagens', []) || []).filter((m) => !m.vista_em && !v.includes(m.id)); };
const horaMsg = (t) => `${fmtData(String(t).slice(0, 10))} ${String(new Date(t).toTimeString()).slice(0, 5)}`;
const itemMsg = (m) => `<div class="lin" style="display:block">
  <div class="pequeno"><span>De:</span> <b class="sem-trad">${esc(m.de || '')}</b> · ${horaMsg(m.criada_em)}</div>
  ${m.resposta_a_texto ? `<div class="pequeno"><span>Resposta a:</span> <span class="sem-trad">«${esc(m.resposta_a_texto)}»</span></div>` : ''}
  <div class="sem-trad" style="white-space:pre-wrap;margin:4px 0">${esc(m.texto)}</div>
  <button class="chip" onclick="mensagemVista('${esc(m.id)}')">OK</button> <button class="chip" onclick="ecraResponder('${esc(m.id)}')">↩️ Responder</button></div>`;
const tituloMsg = (n) => `✉️ <span>${n === 1 ? 'Mensagem para si' : 'Mensagens para si'}</span>`;
function cartaoMensagens() {
  const L = msgPorVer(); if (!L.length) return '';
  return `<div class="cartao" id="hoje-msg" style="border-left:4px solid var(--azul,#0b6e8a)"><h2>${tituloMsg(L.length)}</h2>${L.map(itemMsg).join('')}</div>`;
}
function marcarMsgVista(id) {
  const v = LS.get('msgVistas', []) || []; if (!v.includes(id)) v.push(id); LS.set('msgVistas', v.slice(-200));
}
function redesenharMsg() {
  const el = $('#hoje-msg'); if (el) { const h = cartaoMensagens(); if (h) el.outerHTML = h; else el.remove(); }
}
function mensagemVista(id) {
  marcarMsgVista(id);
  const f = LS.get('filaAlt', []); if (!f.some((y) => y.tipo === 'msg_vista' && y.msg_id === id)) { f.push({ id: crypto.randomUUID(), tipo: 'msg_vista', msg_id: id, em: new Date().toISOString() }); LS.set('filaAlt', f); }
  actSync(); redesenharMsg(); if (navigator.onLine) sincronizar(true);
  if ($('#msg-aviso')) { const L = msgPorVer(); if (L.length) $('#msg-aviso').innerHTML = L.map(itemMsg).join(''); else fecharFolha(); }
  desenharRecebidas(); if ($('#gm-lista')) { desenharEnviadas(); numGac('msg', msgPorVer().filter((m) => m.resposta_a).length); }
}
function ecraResponder(id) {
  const m = (LS.get('mensagens', []) || []).find((x) => x.id === id); if (!m) return;
  folha(`<h2>↩️ <span>Responder</span></h2>
    <div class="pequeno"><span>De:</span> <b class="sem-trad">${esc(m.de || '')}</b> · ${horaMsg(m.criada_em)}</div>
    <div class="sem-trad" style="white-space:pre-wrap;margin:6px 0 10px;padding:8px;background:var(--fundo2,#f3f1ea);border-radius:8px">${esc(m.texto)}</div>
    <label><span>A sua resposta</span><textarea id="mr-txt" rows="4" maxlength="2000"></textarea></label>
    <p class="pequeno"><span>Sem rede, a resposta fica no telefone e vai quando houver rede.</span></p>
    <button class="btn" id="mr-env" disabled>Enviar a resposta</button>
    <button class="btn sec" onclick="fecharFolha()">Cancelar</button>`);
  $('#mr-txt').oninput = () => { $('#mr-env').disabled = $('#mr-txt').value.trim().length < 3; };
  $('#mr-env').onclick = () => {
    const f = LS.get('filaAlt', []);
    f.push({ id: crypto.randomUUID(), tipo: 'msg_resp', resp_id: crypto.randomUUID(), msg_id: id, texto: $('#mr-txt').value.trim(), em: new Date().toISOString() });
    LS.set('filaAlt', f); marcarMsgVista(id); fecharFolha(); redesenharMsg(); desenharRecebidas(); if ($('#gm-lista')) desenharEnviadas();
    aviso(navigator.onLine ? 'Resposta enviada.' : 'Resposta guardada no telefone. Vai quando houver rede.', 'ok');
    sincronizar(true);
  };
}
function avisoMensagens(tent = 0, soNovas = false) {
  let L = msgPorVer(); if (window.DEMO) return;
  S.msgAvisadas = S.msgAvisadas || new Set();
  if (soNovas) L = L.filter((m) => !S.msgAvisadas.has(m.id));
  if (!L.length) return;
  if ($('#folha')?.classList.contains('on')) { if (tent < 12) setTimeout(() => avisoMensagens(tent + 1, soNovas), 5000); return; }
  msgPorVer().forEach((m) => S.msgAvisadas.add(m.id)); L = msgPorVer();
  folha(`<h2>${tituloMsg(L.length)}</h2>
    <div id="msg-aviso">${L.map(itemMsg).join('')}</div>
    <button class="btn sec" onclick="fecharFolha()">Ver depois</button>`);
}
// ---------- som e avisos das mensagens (v275, 28/11/2026, Valdo: "sempre que alguem receber mensagem o telefone emitir um som?" → "As 2.") ----------
// A: com a app aberta, cada mensagem nova toca um som curto e o telefone vibra (uma vez por mensagem: rega.msgSom).
//    O navegador só deixa tocar depois de a pessoa ter tocado no ecrã uma vez (desbloquearSom).
// B: com a app fechada, a notificação vem pelo service worker (Web Push). A pessoa liga os avisos no Hoje ou em ⚙️ Definições;
//    o telefone guarda a subscrição no servidor (gravar_push) e o gatilho mensagens_push chama a função push-mensagem.
let _audio = null;
function audioCtx() { try { _audio = _audio || new (window.AudioContext || window.webkitAudioContext)(); } catch { _audio = null; } return _audio; }
function desbloquearSom() { const a = audioCtx(); if (a && a.state !== 'running') a.resume().catch(() => {}); }
function somMensagem() {
  try { navigator.vibrate?.([200, 100, 200]); } catch {}
  const a = audioCtx(); if (!a) return;
  const tocar = () => {
    const t = a.currentTime + 0.02;
    [[880, 0], [1320, 0.2]].forEach(([f, d]) => {
      const o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.5, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.28);
      o.connect(g); g.connect(a.destination); o.start(t + d); o.stop(t + d + 0.32);
    });
  };
  if (a.state === 'running') tocar(); else a.resume().then(() => { if (a.state === 'running') tocar(); }).catch(() => {});
}
function somNovasMensagens() {
  const ja = LS.get('msgSom', []) || [], novas = msgPorVer().filter((m) => !ja.includes(m.id)); if (!novas.length) return;
  LS.set('msgSom', ja.concat(novas.map((m) => m.id)).slice(-200));
  if (document.visibilityState === 'visible') somMensagem();
}
const PUSH_OK = () => !window.DEMO && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const chaveU8 = (b64) => { const p = '='.repeat((4 - b64.length % 4) % 4), r = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
async function subscreverPush() {
  const { data: chave, error } = await sb.rpc('push_chave_publica'); if (error || !chave) throw new Error(error?.message || 'Os avisos ainda não estão prontos no servidor.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveU8(chave) });
  const j = sub.toJSON();
  const r = await sb.rpc('gravar_push', { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_lingua: typeof LINGUA !== 'undefined' ? LINGUA : 'pt', p_agente: navigator.userAgent.slice(0, 300) });
  if (r.error) throw new Error(r.error.message);
  LS.set('pushEm', `${hojeISO()}|${S.perfil?.id}|${typeof LINGUA !== 'undefined' ? LINGUA : 'pt'}`);
}
// ao abrir a app: com os avisos já autorizados, renova a subscrição no servidor uma vez por dia (sem perguntar nada)
async function actualizarAvisosPush() {
  if (!PUSH_OK() || Notification.permission !== 'granted' || !navigator.onLine) return;
  if (LS.get('pushEm') === `${hojeISO()}|${S.perfil?.id}|${typeof LINGUA !== 'undefined' ? LINGUA : 'pt'}`) return;
  await subscreverPush();
}
async function ligarAvisosPush() {
  if (!PUSH_OK()) return aviso('Este telefone não deixa a app mostrar avisos.', 'erro');
  let p = Notification.permission;
  if (p === 'default') { try { p = await Notification.requestPermission(); } catch { p = Notification.permission; } }
  if (p !== 'granted') { if (p === 'denied') ajudaAvisosPush(); redesenharAvisosPush(); return; }
  if (!navigator.onLine) { aviso('Sem rede: os avisos ficam ligados quando houver rede.', 'info'); redesenharAvisosPush(); return; }
  try { await subscreverPush(); aviso('🔔 Avisos ligados: quando chegar uma mensagem, o telefone toca, mesmo com a app fechada.', 'ok'); somMensagem(); }
  catch (e) { aviso('Não foi possível ligar os avisos: ' + (e?.message || e), 'erro'); }
  redesenharAvisosPush();
}
async function desligarAvisosPush() {
  try {
    if (!PUSH_OK()) return;
    const reg = await navigator.serviceWorker.getRegistration(), sub = await reg?.pushManager.getSubscription();
    if (sub) { await Promise.race([sb.rpc('remover_push', { p_endpoint: sub.endpoint }), new Promise((ok) => setTimeout(ok, 3000))]); await sub.unsubscribe(); }
  } catch {}
  LS.del('pushEm');
}
function ajudaAvisosPush() {
  folha(`<h2>🔔 <span>Os avisos estão bloqueados</span></h2>
    <p>O Chrome não deixa a app mostrar avisos. Para os ligar:</p>${passosPermissao('Notificações')}
    <button class="btn" onclick="fecharFolha(); ligarAvisosPush()">Já autorizei</button><button class="btn sec" onclick="fecharFolha()">Fechar</button>`);
}
function cartaoAvisosPush() {
  if (!PUSH_OK() || Notification.permission !== 'default' || LS.get('pushNao') === S.perfil?.id) return '';
  return `<div class="cartao" id="hoje-push" style="border-left:4px solid var(--azul,#0b6e8a)"><h2>🔔 <span>Ligar os avisos das mensagens</span></h2>
    <p class="pequeno">Quando lhe mandarem uma mensagem na app, o telefone toca e mostra um aviso, mesmo com a app fechada.</p>
    <button class="btn" onclick="ligarAvisosPush()">🔔 Ligar os avisos</button> <button class="chip" onclick="naoAvisosPush()">Agora não</button></div>`;
}
function naoAvisosPush() { LS.set('pushNao', S.perfil?.id); redesenharAvisosPush(); aviso('Pode ligar os avisos mais tarde em ⚙️ Definições.', 'info'); }
function linhaAvisosPush() {
  if (!PUSH_OK()) return '';
  const p = Notification.permission;
  const estado = p === 'granted' ? '<p class="pequeno">🔔 <span>Avisos das mensagens: ligados</span> ✓</p>'
    : p === 'denied' ? `<p class="pequeno">🔕 <span>Avisos das mensagens: bloqueados no Chrome</span></p><button class="btn sec" onclick="ajudaAvisosPush()">🔔 <span>Como ligar os avisos</span></button>`
    : `<button class="btn sec" onclick="ligarAvisosPush()">🔔 <span>Ligar os avisos das mensagens</span></button>`;
  return `<div id="def-push">${estado}<button class="chip" onclick="somMensagem()">🔊 <span>Ouvir o som do aviso</span></button></div>`;
}
function redesenharAvisosPush() {
  const c = $('#hoje-push'); if (c) { const h = cartaoAvisosPush(); if (h) c.outerHTML = h; else c.remove(); }
  const d = $('#def-push'); if (d) d.outerHTML = linhaAvisosPush();
}
// Gestão › ✉️ Mensagens (só o gestor principal)
const enviaMensagens = () => S.perfil?.papel === 'gestor' && S.perfil?.gere_acessos === true && !S.perfil?.so_teste && !window.DEMO;
const PAPEL_MSG = { activista: 'Activista', tecnico: 'Técnico', supervisor: 'Supervisor', gestor: 'Gestor', director: 'Director', me: 'M&E', oficial_me: 'Oficial de M&E', cliente: 'Cliente', chefe_manutencao: 'Chefe de manutenção' };
async function cartaoMensagensGestao() {
  const el = $('#g-msg'); if (!el) return;
  const [d, e] = await Promise.all([sb.rpc('destinatarios_mensagem'), sb.rpc('mensagens_enviadas'), carregarMensagens()]);
  if (!$('#g-msg')) return;
  if (d.error || !Array.isArray(d.data)) { el.innerHTML = `<h2>✉️ <span>Mensagens</span></h2><div class="msg erro">${semRede(d.error) ? 'Sem ligação ao servidor. As mensagens precisam de rede.' : esc(d.error?.message || 'Sem acesso')}</div>`; return; }
  const grupos = {}; d.data.forEach((p) => (grupos[p.papel] = grupos[p.papel] || []).push(p));
  const env = Array.isArray(e.data) ? e.data : [];
  el.innerHTML = `<h2>✉️ <span>Mensagens</span></h2>
    <button class="btn" id="gm-abrir" onclick="abrirEditorMsg(true)">✏️ Escrever uma mensagem</button>
    <div id="gm-form" style="display:none">
    <p class="pequeno"><span>Escreva a uma pessoa. Ela vê a mensagem ao abrir a app e no Hoje, até tocar em «OK». Precisa de rede.</span></p>
    <label><span>Para</span><select id="gm-para"><option value="">— Escolha a pessoa —</option>${Object.keys(PAPEL_MSG).filter((k) => grupos[k]).map((k) => `<optgroup label="${esc(PAPEL_MSG[k])}">${grupos[k].map((p) => `<option value="${esc(p.id)}" class="sem-trad">${esc(p.nome)}</option>`).join('')}</optgroup>`).join('')}</select></label>
    <label><span>Mensagem</span><textarea id="gm-txt" rows="4" maxlength="2000"></textarea></label>
    <button class="btn" id="gm-env" disabled>Enviar</button>
    <button class="btn sec" id="gm-fechar" onclick="abrirEditorMsg(false)">Cancelar</button>
    <p class="pequeno"><span>As respostas aparecem por baixo de cada mensagem e também no seu Hoje.</span></p>
    </div>
    <h3 style="font-size:14px;margin:14px 0 4px">Recebidas (últimos 30 dias)</h3>
    <div id="gr-lista"></div>
    <h3 style="font-size:14px;margin:14px 0 4px">Enviadas (últimos 60 dias)</h3>
    <div id="gm-lista"></div>`;
  desenharRecebidas(); S.gmEnv = env; desenharEnviadas();
  const ok = () => { $('#gm-env').disabled = !($('#gm-para').value && $('#gm-txt').value.trim().length >= 3); };
  $('#gm-para').onchange = ok; $('#gm-txt').oninput = ok;
  $('#gm-env').onclick = async () => {
    const b = $('#gm-env'); b.disabled = true; b.textContent = 'A enviar…';
    const { error } = await sb.rpc('enviar_mensagem', { p_id: crypto.randomUUID(), p_para: $('#gm-para').value, p_texto: $('#gm-txt').value.trim() });
    if (error) { aviso(semRede(error) ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : error.message, 'erro'); b.textContent = 'Enviar'; ok(); return; }
    aviso('Mensagem enviada.', 'ok'); cartaoMensagensGestao();
  };
}
// v271 (28/11/2026, Valdo: "a lista vai ficar muito extensa"): a mesma mensagem enviada a várias pessoas fica num só cartão
// (quem viu, quem não viu, respostas), o texto encolhido abre ao tocar, as respostas por ver vêm primeiro e só se mostram
// os últimos 7 dias («Ver mais antigas» abre o resto). Só na app: os dados são os de mensagens_enviadas.
const GM_DIAS = 7;
const respPorVer = (r) => !r.vista_em && !(LS.get('msgVistas', []) || []).includes(r.id);
function gruposEnviadas(env) {
  const G = new Map();
  env.forEach((m) => {
    const k = (m.resposta_a_texto || '') + '\u0001' + m.texto;
    if (!G.has(k)) G.set(k, { k, texto: m.texto, resposta_a_texto: m.resposta_a_texto, msgs: [] });
    G.get(k).msgs.push(m);
  });
  return [...G.values()].map((g) => {
    g.ultima = g.msgs.reduce((a, m) => (m.criada_em > a ? m.criada_em : a), '');
    g.primeira = g.msgs.reduce((a, m) => (!a || m.criada_em < a ? m.criada_em : a), '');
    g.vistas = g.msgs.filter((m) => m.vista_em).length;
    g.resp = g.msgs.reduce((a, m) => a + (m.respostas || []).length, 0);
    g.porVer = g.msgs.reduce((a, m) => a + (m.respostas || []).filter(respPorVer).length, 0);
    return g;
  }).sort((a, b) => (b.porVer > 0) - (a.porVer > 0) || (b.ultima > a.ultima ? 1 : b.ultima < a.ultima ? -1 : 0));
}
function htmlGrupoEnv(g) {
  const n = g.msgs.length, um = n === 1 ? g.msgs[0] : null;
  const para = um ? `<b class="sem-trad">${esc(um.para)}</b> · <span>${esc(PAPEL_MSG[um.papel] || um.papel)}</span>` : `<b>${n} <span>pessoas</span></b>`;
  const datas = fmtData(String(g.primeira).slice(0, 10)) + (String(g.primeira).slice(0, 10) !== String(g.ultima).slice(0, 10) ? ' – ' + fmtData(String(g.ultima).slice(0, 10)) : '');
  const estado = `<span>Vistas:</span> ${g.vistas}/${n}` + (g.resp ? ` · ${g.resp} <span>${g.resp === 1 ? 'resposta' : 'respostas'}</span>` : '');
  const pessoa = (m) => `<div class="gm-p"><div><b class="sem-trad">${esc(m.para)}</b> · <span>${esc(PAPEL_MSG[m.papel] || m.papel)}</span></div>
      <div class="pequeno">${m.vista_em ? `<b style="color:var(--ok,#2e7d32)">✓ <span>Vista</span></b> ${horaMsg(m.vista_em)}` : `<b style="color:var(--warn,#b26b00)">Por ver</b> <button class="chip" onclick="removerMensagem('${esc(m.id)}')">Apagar (engano)</button>`}</div>
      ${(m.respostas || []).map((r) => `<div class="gm-r${respPorVer(r) ? ' nova' : ''}"><div class="pequeno">↩️ <span>Resposta</span> · ${horaMsg(r.criada_em)}${respPorVer(r) ? ' · <b style="color:var(--warn,#b26b00)">por ver</b>' : ''}</div><div class="sem-trad" style="white-space:pre-wrap">${esc(r.texto)}</div>
        ${respPorVer(r) ? `<button class="chip" onclick="vistaRespGestao('${esc(r.id)}')">OK</button> <button class="chip" onclick="ecraResponder('${esc(r.id)}')">↩️ Responder</button>` : ''}</div>`).join('')}</div>`;
  return `<details class="gm-g${g.porVer ? ' nova' : ''}" data-k="${esc(g.k)}"${S.gmAbertos?.has(g.k) || (g.porVer && !S.gmFech?.has(g.k)) ? ' open' : ''}>
    <summary><div class="gm-cab"><span>Para:</span> ${para} · ${datas}</div>
      ${g.resposta_a_texto ? `<div class="pequeno"><span>Resposta a:</span> <span class="sem-trad">«${esc(g.resposta_a_texto)}»</span></div>` : ''}
      <div class="gm-txt sem-trad">${esc(g.texto)}</div>
      <div class="pequeno">${estado}${g.porVer ? ` · <b class="gm-nb">${g.porVer} <span>${g.porVer === 1 ? 'resposta por ver' : 'respostas por ver'}</span></b>` : ''}</div></summary>
    <div class="gm-corpo">${n > 1 ? g.msgs.slice().sort((a, b) => (!!a.vista_em - !!b.vista_em) || String(a.para).localeCompare(String(b.para))).map(pessoa).join('') : pessoa(um)}</div></details>`;
}
function desenharEnviadas() {
  const el = $('#gm-lista'); if (!el) return;
  const env = S.gmEnv || [];
  if (!env.length) { el.innerHTML = '<p class="pequeno">Ainda nenhuma.</p>'; return; }
  const nao = env.filter((m) => !m.vista_em), sim = env.filter((m) => m.vista_em);
  const rpv = gruposEnviadas(sim).reduce((a, g) => a + g.porVer, 0);
  const bot = (v, txt, n, extra) => `<button class="chip gm-b${S.gmVer === v ? ' on' : ''}" id="gm-b-${v}" onclick="verEnviadas('${v}')">${txt} (${n})</button>${extra || ''}`;
  const topo = `<div class="gm-bts">${bot('nao', '📭 Não lidas', nao.length)}${bot('sim', '✅ Lidas', sim.length, rpv ? ` <b class="gm-nb">${rpv} <span>${rpv === 1 ? 'resposta por ver' : 'respostas por ver'}</span></b>` : '')}</div>`;
  if (!S.gmVer) { el.innerHTML = topo + '<p class="pequeno">Toque num botão para ver as mensagens.</p>'; return; }
  const G = gruposEnviadas(S.gmVer === 'nao' ? nao : sim);
  if (!G.length) { el.innerHTML = topo + `<p class="pequeno">${S.gmVer === 'nao' ? 'Nenhuma mensagem por ler.' : 'Nenhuma mensagem lida.'}</p>`; return; }
  const lim = new Date(Date.now() - GM_DIAS * 864e5).toISOString();
  const rec = G.filter((g) => g.porVer || g.ultima >= lim), ant = G.filter((g) => !(g.porVer || g.ultima >= lim));
  el.innerHTML = topo + (rec.length ? rec.map(htmlGrupoEnv).join('') : `<p class="pequeno"><span>Nenhuma nos últimos 7 dias.</span></p>`) +
    (ant.length ? (S.gmAntigas ? ant.map(htmlGrupoEnv).join('') + `<button class="chip" onclick="S.gmAntigas=false;desenharEnviadas()">Esconder as mais antigas</button>`
      : `<button class="chip" id="gm-mais" onclick="S.gmAntigas=true;desenharEnviadas()">Ver mais antigas (${ant.length})</button>`) : '');
  el.querySelectorAll('details.gm-g').forEach((d) => d.addEventListener('toggle', () => {
    S.gmAbertos = S.gmAbertos || new Set(); S.gmFech = S.gmFech || new Set();
    if (d.open) { S.gmAbertos.add(d.dataset.k); S.gmFech.delete(d.dataset.k); } else { S.gmAbertos.delete(d.dataset.k); S.gmFech.add(d.dataset.k); }
  }));
}
// v273 (28/11/2026, Valdo: "faltam as recebidas (não lidas e lidas)"): Gestão › Mensagens › Recebidas, com os mesmos dois botões.
// Dados de minhas_mensagens (por ler + lidas nos últimos 30 dias), guardados no telefone: também sem rede.
const itemMsgLida = (m) => `<div class="lin" style="display:block">
  <div class="pequeno"><span>De:</span> <b class="sem-trad">${esc(m.de || '')}</b> · ${horaMsg(m.criada_em)} · <span>✓ Lida</span></div>
  ${m.resposta_a_texto ? `<div class="pequeno"><span>Resposta a:</span> <span class="sem-trad">«${esc(m.resposta_a_texto)}»</span></div>` : ''}
  <div class="sem-trad" style="white-space:pre-wrap;margin:4px 0">${esc(m.texto)}</div>
  <button class="chip" onclick="ecraResponder('${esc(m.id)}')">↩️ Responder</button></div>`;
// v274 (28/11/2026, Valdo: "1 botão para abrir este editor, em vez de ele estar sempre aberto")
function abrirEditorMsg(abrir) {
  const f = $('#gm-form'), b = $('#gm-abrir'); if (!f || !b) return;
  f.style.display = abrir ? '' : 'none'; b.style.display = abrir ? 'none' : '';
  if (abrir) $('#gm-para')?.focus(); else { $('#gm-para').value = ''; $('#gm-txt').value = ''; $('#gm-env').disabled = true; }
}
function desenharRecebidas() {
  const el = $('#gr-lista'); if (!el) return;
  const todas = (LS.get('mensagens', []) || []).slice().sort((a, b) => (b.criada_em > a.criada_em ? 1 : -1));
  if (!todas.length) { el.innerHTML = '<p class="pequeno">Ainda nenhuma.</p>'; return; }
  const porVer = new Set(msgPorVer().map((m) => m.id));
  const nao = todas.filter((m) => porVer.has(m.id)), sim = todas.filter((m) => !porVer.has(m.id));
  const bot = (v, txt, n) => `<button class="chip gm-b${S.grVer === v ? ' on' : ''}" id="gr-b-${v}" onclick="verRecebidas('${v}')">${txt} (${n})</button>`;
  const topo = `<div class="gm-bts">${bot('nao', '📭 Não lidas', nao.length)}${bot('sim', '✅ Lidas', sim.length)}</div>`;
  if (!S.grVer) { el.innerHTML = topo + '<p class="pequeno">Toque num botão para ver as mensagens.</p>'; return; }
  const L = S.grVer === 'nao' ? nao : sim;
  el.innerHTML = topo + (L.length ? L.map(S.grVer === 'nao' ? itemMsg : itemMsgLida).join('')
    : `<p class="pequeno">${S.grVer === 'nao' ? 'Nenhuma mensagem por ler.' : 'Nenhuma mensagem lida.'}</p>`);
}
function verRecebidas(v) { S.grVer = S.grVer === v ? null : v; desenharRecebidas(); }
function verEnviadas(v) { S.gmVer = S.gmVer === v ? null : v; S.gmAntigas = false; desenharEnviadas(); }
function vistaRespGestao(id) { mensagemVista(id); desenharEnviadas(); numGac('msg', msgPorVer().filter((m) => m.resposta_a).length); }
async function removerMensagem(id) {
  if (!confirm('Apagar esta mensagem? A pessoa deixa de a ver.')) return;
  const { error } = await sb.rpc('remover_mensagem', { p_id: id });
  if (error) { aviso(semRede(error) ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : error.message, 'erro'); return; }
  aviso('Mensagem apagada.', 'ok'); cartaoMensagensGestao();
}
function cartaoAvisos() {
  const L = avisos(); if (!L.length) return '';
  const varias = S.perfil.papel !== 'activista';
  return `<div class="cartao"><h2>Avisos da monitoria</h2><p class="pequeno"><span>Plantas sem água na verificação feita depois da rega. Na próxima rega, dê atenção a estas plantas.</span> <span>As plantas mortas não contam neste aviso.</span></p>` +
    L.map((v) => { const a = S.areas.find((x) => x.id === v.area_id) || { produtor: v.area_id };
      return `<div class="item" onclick="abrirFicha('${esc(v.area_id)}')"><div><div class="nome">${esc(a.produtor)}</div>
        <div class="sub">${esc(a.pr || '')}${varias ? ' · ' + esc(nomeAct(v.activista_id)) : ''} · rega de ${fmtData(v.data_rega)} · ${textoAviso(v)}</div></div>
        <span class="tag ${v.solo_regado ? 't-feita' : 't-alerta'}">${v.solo_regado ? `Regado · ${v.sem_rega} ${v.sem_rega == 1 ? 'planta' : 'plantas'} sem água` : 'Campo não regado'}</span></div>`; }).join('') + '</div>';
}
function avisoCampo(id) {
  const v = avisos().find((x) => x.area_id === id); if (!v) return '';
  return `<div class="msg ${v.solo_regado ? 'info' : 'erro'}"><b>Monitoria (rega de ${fmtData(v.data_rega)}):</b> <span>${v.sem_rega} de ${v.plantas_obs} plantas da amostra sem solo húmido</span>${Number(v.mortas_sem) > 0 ? ` · <span>mortas não contam: ${v.mortas_sem}</span>` : ''} · <span>nota ${Number(v.nota).toLocaleString(LOC)}</span>.<span>${v.solo_regado ? ' Campo regado. Na próxima rega, dê atenção às plantas sem água.' : ' Campo considerado não regado (menos de 80% das plantas com solo húmido).'}</span>${v.observacao ? `<br><span>Observação: ${esc(v.observacao)}</span>` : ''}</div>`;
}

// ---------- monitoria por amostragem (técnico e supervisor) ----------
// A partir das 18:00 o servidor sorteia campos regados nesse dia; cada pessoa recebe a sua lista (sem campos repetidos entre pessoas).
// A verificação faz-se no campo (GPS), com nota de 0 a 10 e uma fotografia reduzida no telefone (~150 KB). Funciona sem rede.
async function carregarMonitoria() {
  const [r, e] = await Promise.all([sb.rpc('monitoria_lista'), sb.rpc('monitoria_escala_ver')]);
  if (!r.error && Array.isArray(r.data)) { S.mon = r.data; LS.set('mon', S.mon); }
  if (!e.error && e.data) { LS.set('escalaMon', e.data); escalaObrigatoria(); }
}
// v147 (30/10/2026, Valdo: "A escolha deve ser obrigatoria"): o técnico/supervisor que faz monitoria e ainda não escolheu o dia
// vê o ecrã da escolha ao abrir a app e no Hoje, sem ✕ nem Cancelar, até gravar (precisa de rede).
function escalaObrigatoria() {
  const e = LS.get('escalaMon', null);
  if (!e || !e.eu_monitor || e.meus || !navigator.onLine || S.trocaObrig || $('#folha').classList.contains('on') || !regaOn()) return;   // v285: a monitoria verifica regas
  ecraEscalaMon(true);
}
// v142 (29/10/2026, Valdo, a partir da sugestão do Gelson: "monitoria… organizada por escala… para nos restantes dias… recolha de dados das
// armadilhas"): cada técnico/supervisor escolhe os seus dias de monitoria (3 × 3 campos); cada dia de segunda a sábado tem de ficar com
// pelo menos uma pessoa (o servidor recusa a escolha que deixe um dia sem ninguém). Sem escolha, continua como antes (todos os dias).
const DIAS_SEM = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const nomesDias = (l) => (l || []).map((d) => `<span>${DIAS_SEM[d - 1]}</span>`).join(', ');
const msgEscala = (m) => { const x = /^Sem verificação: (.+?)\. (.*)$/.exec(m || ''); return x ? `<span>Sem verificação:</span> ${x[1].split(', ').map((d) => `<span>${esc(d)}</span>`).join(', ')}. <span>${esc(x[2])}</span>` : esc(m); };
function linhaEscala() {
  const e = LS.get('escalaMon', null); if (!e || !e.eu_monitor) return '';
  const um = e.n_dias === 1;
  const pausa = e.pausa ? '<div class="msg info">⏸ <b>O sorteio da monitoria está parado.</b> <span>Não recebe campos para verificar até a gestão avisar.</span></div>'
    : e.retoma ? `<div class="msg info">📅 <b><span>A monitoria recomeça a</span> ${fmtData(e.retoma)}.</b> <span>Escolha já o seu dia.</span></div>` : '';
  if (!e.meus) return pausa + (um
    ? `<div class="msg info"><b>📅 Escolha o seu dia de monitoria.</b> <span>Nesse dia verifica ${e.campos} campos regados na véspera. Escolha um dia em que já vai ao campo.</span><br><button class="btn" onclick="ecraEscalaMon()">Escolher o dia</button></div>`
    : `<div class="msg info"><b>📅 Escolha os seus ${e.n_dias} dias de monitoria.</b> <span>Nesses dias verifica ${e.campos} campos regados na véspera. Nos outros dias fica livre para outras actividades (por exemplo, as armadilhas).</span><br><button class="btn" onclick="ecraEscalaMon()">Escolher os dias</button></div>`);
  return pausa + `<p class="pequeno">📅 <b>${um ? 'O seu dia de monitoria:' : 'Os seus dias de monitoria:'}</b> ${nomesDias(e.meus)} · <span>${e.campos} campos</span> <button class="chip" onclick="ecraEscalaMon()">Mudar</button></p>`;
}
function ecraEscalaMon(obrig) {
  const e = LS.get('escalaMon', null); if (!e) return aviso('Precisa de rede para ver a escala.', 'erro');
  const outros = (e.pessoas || []).filter((p) => !p.eu), quem = (d) => outros.filter((p) => (p.dias || []).includes(d)).map((p) => p.nome.split(' ')[0]);
  const semEscolha = outros.filter((p) => !p.dias).map((p) => p.nome.split(' ')[0]);
  const um = e.n_dias === 1;
  folha(`<h2>${um ? '📅 O meu dia de monitoria' : '📅 Os meus dias de monitoria'}</h2>
    <p class="pequeno">${um ? `Escolha 1 dia. Nesse dia verifica ${e.campos} campos regados na véspera (na segunda, os de sábado).` : `Escolha ${e.n_dias} dias. Em cada um verifica ${e.campos} campos regados na véspera (na segunda, os de sábado).`} Cada dia, de segunda a sábado, tem de ficar com pelo menos uma pessoa: a app não grava uma escolha que deixe um dia sem ninguém.</p>
    <div id="esc-dias">${DIAS_SEM.map((n, i) => { const q = quem(i + 1);
      return `<div class="item"><div><div class="nome">${n}</div><div class="sub ${q.length ? '' : 'erro-txt'}">${q.length ? '<span>Já escolheram:</span> <span class="sem-trad">' + esc(q.join(', ')) + '</span>' : 'Ninguém ainda'}</div></div><button class="chip ${(e.meus || []).includes(i + 1) ? 'on' : ''}" data-v="${i + 1}">Escolher</button></div>`; }).join('')}</div>
    ${semEscolha.length ? `<p class="pequeno"><span>Ainda não escolheram:</span> <span class="sem-trad">${esc(semEscolha.join(', '))}</span></p>` : ''}
    ${obrig ? '<div class="msg info"><b>Escolha obrigatória.</b> <span>Para continuar a usar a app, escolha e grave.</span></div>' : ''}
    <div id="esc-msg"></div><button class="btn" id="esc-ok">Gravar</button>${obrig ? '' : '<button class="btn sec" onclick="fecharFolha()">Cancelar</button>'}`);
  if (obrig) $('#folha-x').style.display = 'none';                      // obrigatório: sem ✕
  const marcados = () => [...document.querySelectorAll('#esc-dias .chip.on')].map((b) => +b.dataset.v);
  document.querySelectorAll('#esc-dias .chip').forEach((b) => b.onclick = () => {
    if (um) document.querySelectorAll('#esc-dias .chip').forEach((x) => { if (x !== b) x.classList.remove('on'); });
    b.classList.toggle('on'); $('#esc-msg').innerHTML = ''; });
  $('#esc-ok').onclick = async () => {
    const d = marcados(); if (d.length !== e.n_dias) { $('#esc-msg').innerHTML = `<div class="msg erro">${um ? 'Escolha 1 dia.' : `Escolha ${e.n_dias} dias.`}</div>`; return; }
    if (!navigator.onLine) { $('#esc-msg').innerHTML = '<div class="msg erro">Precisa de rede.</div>'; return; }
    const r = await sb.rpc('gravar_monitoria_escala', { p_dias: d });
    if (r.error) { $('#esc-msg').innerHTML = `<div class="msg erro">${msgEscala(r.error.message)}</div>`; return; }
    $('#folha-x').style.display = ''; fecharFolha(); aviso(um ? 'Dia de monitoria gravado.' : 'Dias de monitoria gravados.', 'ok'); await carregarMonitoria(); actHoje();
  };
}
const monFeita = (m) => m.feita || LS.get('filaMon', []).some((x) => x.amostra_id === m.amostra_id) || (LS.get('monFeitas', [])).includes(m.amostra_id);
// v133 (28/10/2026, Valdo: "só fazem sentido no dia seguinte após a rega… o número de dias de atraso não pode acumular"):
// cada campo sorteado verifica-se no dia seguinte à rega; o que não for feito nesse dia conta como falha e sai da lista.
function cartaoMonitoria() {
  if (!regaOn()) return '';   // v279: a monitoria verifica regas
  const lista = Array.isArray(S.mon) ? S.mon : [], hoje = hojeISO();
  const regra = '<p class="pequeno">Verifique cada campo no dia seguinte à rega (as regas de sábado, na segunda). O que ficar por verificar nesse dia conta como falha na sua avaliação.</p>';
  if (!lista.length) return `<div class="cartao"><h2>Monitoria</h2>${linhaEscala()}${LS.get('escalaMon', null)?.pausa ? '' : `<p class="pequeno">Sem campos para verificar. A lista sai a partir das 18:00 do dia da rega (para segunda, no sábado).</p>${regra}`}</div>`;
  const grupos = [...new Set(lista.map((m) => m.data_rega))].sort();
  return `<div class="cartao"><h2>Monitoria</h2>${linhaEscala()}${regra}` + grupos.map((d) => {
    const l = lista.filter((m) => m.data_rega === d), feitas = l.filter(monFeita).length, hojeVerif = diaVerif(d) === hoje, amanhaVerif = diaVerif(d) === somaDias(hoje, 1);
    return `<h3 style="font-size:14px;margin:10px 0 4px"><span>${hojeVerif ? 'Verificar hoje' : amanhaVerif ? 'Verificar amanhã' : 'Verificar na segunda'}</span> · <span>regas de</span> ${fmtData(d)} (${feitas}/${l.length})</h3>` +
      l.map((m) => { const a = S.areas.find((x) => x.id === m.area_id) || { produtor: m.area_id };
        const dd = S.pos ? distCampo(a, S.pos) : null;
        return `<div class="item" onclick="abrirFicha('${esc(m.area_id)}')"><div><div class="nome">${esc(a.produtor)}</div><div class="sub">${esc(a.pr || '')} · ${esc(a.comunidade || '')} · ${esc(nomeAct(m.activista_id))}${dd != null ? ' · ' + (dd < 1000 ? Math.round(dd) + ' m' : (dd / 1000).toFixed(1) + ' km') : ''}</div></div>
          ${monFeita(m) ? '<span class="tag t-feita">Verificado</span>' : '<span class="tag t-por">Por verificar</span>'}</div>`; }).join('');
  }).join('') + '</div>';
}
// v148 (30/10/2026): não há rega ao domingo; as regas de sábado verificam-se na segunda (como privado.dia_verif no servidor)
const diaVerif = (d) => somaDias(d, new Date(d + 'T12:00:00Z').getUTCDay() === 6 ? 2 : 1);
const somaDias = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// ---------- "O meu dia" e "Fechar o dia" (v134, 28/10/2026, Valdo: "temos de pensar em como delegar trabalho para os supervisores e técnicos") ----------
// Cada técnico e supervisor vê o que falta nas suas equipas; fecha o dia quando todas têm rega ou motivo. Conta no cumprimento (painel).
const MEU_DIA = () => ['tecnico', 'supervisor'].includes(S.perfil?.papel) && !S.perfil?.ve_tudo;
async function carregarMeuDia() {
  if (!MEU_DIA() || !navigator.onLine) return;
  const [r, cn, ma, mx, fe, te] = await Promise.all([sb.rpc('meu_dia'), sb.rpc('correccoes_nome_lista'), sb.rpc('motivos_anteriores'), sb.rpc('meta_por_explicar'), sb.rpc('meu_dia_feito'), sb.rpc('telefones_equipas')]);
  if (!r.error) LS.set('meuDia', { em: new Date().toISOString(), d: r.data || null, dia: hojeISO() });
  if (!te.error && Array.isArray(te.data)) LS.set('telEq', { em: new Date().toISOString(), d: te.data });   // v315
  if (!fe.error && fe.data) LS.set('mdFeito', fe.data);   // v299
  try { const al = !r.error && alertaHoras(r.data), k = al && `${hojeISO()}|${al.k}`;      // v247: aviso uma vez por limiar e dia
    if (al && LS.get('alarmeMD') !== k) { LS.set('alarmeMD', k); navigator.vibrate?.(300);
      aviso(al.titulo, 'erro'); } } catch {}
  if (!cn.error) LS.set('corrNome', Array.isArray(cn.data) ? cn.data : []);
  if (!ma.error) LS.set('motivosAnt', Array.isArray(ma.data) ? ma.data : []);   // v224
  if (!mx.error) LS.set('metaExpl', Array.isArray(mx.data) ? mx.data : []);   // v226
  guardarDiasAnteriores();   // v249: sem esperar
}
// v197 (02/11/2026, Valdo: "Muda, mas o técnico e supervisor devem confirmar. Cria esta confirmação obrigatória"): correcção do nome
// do produtor pedida ao gestor (ex.: pelo 💡); o nome só muda quando o técnico E o supervisor da equipa confirmam (servidor).
function ecraCorrNome(id) {
  const x = (LS.get('corrNome', []) || []).find((y) => y.id === id); if (!x) return;
  folha(`<h2>✏️ <span>Nome do produtor</span></h2>
    <p><b class="sem-trad">${esc(x.area_id)}</b>${x.equipa ? ` · <span class="sem-trad">${esc(x.equipa)}</span>` : ''}${x.comunidade ? ` · <span class="sem-trad">${esc(x.comunidade)}</span>` : ''}</p>
    <div class="msg info"><span>Na base</span>: <b class="sem-trad">${esc(x.nome_antigo)}</b><br><span>Nome novo</span>: <b class="sem-trad">${esc(x.nome_novo)}</b>${x.motivo ? `<div class="pequeno sem-trad">${esc(x.motivo)}</div>` : ''}</div>
    <p class="pequeno">Confirme com o produtor ou com o documento dele. O nome só muda quando o técnico e o supervisor da equipa confirmarem.</p>
    <label><span>Se não está certo, escreva porquê</span><textarea id="cn-mot" rows="2"></textarea></label><div id="cn-msg"></div>
    <button class="btn" id="cn-ok">✓ O nome novo está certo</button>
    <button class="btn sec" id="cn-nao">✗ Não está certo</button>
    <button class="btn sec" onclick="fecharFolha()">Cancelar</button>`);
  const enviar = async (sim) => {
    const mot = $('#cn-mot').value.trim();
    if (!sim && mot.length < 3) { $('#cn-msg').innerHTML = '<div class="msg erro">Escreva porque o nome não está certo.</div>'; $('#cn-mot').focus(); return; }
    if (!navigator.onLine) { $('#cn-msg').innerHTML = '<div class="msg erro">Precisa de rede.</div>'; return; }
    $('#cn-ok').disabled = $('#cn-nao').disabled = true;
    let r; try { r = await sb.rpc('confirmar_correccao_nome', { p_id: id, p_confirmar: sim, p_motivo: mot || null }); } catch (e) { r = { error: { message: String(e?.message || e) } }; }
    if (r.error) { $('#cn-msg').innerHTML = `<div class="msg erro">${esc(!r.error.message || /fetch|network|Load failed|abort|timeout/i.test(r.error.message) ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : r.error.message)}</div>`; $('#cn-ok').disabled = $('#cn-nao').disabled = false; return; }
    const est = r.data && r.data.estado;
    if (est === 'aplicada') {
      S.areas.forEach((a) => { if (a.id === x.area_id || (x.pr && a.pr === x.pr)) a.produtor = x.nome_novo; }); LS.set('areas', S.areas);
    }
    fecharFolha();
    aviso(est === 'aplicada' ? 'Confirmado. O nome do produtor mudou.' : est === 'falta_supervisor' ? 'Confirmado. Falta o supervisor confirmar.'
      : est === 'falta_tecnico' ? 'Confirmado. Falta o técnico confirmar.' : est === 'recusada' ? 'Recusado. O nome fica como estava.' : 'Este pedido já foi tratado.', 'ok');
    await carregarMeuDia(); actHoje();
  };
  $('#cn-ok').onclick = () => enviar(true); $('#cn-nao').onclick = () => enviar(false);
}
// v165 (31/10/2026, Valdo: "Pode avançar"): o motivo registado pelo activista é confirmado pelo técnico ou pelo supervisor; quem responde
// primeiro fecha; se os dois responderem sem rede, fica o do supervisor (servidor). Funciona sem rede (fila 'conf_dsr').
function confPendentes() { return new Map(LS.get('filaAlt', []).filter((x) => x.tipo === 'conf_dsr').map((x) => [x.dsr_id, x])); }
function ecraConfirmarDsr(eqId, dsrId) {
  const c = LS.get('meuDia'); let e = (c?.d?.equipas || []).find((x) => x.id === eqId), m = (e?.motivos || []).find((x) => x.id === dsrId);
  if (!m) { m = (LS.get('motivosAnt', []) || []).find((x) => x.id === dsrId); if (m) e = { id: m.activista_id, nome: m.activista }; }   // v224: dias anteriores
  if (!m) return;
  const pedeNota = m.motivo === 'equipa' && !(m.descricao && m.descricao.trim().length >= 3);
  folha(`<h2>✓ <span>Confirmar o motivo</span></h2>
    <p><b class="sem-trad">${esc(e.nome)}</b> · ${fmtData(m.data)}${m.ate ? ` <span>até</span> ${fmtData(m.ate)}` : ''}</p>
    <div class="msg info"><b>${esc(nomeMotivoDsr(m.motivo))}</b>${m.produtor ? ` · <span class="sem-trad">${esc(m.produtor)}</span>` : ''}${m.descricao ? `<div class="sem-trad">${esc(m.descricao)}</div>` : ''}
      <div class="pequeno"><span>Registado por</span> <span class="sem-trad">${esc(m.quem || '?')}</span>${m.criado_em ? ' · ' + fmtHora(m.criado_em) : ''}</div></div>
    <label><span>${pedeNota ? 'Porque é que a equipa não compareceu? (obrigatório)' : 'Nota (opcional)'}</span><textarea id="cd-nota" rows="2"></textarea></label>
    <button class="btn" id="cd-ok">✓ Está certo: confirmar</button>
    <button class="btn sec" onclick="fecharFolha();ecraDiaSemRega('${esc(eqId)}')">✗ Não está certo: registar o motivo certo</button>
    <button class="btn sec" onclick="fecharFolha()">Cancelar</button>
    <p class="pequeno">Basta um de vós (técnico ou supervisor) confirmar. Se registar outro motivo, esse fica no lugar do do activista.</p>`);
  $('#cd-ok').onclick = () => {
    const nota = $('#cd-nota').value.trim();
    if (pedeNota && nota.length < 3) { $('#cd-nota').focus(); return alert('Escreva porque a equipa não compareceu.'); }
    const f = LS.get('filaAlt', []).filter((x) => !(x.tipo === 'conf_dsr' && x.dsr_id === dsrId));
    f.push({ id: crypto.randomUUID(), tipo: 'conf_dsr', dsr_id: dsrId, nota: nota || null }); LS.set('filaAlt', f);
    fecharFolha(); actSync(); sincronizar(true); aviso(navigator.onLine ? 'Confirmado.' : 'Confirmado. É enviado quando houver rede.', 'ok');
    if ($('#e-hoje')?.classList.contains('on')) desenharHoje();
    setTimeout(async () => { if (navigator.onLine) { await carregarMeuDia(); if ($('#e-hoje')?.classList.contains('on')) desenharHoje(); } }, 2500);
  };
}
// v226: motivo de um dia de equipa muito abaixo da meta sem explicação (funciona sem rede: fila 'meta_mot')
function ecraMotivoMeta(act, data) {
  const x = (LS.get('metaExpl', []) || []).find((y) => y.activista_id === act && y.data === data); if (!x) return;
  folha(`<h2>✍️ <span>Porque não se atingiu a meta</span></h2>
    <p><b class="sem-trad">${esc(x.equipa || '')}</b> · ${fmtData(x.data)}</p>
    <div class="msg info">${num(x.plantas)} <span>de</span> ${num(x.meta)} <span>plantas da meta</span> (${num(Math.round(x.pct))} %) · ${num(x.pessoas)} <span>pessoas</span><br>
      <span>1.ª entrada</span> ${esc(x.ini || '—')} · <span>última saída</span> ${esc(x.fim || '—')} · <span>espera pela água</span> ${num(x.espera_min)} min</div>
    <label><span>Motivo (obrigatório)</span><textarea id="mm-mot" rows="3"></textarea></label><div id="mm-msg"></div>
    <button class="btn" id="mm-ok">Guardar o motivo</button>
    <button class="btn sec" onclick="fecharFolha()">Cancelar</button>`);
  $('#mm-ok').onclick = () => {
    const mot = $('#mm-mot').value.trim();
    if (mot.length < 5) { $('#mm-msg').innerHTML = '<div class="msg erro">Escreva o motivo.</div>'; $('#mm-mot').focus(); return; }
    const f = LS.get('filaAlt', []).filter((y) => !(y.tipo === 'meta_mot' && y.activista_id === act && y.data === data));
    f.push({ id: crypto.randomUUID(), tipo: 'meta_mot', mm_id: crypto.randomUUID(), activista_id: act, data, motivo: mot }); LS.set('filaAlt', f);
    fecharFolha(); actSync(); sincronizar(true); aviso(navigator.onLine ? 'Motivo guardado.' : 'Motivo guardado. É enviado quando houver rede.', 'ok');
    if ($('#e-hoje')?.classList.contains('on')) desenharHoje();
    setTimeout(async () => { if (navigator.onLine) { await carregarMeuDia(); if ($('#e-hoje')?.classList.contains('on')) desenharHoje(); } }, 2500);
  };
}
// v212 (07/11/2026, Valdo, H1–H4): o Hoje do técnico e do supervisor passa a ser uma lista de tarefas. Cada linha tem o número
// e abre ao tocar (o detalhe é o que antes estava sempre aberto); as que têm alguma coisa por tratar vêm primeiro; «Fechar o dia»
// fica logo a seguir. As linhas abertas continuam abertas quando o Hoje se actualiza (S.tarAbertas).
const CHEV = '<svg class="ch" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
function marcaTar(el) { S.tarAbertas ||= new Set(); if (el.open) S.tarAbertas.add(el.dataset.k); else S.tarAbertas.delete(el.dataset.k); }
function linhaTar(k, titulo, n, cor, conteudo, sub = '') {
  const ab = S.tarAbertas?.has(k) || window.__TAR_ABERTAS ? ' open' : '';   // __TAR_ABERTAS: só nos testes (abre todas as linhas)
  return `<details class="tar" data-k="${k}"${ab} ontoggle="marcaTar(this)"><summary><span class="tt">${/</.test(titulo) ? titulo : `<span>${titulo}</span>`}${sub ? `<small>${sub}</small>` : ''}</span>${n == null ? '' : `<span class="nb ${n ? cor : 'z'}">${num(n)}</span>`}${CHEV}</summary><div class="tc">${conteudo}</div></details>`;
}
// G3: explicações longas num «ⓘ» que abre ao tocar
const info = (txt) => `<details class="ajuda"><summary aria-label="Mais informação">i</summary><div class="pequeno" style="margin-top:6px">${txt}</div></details>`;
// o conteúdo de um cartão sem a moldura nem o título (vai para dentro de uma linha)
const dentroCartao = (h) => String(h || '').replace(/^\s*<div class="cartao"/, '<div class="cartao-in"');
function contaNunca() {
  if (!regaOn()) return 0;   // v277: rega desligada
  if (!['tecnico', 'supervisor', 'gestor'].includes(S.perfil?.papel)) return 0;
  return (listaPropria() ? meusCampos() : S.areas).filter((a) => a.activista_id && nuncaAgua(a)).length;
}
// v247: equipas paradas às 08:00 (ainda não começaram) e às 10:00 (sem rega nem cava-roda); só no próprio dia, antes de fechar
function alertaHoras(d) {
  if (!d || d.data !== hojeISO() || d.fechado_em) return null;
  const hm = horaTrabalho(); if (hm < '08:00' || hm > HORA_LIMITE_INICIO) return null;
  const a10 = hm >= '10:00';
  const L = (d.equipas || []).filter((e) => !e.regas && !temAct(e) && !(e.motivos || []).length && !e.sem_rega && (a10 || !e.comecou));
  return L.length ? { k: a10 ? 'h10' : 'h8', titulo: a10 ? 'Às 10:00 sem actividade registada' : 'Às 08:00 ainda não começaram', L } : null;
}
// v249 (20/11/2026, Valdo: "o hoje não fique muito populado por informação que não é do dia, mas que também não se perca o histórico"):
// «‹ Dia anterior» e a data no topo do «O meu dia» abrem um dia passado tal como ficou (só para ver; precisa de rede, guarda os últimos 10)
function navMeuDia(dia) {
  const h = hojeISO();
  return `<div class="md-nav" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:0 0 6px">
    <button class="chip" id="md-ant" onclick="mudarDiaMD(-1)" title="Dia anterior" aria-label="Dia anterior" style="margin:0">‹</button>
    <input type="date" id="md-data" max="${h}" value="${esc(dia)}" onchange="verDiaMD(this.value)" style="width:auto;margin:0;padding:4px 6px">
    ${dia < h ? `<button class="chip" onclick="mudarDiaMD(1)" title="Dia seguinte" aria-label="Dia seguinte" style="margin:0">›</button><button class="chip" id="md-hoje" onclick="verDiaMD('')" style="margin:0"><span>Voltar a hoje</span></button>` : ''}</div>`;
}
function mudarDiaMD(n) {
  const d = new Date((S.mdDia || hojeISO()) + 'T12:00:00'); d.setDate(d.getDate() + n);
  verDiaMD(d.toLocaleDateString('sv-SE'));
}
async function verDiaMD(dia) {
  const h = hojeISO();
  if (!dia || dia >= h) { S.mdDia = null; return desenharHoje(); }
  S.mdDia = dia; desenharHoje();
  if (!navigator.onLine) return;
  let r, fe; try { [r, fe] = await Promise.all([sb.rpc('meu_dia', { p_data: dia }), sb.rpc('meu_dia_feito', { p_data: dia })]); } catch (e) { r = { error: e }; }
  if (!r.error && fe && !fe.error) r.data = { ...(r.data || {}), feito: fe.data };   // v299
  if (r.error) { S.mdErro = { dia, msg: /fetch|network|Load failed|abort|timeout/i.test(r.error.message || '') || !r.error.message ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : r.error.message }; }
  else { S.mdErro = null; guardarDiaHist(dia, r.data); }
  if (S.mdDia === dia && $('#e-hoje')?.classList.contains('on')) desenharHoje();
}
// v249 (20/11/2026, Valdo: "mesmo sem rede possa ser possível abrir"): cada dia visto fica no telefone, só com o que a vista usa;
// com rede, os últimos DIAS_HIST dias guardam-se sozinhos (no máximo de hora a hora). Guarda os últimos MAX_HIST dias.
const DIAS_HIST = 7, MAX_HIST = 14;
function guardarDiaHist(dia, d) {
  const hist = LS.get('meuDiaHist', {}) || {};
  hist[dia] = { em: new Date().toISOString(), d: d ? { data: d.data, hora_chegada: d.hora_chegada, fechado_em: d.fechado_em, monitoria_hoje: d.monitoria_hoje,
    equipas: d.equipas || [], alertas: (d.alertas || []).filter((x) => x.data === dia), feito: d.feito || null } : null };
  for (const k of Object.keys(hist).sort().reverse().slice(MAX_HIST)) delete hist[k];
  LS.set('meuDiaHist', hist);
}
async function guardarDiasAnteriores() {
  if (!MEU_DIA() || !navigator.onLine || window.DEMO) return;
  const ult = LS.get('meuDiaHistEm'); if (ult && Date.now() - new Date(ult).getTime() < 3600e3) return;
  LS.set('meuDiaHistEm', new Date().toISOString());
  const base = new Date(hojeISO() + 'T12:00:00');
  for (let i = 1; i <= DIAS_HIST; i++) {
    const d = new Date(base); d.setDate(d.getDate() - i); const dia = d.toLocaleDateString('sv-SE');
    let r, fe; try { [r, fe] = await Promise.all([sb.rpc('meu_dia', { p_data: dia }), sb.rpc('meu_dia_feito', { p_data: dia })]); } catch (e) { return; }
    if (r.error) return;
    guardarDiaHist(dia, { ...(r.data || {}), feito: fe && !fe.error ? fe.data : null });
  }
}
// um dia passado: equipas, motivos, fecho, chegadas, monitoria, regas com ⚠️ desse dia e recontagens que mudaram nesse dia
// v277: Hoje do activista com a rega desligada: o trabalho do dia é a cava-roda e o mulching (os registos de hoje que o telefone conhece)
function linhaActHoje() {
  if (regaOn()) return '';
  const h = hojeISO(), L = [...filaAct(), ...(LS.get('actFeitas', []) || [])].filter((x) => (x.data || diaDe(x.entrada_em)) === h);
  const ids = new Set(), U = L.filter((x) => !ids.has(x.id) && ids.add(x.id));
  const cav = U.reduce((n, x) => n + (+x.cavaroda || 0), 0), mul = U.reduce((n, x) => n + (+x.mulching || 0), 0);
  return `<div class="lin"><span>Cava-roda e mulching hoje</span><b>${num(new Set(U.map((x) => x.area_id)).size)} <span>campos</span> · ${num(cav)} / ${num(mul)}</b></div>
    <p class="pequeno" style="margin:2px 0 6px">${actCurso() ? '🌱 <span>Tem a cava-roda e o mulching de um campo em curso.</span> ' : ''}<span>Abra um campo da sua lista e toque em «🌱 Cava-roda e mulching». Números: plantas com cava-roda / com mulching.</span></p>`;
}
// v299 (30/11/2026, Valdo: «Avança»): o que a própria pessoa fez no dia: inventários de plantas mórbidas e acompanhamentos
// (servidor: meu_dia_feito; mais os que ainda estão no telefone por enviar). Informação: não conta nas «listas por tratar».
function feitoDia(dia) {
  const srv = dia === hojeISO() ? LS.get('mdFeito') : (LS.get('meuDiaHist', {}) || {})[dia]?.d?.feito, f = srv && srv.data === dia ? srv : { morbidas: [], acompanhamentos: [] };
  const junta = (lista, fila) => { const ids = new Set(lista.map((x) => x.id)); return [...lista, ...LS.get(fila, []).filter((x) => x.data === dia && !ids.has(x.id)).map((x) => ({ ...x, local: true }))]; };
  return { mb: junta(f.morbidas || [], 'filaMorb'), ac: junta(f.acompanhamentos || [], 'filaAcomp') };
}
function linhasFeito(dia) {
  const { mb, ac } = feitoDia(dia), hoje = dia === hojeISO();
  const cab = (x) => { const a = S.areas.find((y) => y.id === x.area_id) || {};
    return `<div class="item" onclick="abrirFicha('${esc(x.area_id)}')"><div><div class="nome sem-trad">${esc(a.produtor || x.produtor || '')}</div><div class="sub"><span class="sem-trad">${esc(x.area_id)} · ${esc(a.comunidade || x.comunidade || '')}</span> · ${fmtHora(x.feito_em)}`; };
  const fim = (x) => `${x.local ? ' · <b style="color:#8a4b00">por enviar</b>' : ''}</div></div></div>`;
  const nomeAc = (x) => x.actividade === 'outra' ? (x.actividade_outra || 'Outra actividade') : ((ACT_ACOMP.find((y) => y[0] === (x.actividade || 'rega')) || [])[1] || '');
  return [
    ['fe-mb', hoje ? 'Inventários de plantas mórbidas que fez hoje' : 'Inventários de plantas mórbidas que fez', mb.length, 'b',
      mb.map((x) => cab(x) + ` · ${num(x.morbidas)} <span>de</span> ${num(x.amostra)} <span>plantas mórbidas</span> (${x.amostra ? Math.round(100 * x.morbidas / x.amostra) : 0}%)${x.metodo ? ` · <span>percurso</span> ${esc(x.metodo)}` : ''}` + fim(x)).join('')
        || `<p class="pequeno">${hoje ? 'Nenhum hoje. Abra um campo e toque em «🩺 Inventário de plantas mórbidas».' : 'Nenhum neste dia.'}</p>`],
    ['fe-ac', hoje ? 'Acompanhamentos que fez hoje' : 'Acompanhamentos que fez', ac.length, 'b',
      ac.map((x) => { const a = S.areas.find((y) => y.id === x.area_id) || {}, eq = x.equipa || (S.activistas || []).find((t) => t.id === a.activista_id)?.nome;
        return cab(x) + ` · <span>${esc(nomeAc(x))}</span>${eq ? ` · <span class="sem-trad">${esc(eq)}</span>` : ''}${x.teste ? ' · 🧪 <span>teste</span>' : ''}` + fim(x); }).join('')
        || `<p class="pequeno">${hoje ? 'Nenhum hoje. Abra o campo da equipa e toque em «👁 Acompanhei a actividade».' : 'Nenhum neste dia.'}</p>`]];
}
function cartaoMeuDiaHist(dia) {
  const c = (LS.get('meuDiaHist', {}) || {})[dia], d = c?.d;
  let h = `<div class="cartao" id="meu-dia"><h2 style="margin-bottom:2px">📋 <span>O meu dia</span> · ${fmtData(dia)}</h2>${navMeuDia(dia)}
    <div class="msg info"><span>Dia anterior: só para ver. O que ainda falta tratar está em «Por tratar de dias anteriores», no dia de hoje.</span></div>`;
  if (!d) return h + `<p class="pequeno">${S.mdErro?.dia === dia ? esc(S.mdErro.msg) : navigator.onLine ? 'A carregar…' : 'Este dia não está guardado no telefone. Abra-o uma vez com rede. Os últimos 7 dias guardam-se sozinhos quando há rede.'}</p></div>`;
  const eqs = d.equipas || [], nomeMot = (m) => String(m || '').split(', ').map(nomeMotivoDsr).join(', ');
  h += `<p class="pequeno" style="margin:6px 0">${d.fechado_em ? `✓ <span>Dia fechado às</span> ${fmtHora(d.fechado_em)}${fmtHora(d.fechado_em) > '18:00' ? ' (<span>depois das 18:00</span>)' : ''}` : '<b style="color:var(--erro,#c62828)">Dia não fechado</b>'}</p>`;
  const L = [];
  const sem = eqs.filter((e) => !e.regas && !temAct(e) && !(e.motivos || []).length);
  L.push(['h-eq', 'Equipas', eqs.length, 'b', eqs.map((e) => { const ms = e.motivos || [];
    return `<div class="lin"><span class="sem-trad">${esc(e.nome)}</span><b>${e.regas ? `✓ ${num(e.regas)} <span>campos</span> · ${num(e.plantas)} <span>plantas</span>${e.pessoas && e.meta_pessoa ? ` · ${Math.round(100 * (e.plantas_eq ?? e.plantas) / (e.meta_pessoa * e.pessoas))}% <span>da meta</span>` : ''}`
      : temAct(e) ? nomeActEq(e) : ms.length ? `<span>Sem rega</span>: ${esc(nomeMot(ms.map((m) => m.motivo).join(', ')))}`
      : `<span style="color:var(--erro,#c62828)">Sem rega, cava-roda nem motivo</span>`}</b></div>` +
      ms.map((m) => `<div class="pequeno" style="margin:2px 0 6px 8px">⚠️ <span>${esc(nomeMotivoDsr(m.motivo))}</span>${m.descricao ? ` · <span class="sem-trad">${esc(m.descricao)}</span>` : ''}${m.quem ? ` · <span>Registado por</span> <span class="sem-trad">${esc(m.quem)}</span>` : ''}${m.por_confirmar ? ' · <b style="color:var(--erro,#c62828)">por confirmar</b>' : m.confirmado_nome ? ` · ✓ <span>confirmado por</span> <span class="sem-trad">${esc(m.confirmado_nome)}</span>` : ''}</div>`).join(''); }).join('') || '<p class="pequeno">Nenhuma.</p>',
    `${eqs.length - sem.length} / ${eqs.length} <span>com rega, cava-roda e mulching ou motivo</span>`]);
  const hc = d.hora_chegada || '06:00', hMz = (t) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Africa/Maputo', hour: '2-digit', minute: '2-digit', hour12: false });
  const tarde = eqs.filter((e) => e.chegada && hMz(e.chegada) > hc).sort((a, b) => a.chegada < b.chegada ? -1 : 1);
  L.push(['h-ch', `<span>Chegaram ao 1.º campo depois das</span> ${esc(hc)}`, tarde.length, 'a', tarde.map((e) => `<div class="lin"><span class="sem-trad">${esc(e.nome)}</span><b>${hMz(e.chegada)}</b></div>`).join('') || '<p class="pequeno">Nenhuma.</p>']);
  L.push(['h-mo', 'Monitoria: campos que ficaram por verificar', d.monitoria_hoje || 0, 'a', `<p class="pequeno">${d.monitoria_hoje ? 'Campos sorteados para verificar neste dia que não foram verificados.' : 'Nenhum.'}</p>`]);
  const al = (d.alertas || []).filter((x) => x.data === dia);
  L.push(['h-al', 'Regas deste dia com ⚠️ ainda por tratar', al.length, 'a', al.map(itemAlertaMD).join('') || '<p class="pequeno">Nenhuma.</p>']);
  if (veRecontagens()) { const ev = eventosRec(dia); L.push(['h-rc', 'Recontagens das plantas: o que mudou neste dia', ev.length, 'b', cartaoRecDia(dia)]); }
  if (d.feito) L.push(...linhasFeito(dia));   // v299 (os dias guardados antes da v299 não têm)
  return h + L.map((x) => linhaTar(...x)).join('') + `<p class="pequeno" style="margin-top:6px">${navigator.onLine ? '' : '<span>Sem rede: guardado no telefone.</span> '}<span>Dados de</span> ${fmtDataHora(c.em)}</p></div>`;
}
// v249: recontagens que mudaram num dia (pedida, encaminhada a um oficial, contada pelo oficial, validada, recusada)
const EV_REC = [['pedido_em', 'Pedidas'], ['encaminhada_em', 'Encaminhadas a um oficial'], ['enviada_em', 'Contadas pelo oficial'], ['validada_em', 'Validadas pelo M&E'], ['recusada_em', 'Recusadas pelo M&E']];
const diaDe = (t) => t ? new Date(t).toLocaleDateString('sv-SE') : '';
function eventosRec(dia) {
  const ev = []; for (const r of recontagens()) for (const [k, t] of EV_REC) if (diaDe(r[k]) === dia) ev.push({ r, k, t, em: r[k] });
  return ev;
}
function cartaoRecDia(dia) {
  const ev = eventosRec(dia);
  if (!ev.length) return `<p class="pequeno">${dia === hojeISO() ? 'Nenhuma recontagem foi pedida, encaminhada, contada ou validada hoje.' : 'Nenhuma recontagem foi pedida, encaminhada, contada ou validada neste dia.'}</p>`;
  return EV_REC.map(([k, t]) => { const l = ev.filter((e) => e.k === k); if (!l.length) return '';
    return `<h3 style="margin:10px 0 4px;font-size:15px"><span>${t}</span> (${l.length})</h3>` + l.map(({ r, em }) => { const a = S.areas.find((x) => x.id === r.area_id) || {};
      return `<div class="item" onclick="abrirFicha('${esc(r.area_id)}')"><div><div class="nome sem-trad">${esc(a.produtor || r.produtor || '')}</div><div class="sub"><span class="sem-trad">${esc(a.pr || r.pr || '')} · ${esc(a.comunidade || r.comunidade || '')}</span> · ${fmtHora(em)}${k === 'encaminhada_em' && r.oficial ? ` · <span class="sem-trad">${esc(r.oficial)}</span>` : ''}${k === 'pedido_em' && r.pedido_por_nome ? ` · <span>pedida por</span> <span class="sem-trad">${esc(r.pedido_por_nome)}</span>` : ''}${k === 'validada_em' && r.vivas != null ? ` · ${num(r.vivas)} <span>vivas</span>` : ''}</div></div></div>`; }).join(''); }).join('');
}
function itemAlertaMD(x) {
  return `<div class="item" style="display:block"><div class="nome sem-trad">${esc(x.produtor || '')} · ${esc(x.area_id)}</div>
      <div class="sub"><span class="sem-trad">${esc(x.equipa)}</span> · ${fmtData(x.data)} · ${x.tipo === 'foto_data' ? linhaFotoData(x) : x.tipo === 'mais_que_base' ? `${num(x.plantas)} <span>plantas regadas</span>, ${num(x.base)} <span>na base</span>` : `<span>ritmo</span> ${num(x.ritmo)} <span>plantas por pessoa por hora</span>, <span>mediana de todas as equipas</span> ${num(x.mediana)}`}</div>
      <div class="chips">${x.tipo === 'foto_data' ? `<button class="chip" onclick="abrirFicha('${esc(x.area_id)}')">📷 Abrir a ficha e ver as fotografias</button>` : `<button class="chip" onclick="corrigirRegaAgora('${esc(x.registo_id)}','${esc(x.area_id)}')">✏️ Corrigir as plantas regadas</button>`}<button class="chip" onclick="ecraConfirmarRega('${x.registo_id}', '${x.tipo}', ${Number(x.plantas) || 0}, ${Number(x.base) || 0}, '${esc(x.area_id)}')">✓ Está certo</button></div></div>`;
}
function itemMedicaoMD(x) {
  return `<div class="item" style="display:block"><div class="nome sem-trad">${esc(x.produtor || '')} · ${esc(x.area_id)}</div>
      <div class="sub"><span class="sem-trad">${esc(x.equipa || '')}</span> · ${esc(x.comunidade || '')} · ${x.proposta_em ? fmtDataHora(x.proposta_em) : ''}${x.area_m2 ? ' · ' + textoArea(x.area_m2) : ''}${x.quem ? ` · <span>medida por</span> <span class="sem-trad">${esc(x.quem)}</span>` : ''}</div>
      <div class="chips"><button class="chip" onclick="abrirFicha('${esc(x.area_id)}')">Abrir a ficha e aprovar</button></div></div>`;
}
// v315 (02/12/2026, Valdo: «Para a linha A, concordo»; caso do Imo a 01/12: a cava-roda ficou no telefone das 14:55 às 16:34 e o
// «O meu dia» mostrava a equipa sem actividade): por equipa sem actividade, a última vez que o telefone do activista falou com o
// servidor e os registos que tem por enviar, para não se escrever um motivo quando o trabalho ainda está no telefone.
const TEL_VELHO_MIN = 60;
function telDe(act) {
  const c = LS.get('telEq'); const t = c && Array.isArray(c.d) ? c.d.find((x) => x.activista_id === act) : null; if (!t) return null;
  const ult = [t.ultima_sync, t.actualizado_em].filter(Boolean).sort().pop() || null;
  const min = ult ? (Date.now() - new Date(ult).getTime()) / 60000 : null;
  return { ult, por: t.por_enviar || 0, rec: t.recusados || 0, velho: min == null || min > TEL_VELHO_MIN, versao: t.versao };
}
const quandoTel = (t) => !t ? '—' : String(t).slice(0, 10) === new Date().toLocaleDateString('sv-SE') ? fmtHora(t) : fmtDataHora(t);
function linhaTelEq(act) {
  const t = telDe(act); if (!t || (!t.velho && !t.por)) return '';
  return `<div class="pequeno tel-eq" data-act="${esc(act)}" style="margin:2px 0 6px 8px;color:#8a5a00">📱 <span>Última ligação do telefone ao servidor:</span> ${quandoTel(t.ult)}${t.por ? ` · <b>${num(t.por)}</b> <span>${t.por === 1 ? 'registo no telefone por enviar' : 'registos no telefone por enviar'}</span>` : ''}<br><span>Se a equipa trabalhou, o registo pode estar no telefone. Peça ao activista para abrir a app com rede antes de registar um motivo.</span></div>`;
}
function cartaoMeuDia() {
  if (!MEU_DIA()) return '';
  if (S.mdDia && S.mdDia < hojeISO()) return cartaoMeuDiaHist(S.mdDia);
  S.mdDia = null;
  const c = LS.get('meuDia');
  // v214: sem os dados do servidor (sem rede, ou o servidor não devolve «O meu dia»), as listas que vêm do telefone continuam
  // (monitoria, campos que nunca receberam água, recontagens); na v212 ficavam escondidas
  if (!c || !c.d || c.d.data !== hojeISO()) {
    const sem = c && c.d === null && c.dia === hojeISO(), M = [];
    const nMon = (Array.isArray(S.mon) ? S.mon : []).filter((m) => !monFeita(m)).length, cm = cartaoMonitoria();
    if (cm) M.push(linhaTar('mo', 'Monitoria: verificar hoje', nMon, 'b', dentroCartao(cm)));
    // v249: os campos que nunca receberam água e a lista completa das recontagens passaram para «Mais»; aqui só o que mudou hoje
    if (veRecontagens()) { const ev = eventosRec(hojeISO()); if (ev.length) M.push(linhaTar('rc', 'Recontagens das plantas: o que mudou hoje', ev.length, 'b', cartaoRecDia(hojeISO()))); }
    M.push(...linhasFeito(hojeISO()).filter((x) => x[2] > 0));   // v299: o que está no telefone
    if (sem && !M.length) return '';
    return `<div class="cartao" id="meu-dia"><h2>📋 O meu dia</h2>${navMeuDia(hojeISO())}${sem ? '' : '<p class="pequeno">As equipas, os avisos e «Fechar o dia» aparecem quando houver rede.</p>'}${M.join('')}</div>`;
  }
  // v234: as regas com uma correcção das plantas ainda por enviar saem da lista (no servidor a correcção trata o ⚠️)
  const corrPend = new Set(LS.get('filaAlt', []).filter((x) => x.tipo === 'plantas_rega').map((x) => x.registo_id));
  const d = c.d, eqs = d.equipas || [], al = (d.alertas || []).filter((x) => !(x.tipo !== 'foto_data' && corrPend.has(x.registo_id))), cp = confPendentes();
  const motivosDe = (e) => (e.motivos || (e.sem_rega ? [{ motivo: e.sem_rega }] : [])).map((m) => cp.has(m.id) ? { ...m, por_confirmar: false, confirmado_nome: S.perfil?.nome, pendente: true } : m);
  // v247 (20/11/2026, Valdo): sem rega e sem cava-roda e mulching o dia fica por tratar até haver registo ou motivo; o início do dia
  // sozinho só chega até às 15:30 (depois já não se pode começar) ou nos dias antes de trabalho_inicio (servidor)
  const cedo = d.data === hojeISO() && horaTrabalho() < HORA_LIMITE_INICIO;   // 15/11/2026, Valdo: fim do trabalho no campo às 15:30 (antes 18:00)
  const iniConta = d.data < (d.trabalho_inicio || '9999-12-31');
  const falta = eqs.filter((e) => !e.regas && !temAct(e) && !motivosDe(e).length && !(e.comecou && (cedo || iniConta)));
  const porConf = eqs.reduce((n, e) => n + motivosDe(e).filter((m) => m.por_confirmar).length, 0);
  const linhaMot = (e, m) => `<div class="pequeno" style="margin:2px 0 6px 8px">⚠️ <span>${esc(nomeMotivoDsr(m.motivo))}</span>${m.ate ? ` · <span>até</span> ${fmtData(m.ate)}` : ''}${m.produtor ? ` · <span class="sem-trad">${esc(m.produtor)}</span>` : ''}${m.descricao ? ` · <span class="sem-trad">${esc(m.descricao)}</span>` : ''}${m.sem_act ? `<br>🌱 <span>Sem cava-roda e mulching:</span> <span class="sem-trad">${esc(m.sem_act)}</span>` : ''}
      ${m.quem ? `<br><span>Registado por</span> <span class="sem-trad">${esc(m.quem)}</span>` : ''}${m.por_confirmar ? ` · <b style="color:var(--erro,#c62828)">por confirmar</b> <button class="chip" onclick="ecraConfirmarDsr('${e.id}','${m.id}')">Confirmar</button>`
        : m.confirmado_nome && m.papel_quem === 'activista' ? ` · ✓ <span>confirmado por</span> <span class="sem-trad">${esc(m.confirmado_nome)}</span>${m.pendente ? ' (<span>por enviar</span>)' : ''}` : ''}</div>`;
  const pa = (d.por_aprovar || []).filter((x) => { const a = S.areas.find((y) => y.id === x.area_id); return !a || a.poligono_proposto; });
  const nomeMot = (m) => String(m || '').split(', ').map(nomeMotivoDsr).join(', ');
  const L = [];                                         // [chave, título, número, cor, conteúdo, subtítulo]
  // 1. equipas
  L.push(['eq', 'Equipas sem actividade nem motivo', falta.length + porConf, 'v',
    (porConf ? `<div class="msg erro">${num(porConf)} <span>motivos registados pelos activistas por confirmar. Basta um de vós (técnico ou supervisor) confirmar.</span></div>` : '') +
    eqs.map((e) => { const ms = motivosDe(e);
      const tec = S.perfil.papel !== 'tecnico' ? tecDe({ activista_id: e.id }) : '';   // v178: o supervisor vê o técnico de cada equipa
      return `<div class="lin"><span><span class="sem-trad">${esc(e.nome)}</span>${tec ? `<br><span class="pequeno">👷 <span class="sem-trad">${esc(tec)}</span></span>` : ''}</span><b>${e.regas ? `✓ ${num(e.regas)} <span>campos</span> · ${num(e.plantas)} <span>plantas</span>${e.pessoas && e.meta_pessoa ? ` · ${Math.round(100 * (e.plantas_eq ?? e.plantas) / (e.meta_pessoa * e.pessoas))}% <span>da meta</span>` : ''}${e.plantas_20l ? ` · ${num(e.plantas_20l)} <span>a 20 L</span>` : ''}`
        : temAct(e) ? nomeActEq(e)
        : e.comecou && !ms.length && !cedo && !iniConta ? `<span style="color:var(--erro,#c62828)"><span>Começou às</span> ${fmtHora(e.comecou)}, <span>mas sem actividade registada · falta o motivo</span></span> <button class="chip" onclick="ecraDiaSemRega('${e.id}')">Registar o motivo</button>`
        : e.comecou ? `🟢 <span>Começou às</span> ${fmtHora(e.comecou)}`
        : ms.length ? `<span>Sem actividade</span>: ${esc(nomeMot(ms.map((m) => m.motivo).join(', ')))}`
        : cedo ? `<span style="color:var(--suave,#777)">Ainda sem actividade · pode começar até às 15:00</span> <button class="chip" onclick="ecraDiaSemRega('${e.id}')">Registar o motivo</button>`
        : `<span style="color:var(--erro,#c62828)">Sem actividade hoje · falta o motivo</span> <button class="chip" onclick="ecraDiaSemRega('${e.id}')">Registar o motivo</button>`}</b></div>` + (!e.regas && !temAct(e) ? linhaTelEq(e.id) : '') + linhaActEquipa(e) + linhaHorasExtras(e) + ms.filter((m) => m.id).map((m) => linhaMot(e, m)).join(''); }).join('') +
    `<div class="pequeno" style="margin:6px 0">🟢 = <span>a equipa começou o dia na app</span> ${info('<span>A equipa começou o dia na app (trabalho em curso ou ainda por enviar). Se a equipa estiver sem rede, o início só chega quando o telefone tiver rede.</span>')}</div>`,
    `${eqs.length - falta.length} / ${eqs.length} <span>com actividade, a trabalhar ou com motivo</span>${porConf ? ` · ${num(porConf)} <span>motivos por confirmar</span>` : ''}`]);
  // v247 (20/11/2026, Valdo: «alarme» às 08:00 e às 10:00): às 08:00 as equipas que ainda não começaram o dia; às 10:00 as que não têm
  // rega nem cava-roda e mulching registadas. Não trancam o «Fechar o dia»: servem para o técnico ou o supervisor ligar à equipa.
  { const al8 = alertaHoras(d);
    if (al8) L.push([al8.k, al8.titulo, al8.L.length, 'a',
      `<p class="pequeno">${al8.k === 'h10' ? 'Estas equipas ainda não registaram nenhuma actividade. Pode haver trabalho em curso ainda por terminar. Ligue à equipa; se não puder trabalhar, registe o motivo.' : 'Estas equipas ainda não começaram o dia na app. Ligue à equipa para saber o que se passa.'}</p>` +
      al8.L.map((e) => `<div class="lin"><span><span class="sem-trad">${esc(e.nome)}</span>${e.comecou ? `<br><span class="pequeno"><span>Começou às</span> ${fmtHora(e.comecou)}</span>` : ''}</span><button class="chip" onclick="ecraDiaSemRega('${e.id}')">Registar o motivo</button></div>`).join('')]); }
  // 2. regas com aviso. v249: só as de hoje; as de outros dias vão para «Por tratar de dias anteriores» (A)
  const alHoje = al.filter((x) => x.data === d.data), alAnt = al.filter((x) => x.data !== d.data);
  if (regaOn() || alHoje.length) L.push(['al', 'Regas de hoje com ⚠️ por confirmar', alHoje.length, 'a', alHoje.length ? alHoje.map(itemAlertaMD).join('') : '<p class="pequeno">Nenhuma.</p>']);   // v277
  // 3. campos sem equipa: v249 passou para «Mais» (não muda de dia para dia)
  // 4. medições por aprovar (v138). v249: só as medidas hoje aqui
  const paHoje = pa.filter((x) => diaDe(x.proposta_em) === d.data), paAnt = pa.filter((x) => diaDe(x.proposta_em) !== d.data);
  if ((d.telefones || []).length) L.push(['tel', 'Telefones com registos recusados há mais de 1 hora', d.telefones.length, 'a', linhasTelefones(d.telefones) + NOTA_TEL]);   // v302
  L.push(['me', 'Medições de área de hoje por aprovar', paHoje.length, 'b', paHoje.length ? paHoje.map(itemMedicaoMD).join('') : '<p class="pequeno">Nenhuma.</p>']);
  const A = [];                                         // v249: por tratar de dias anteriores
  if (alAnt.length) A.push(['ala', 'Regas com ⚠️ por confirmar', alAnt.length, 'a', alAnt.map(itemAlertaMD).join('')]);
  if (paAnt.length) A.push(['mea', 'Medições de área por aprovar', paAnt.length, 'b', paAnt.map(itemMedicaoMD).join('')]);
  // 5. monitoria (o cartão da monitoria passou para dentro desta linha)
  if (regaOn()) L.push(['mo', 'Monitoria: verificar hoje', d.monitoria_hoje || 0, 'b',
    (d.monitoria_falhas_ontem ? `<div class="msg erro">❌ ${num(d.monitoria_falhas_ontem)} <span>campos sorteados ficaram por verificar ontem. Contam como falha na sua avaliação.</span></div>` : '') + dentroCartao(cartaoMonitoria()),
    d.monitoria_falhas_ontem ? `<span style="color:#c62828">${num(d.monitoria_falhas_ontem)} <span>por verificar ontem</span></span>` : '']);
  // 6. campos que nunca receberam água: v249 passou para «Mais»
  // 7. recontagens das plantas. v249 (Valdo: "as que tiverem sido enviadas hoje apenas, ou … aprovadas, validadas, ou feitas hoje"):
  // só as que mudaram hoje; a lista completa fica em «Mais»
  if (veRecontagens()) { const ev = eventosRec(d.data); L.push(['rc', 'Recontagens das plantas: o que mudou hoje', ev.length, 'b', cartaoRecDia(d.data)]); }
  // v224 (09/11/2026, Valdo: "Sim"): motivos de dias anteriores que ficaram por confirmar (o «O meu dia» só mostra os do próprio dia;
  // ex.: motivo registado pelo activista dias depois). Não trancam o «Fechar o dia» de hoje.
  { const ma = (LS.get('motivosAnt', []) || []).filter((x) => !cp.has(x.id));
    if (ma.length) A.push(['ma', 'Motivos de dias anteriores por confirmar', ma.length, 'a',
      '<p class="pequeno">Motivos de outros dias que ainda ninguém confirmou. Confirme ou registe o motivo certo.</p>' + ma.map((x) => `<div class="item" style="display:block"><div class="nome"><span class="sem-trad">${esc(x.activista || '')}</span> · ${fmtData(x.data)}${x.ate ? ` <span>até</span> ${fmtData(x.ate)}` : ''}</div>
      <div class="sub"><span>${esc(nomeMotivoDsr(x.motivo))}</span>${x.produtor ? ` · <span class="sem-trad">${esc(x.produtor)}</span>` : ''}${x.criado_em ? ` · <span>registado a</span> ${fmtData(String(x.criado_em))}` : ''}${x.quem ? ` · <span>por</span> <span class="sem-trad">${esc(x.quem)}</span>` : ''}</div>
      <div class="chips"><button class="chip" onclick="ecraConfirmarDsr('${esc(x.activista_id)}','${esc(x.id)}')">✓ Confirmar</button></div></div>`).join('')]); }
  // v226 (09/11/2026, Valdo: "Sim" + "Eu preciso de ter visibilidade disso"): dias da equipa abaixo do limite da meta que a app não consegue
  // explicar (chegada, espera pela água, falta de água ou avaria, mudas secas ou mortas, campo sem rega com motivo): o técnico ou o
  // supervisor escrevem o motivo. Não tranca o «Fechar o dia».
  { const pend = new Set(LS.get('filaAlt', []).filter((x) => ['meta_mot', 'meta_mot2'].includes(x.tipo)).map((x) => x.activista_id + '|' + x.data));
    const mx = (LS.get('metaExpl', []) || []).filter((x) => !pend.has(x.activista_id + '|' + x.data));
    if (mx.length) A.push(['mt', 'Meta não atingida, sem motivo', mx.length, 'a',
      '<p class="pequeno">A equipa ficou abaixo da meta e a app não encontrou a causa: chegou a horas e as viagens de tuk-tuk registadas chegavam. Se a equipa ainda não disse o motivo, pergunte e escolha-o.</p>' + mx.map((x) => `<div class="item" style="display:block"><div class="nome"><span class="sem-trad">${esc(x.equipa || '')}</span> · ${fmtData(x.data)}</div>
      <div class="sub">${num(x.plantas)} <span>de</span> ${num(x.meta)} <span>plantas da meta</span> (${num(Math.round(x.pct))} %) · ${num(x.pessoas)} <span>pessoas</span> · ${esc(x.ini || '')}–${esc(x.fim || '')}</div>
      <div class="chips"><button class="chip" onclick="ecraMotivoMetaEq('${esc(x.activista_id)}','${esc(x.data)}')">✍️ Escolher o motivo</button></div></div>`).join('')]); }
  // 8. chegadas tardias (v153)
  const hc = d.hora_chegada || '06:00', hMz = (t) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Africa/Maputo', hour: '2-digit', minute: '2-digit', hour12: false });
  const tarde = eqs.filter((e) => e.chegada && hMz(e.chegada) > hc).sort((a, b) => a.chegada < b.chegada ? -1 : 1);
  const minAtraso = (e) => { const [a, b] = hMz(e.chegada).split(':').map(Number), [x, y] = hc.split(':').map(Number); return (a * 60 + b) - (x * 60 + y); };
  L.push(['ch', `<span>Chegaram ao 1.º campo depois das</span> ${esc(hc)}`, tarde.length, 'a',
    tarde.length ? '<p class="pequeno">Pergunte a cada equipa porque chegou tarde.</p>' + tarde.map((e) => `<div class="lin"><span class="sem-trad">${esc(e.nome)}</span><b>${hMz(e.chegada)} · +${num(minAtraso(e))} min</b></div>${e.agua ? `<div class="sub" style="margin:-4px 0 6px">🚰 <span>Foi buscar água às</span> ${hMz(e.agua)}</div>` : ''}`).join('')
      : `<p class="pequeno">${eqs.some((e) => e.chegada) ? 'Todas as equipas chegaram a tempo.' : 'Ainda nenhuma equipa marcou entrada hoje.'}</p>`]);
  // 9. campos por terminar (v154)
  const pt = d.por_terminar || [];
  if (regaOn() || pt.length) L.push(['pt', 'Campos por terminar', pt.length, 'a',
    pt.length ? '<p class="pequeno">A rega ficou a meio por falta de água ou avaria. Confirme que a equipa começa o próximo dia por estes campos.</p>' + pt.map((x) => `<div class="item" style="display:block"><div class="nome sem-trad">${esc(x.produtor || '')} · ${esc(x.area_id)}</div>
      <div class="sub"><span class="sem-trad">${esc(x.equipa || '')}</span> · <span>Faltam</span> ${num(Math.max(0, (x.base || 0) - (x.regadas || 0)))} <span>de</span> ${num(x.base || 0)} <span>plantas</span>${x.data ? ` · <span>rega a meio a</span> ${fmtData(x.data)}` : ''}</div>
      <div class="chips"><button class="chip" onclick="abrirFicha('${esc(x.area_id)}')">Abrir a ficha</button></div></div>`).join('') : '<p class="pequeno">Nenhum.</p>']);
  // 10. nomes de produtores por confirmar (v197; só aparece com pedidos)
  const cn = (LS.get('corrNome', []) || []).filter((x) => x.estado === 'por_confirmar');
  if (cn.length) A.push(['cn', 'Nomes de produtores por confirmar', cn.length, 'b',
    '<p class="pequeno">O nome só muda quando o técnico e o supervisor da equipa confirmarem.</p>' + cn.map((x) => `<div class="item" style="display:block"><div class="nome sem-trad">${esc(x.area_id)}${x.equipa ? ' · ' + esc(x.equipa) : ''}</div>
      <div class="sub"><span>Na base</span>: <b class="sem-trad">${esc(x.nome_antigo)}</b> → <span>Nome novo</span>: <b class="sem-trad">${esc(x.nome_novo)}</b></div>
      <div class="sub"><span>Técnico</span>: ${x.tecnico_em ? `✓ <span class="sem-trad">${esc(x.tecnico_nome || '')}</span>` : '<span>por confirmar</span>'} · <span>Supervisor</span>: ${x.supervisor_em ? `✓ <span class="sem-trad">${esc(x.supervisor_nome || '')}</span>` : '<span>por confirmar</span>'}</div>
      ${x.posso ? `<div class="chips"><button class="chip" onclick="ecraCorrNome('${esc(x.id)}')">✓ Confirmar ou recusar</button></div>` : ''}</div>`).join('')]);
  // v250: planos das equipas que esperam pela minha aprovação (só aparece quando há)
  { const pm = planosPorMim(); if (pm.length) L.push(['pl', 'Planos das equipas por aprovar', pm.length, 'a',
    '<p class="pequeno">O plano propõe a ordem dos campos, dia a dia, na ronda que a equipa está a fazer. Aprove-o ou recuse-o com o motivo.</p>' + pm.map(itemPlano).join('')]); }
  // v256: apoio entre equipas sugerido pela app (só o supervisor: é ele que aprova)
  if (S.perfil?.papel === 'supervisor' && regaOn()) { const sa = LS.get('apoioSug', []) || []; if (sa.length) L.push(['ap', 'Apoio entre equipas sugerido', sa.length, 'a',
    '<p class="pequeno">Uma equipa que faz a ronda em metade dos dias (ou menos) pode ajudar uma equipa vizinha, a menos de 5 km. Veja os campos e active o apoio, se concordar.</p>' + sa.slice(0, 6).map(itemSugApoio).join('')]); }
  // primeiro as linhas com alguma coisa por tratar (pela ordem acima), depois as outras
  const ord = [...L.filter((x) => x[2] > 0), ...L.filter((x) => !(x[2] > 0))], porTratar = L.filter((x) => x[2] > 0).length;
  const nAnt = A.reduce((n, x) => n + (x[2] || 0), 0);
  let h = `<div class="cartao" id="meu-dia"><h2 style="margin-bottom:2px">📋 <span>O meu dia</span> · ${fmtData(d.data)}</h2>${navMeuDia(d.data)}
    <p class="pequeno" style="margin:0 0 6px">${d.fechado_em ? `✓ <span>Dia fechado às</span> ${fmtHora(d.fechado_em)}` : porTratar ? `${porTratar} <span>${porTratar === 1 ? 'lista por tratar' : 'listas por tratar'}</span> · <span>fechar o dia até às 18:00</span>` : '<span>Nada por tratar</span> · <span>fechar o dia até às 18:00</span>'}</p>` +
    ord.map((x) => linhaTar(...x)).join('') +
    linhasFeito(d.data).map((x) => linhaTar(...x)).join('') +   // v299: o que fez hoje (não conta nas listas por tratar)
    // v249: uma só linha, fechada, com o que ficou de outros dias; cada item sai quando é tratado
    (A.length ? linhaTar('ant', 'Por tratar de dias anteriores', nAnt, 'a', '<p class="pequeno">Ficaram de outros dias. Não trancam o «Fechar o dia» de hoje.</p>' + A.map((x) => linhaTar(...x)).join('')) : '');
  // v183: o botão aparece sempre; fica desactivado, com a razão, enquanto faltar alguma equipa sem rega nem motivo ou motivos por confirmar
  h += d.fechado_em ? '' : falta.length ? `<button class="btn" disabled style="opacity:.45">🔒 Fechar o dia</button><p class="pequeno" style="text-align:center;color:#8a4b00;margin:6px 0 0"><span>Para fechar o dia, todas as equipas têm de ter actividade registada ou motivo. Faltam:</span> ${falta.length}</p>`
    : porConf ? `<button class="btn" disabled style="opacity:.45">🔒 Fechar o dia</button><p class="pequeno" style="text-align:center;color:#8a4b00;margin:6px 0 0"><span>Para fechar o dia, confirme os motivos dos activistas. Faltam:</span> ${porConf}</p>`
    : `<button class="btn" id="md-fechar" style="margin-top:12px" onclick="fecharDia()">🔒 Fechar o dia</button>`;
  h += `<div class="pequeno" style="margin-top:8px"><span>Feche o dia até às 18:00.</span> ${info(regaOn() ? 'Os dias fechados a tempo, a monitoria no prazo, as regas com ⚠️ confirmadas e as equipas sem motivo contam no cumprimento de cada técnico e supervisor (painel).' : 'Os dias fechados a tempo e as equipas sem actividade nem motivo contam no cumprimento de cada técnico e supervisor (painel).')}</div>${c.em && !navigator.onLine ? `<p class="pequeno"><span>Sem rede: dados de</span> ${fmtHora(c.em)}</p>` : ''}</div>`;
  return h;
}
// «Mais» (H4): o que não é tarefa do dia fica fechado numa lista; abre ao tocar
function cartaoMaisHoje(hojeCard) {
  const L = [];
  const add = (k, titulo, html, n = null, sub = '') => { if (html && String(html).trim()) L.push(linhaTar(k, titulo, n, 'b', dentroCartao(html), sub)); };
  const eq = cartaoEquipas().replace(/^\s*<div class="cartao"><details><summary>[\s\S]*?<\/summary>/, '<div class="cartao-in"><div>').replace(/<\/details><\/div>\s*$/, '</div></div>');
  add('m-eq', 'As minhas equipas', eq, (S.activistas || []).filter((t) => t.activo !== false && (S.visiveis || []).includes(t.id)).length);
  // v249: saíram do «O meu dia» (não mudam de dia para dia): campos sem equipa, campos que nunca receberam água, todas as recontagens
  { const se = (LS.get('meuDia')?.d || {}).sem_equipa || 0; if (se) L.push(linhaTar('se', 'Campos sem equipa', se, 'a', '<button class="chip" onclick="irPorAtribuir()">Atribuir os campos</button>')); }
  { const n = contaNunca(); if (n) L.push(linhaTar('na', 'Campos que nunca receberam água', n, 'b', dentroCartao(cartaoNuncaAgua()))); }
  if (veRecontagens()) L.push(linhaTar('m-rc', 'Recontagens das plantas (todas)', contaRecHoje(), 'b', dentroCartao(cartaoRecontagensHoje())));
  add('m-hj', regaOn() ? (CHUVA_APP ? 'Regas de hoje e chuva' : 'Regas de hoje') : 'Painel geral', hojeCard);
  add('m-dsr', 'Dia sem actividade', cartaoDiaSemRega());
  add('m-ap', 'Apoio entre equipas', cartaoApoio());
  { const pl = cartaoPlanos(); add('m-pl', 'Planos das equipas', pl, pl ? planosPorMim().length : null); }
  add('m-av', 'Avisos da monitoria', cartaoAvisos(), avisos().length || null);
  add('m-tel', 'Activistas sem telemóvel', cartaoSemTelefone());
  add('m-man', 'Manutenção', cartaoManutHoje());
  add('m-sug', 'Próximo campo sugerido', cartaoSugHoje());
  if (!L.length) return '';
  return `<div class="mais-tit">MAIS</div><div class="cartao" style="padding:2px 14px">${L.join('')}</div>`;
}
// v231 (10/11/2026, Guidion: "não consigo fechar o dia"; o telefone mostrava 4G mas nenhum pedido chegava ao servidor desde as 14:19):
// o botão ficava sem resposta. Agora mostra «A fechar o dia…» e, sem resposta em 20 s, diz que não há ligação ao servidor.
async function fecharDia() {
  if (!navigator.onLine) return aviso('Fechar o dia precisa de rede.', 'erro');
  const b = $('#md-fechar'), txt = b ? b.innerHTML : '';
  if (b) { if (b.disabled) return; b.disabled = true; b.innerHTML = '⏳ <span>A fechar o dia…</span>'; }
  const repor = () => { const x = $('#md-fechar'); if (x) { x.disabled = false; x.innerHTML = txt; } };
  let r;
  try { r = await Promise.race([sb.rpc('fechar_dia', { p_data: hojeISO() }), new Promise((ok) => setTimeout(() => ok({ semResposta: true }), FECHAR_ESPERA_MS))]); }
  catch (e) { r = { error: e }; }
  // v232 (10/11/2026, Valdo: o WhatsApp funcionava; o mais provável é a app presa à espera da sessão): pedir para fechar e abrir a app
  if (r.semResposta) { repor(); return aviso('Sem resposta do servidor. Feche a app, abra-a de novo e tente outra vez.', 'erro'); }
  if (r.error) { repor(); return aviso(/fetch|network|Load failed|abort|timeout/i.test(r.error.message || '') ? 'Sem resposta do servidor. Feche a app, abra-a de novo e tente outra vez.' : r.error.message, 'erro'); }
  aviso('Dia fechado.', 'ok'); await carregarMeuDia(); actHoje();
}
const FECHAR_ESPERA_MS = 20000;
// v159 (31/10/2026, Valdo): numa rega com mais plantas do que a base, «Está certo» exige as plantas vivas contadas.
// Contadas < regadas → o servidor recusa (corrigir as plantas regadas); contadas ≠ base → pedido de recontagem ao M&E.
// v198: fotografias de outro dia (data da fotografia diferente do dia da rega). Não bloqueia: o técnico/supervisor vê e confirma.
function linhaFotoData(x) {
  const f = x.fotos || {};
  const fora = ['entrada', 'rega', 'saida'].filter((t) => f[t]?.tirada && String(f[t].tirada).slice(0, 10) !== String(x.data).slice(0, 10));
  return `📷 <span>Fotografia de outro dia</span>: ` + fora.map((t) => `<span>${{ entrada: 'Entrada', rega: 'Rega', saida: 'Saída' }[t]}</span> (<span>${ORIGEM_FOTO[f[t].origem] || '?'}</span>, ${fmtTirada(f[t].tirada)})`).join(' · ');
}
function ecraConfirmarRega(id, tipo, plantas, base, area) {
  const conta = tipo === 'mais_que_base';
  folha(`<h2>${tipo === 'foto_data' ? '✓ As fotografias desta rega estão certas' : '✓ Esta rega está certa'}</h2>
    ${tipo === 'foto_data' ? '<p class="pequeno">A data de uma fotografia é diferente do dia da rega. Confirme só se viu as fotografias e sabe porquê (por exemplo, a data do telefone estava errada).</p>' : ''}
    ${conta ? `<p class="pequeno"><span>Plantas regadas</span>: <b>${num(plantas)}</b> · <span>na base</span>: <b>${num(base)}</b> <span>vivas</span>.</p>
      <label><span>Plantas vivas que contou no campo</span> <input id="cr-vivas" type="number" min="0" inputmode="numeric"></label>
      <p class="pequeno">Se o número for diferente da base, a app pede uma recontagem ao M&amp;E.</p>` : ''}
    <label><span>Porque está certo?</span></label><textarea id="cr-nota" rows="3"></textarea><div id="cr-msg"></div>
    <button class="btn" id="cr-ok">Confirmar</button><button class="btn sec" onclick="fecharFolha()">Cancelar</button>`);
  // v164 (Nuro, 31/10 10:16: a 2.ª confirmação "não aceita"): o botão não dava sinal e o erro escrevia num ecrã já fechado (16 tentativas)
  const msg = (h, txt) => { const el = $('#cr-msg'); if (el) el.innerHTML = h; else aviso(txt || 'A confirmação não foi gravada.', 'erro'); };
  $('#cr-ok').onclick = async () => {
    const t = $('#cr-nota').value.trim();
    let v = null;
    if (conta) {
      v = parseInt($('#cr-vivas').value, 10);
      if (!(v >= 0)) { $('#cr-msg').innerHTML = '<div class="msg erro">Escreva as plantas vivas que contou no campo.</div>'; return; }
      if (v < plantas) { $('#cr-msg').innerHTML = `<div class="msg erro">Contou ${v} plantas vivas, menos do que as ${plantas} regadas. Corrija as plantas regadas na ficha do campo.</div>
        <button class="chip" onclick="corrigirRegaAgora('${esc(id)}','${esc(area || '')}',${v})">✏️ Corrigir as plantas regadas</button>`; return; }
    }
    if (t.length < 3) { $('#cr-msg').innerHTML = '<div class="msg erro">Escreva porque está certo.</div>'; return; }
    if (!navigator.onLine) { $('#cr-msg').innerHTML = '<div class="msg erro">Precisa de rede.</div>'; return; }
    const bt = $('#cr-ok'); if (bt.disabled) return; bt.disabled = true; bt.textContent = 'A gravar…'; $('#cr-msg').innerHTML = '';
    let r; try { r = conta ? await sb.rpc('confirmar_rega2', { p_id: id, p_nota: t, p_vivas: v }) : tipo === 'foto_data' ? await sb.rpc('confirmar_foto_rega', { p_id: id, p_nota: t }) : await sb.rpc('confirmar_rega', { p_id: id, p_nota: t }); } catch (e) { r = { error: { message: String(e?.message || e) } }; }
    if (r.error) {
      const m = String(r.error.message || ''), rede = !m || /fetch|network|Load failed|timeout|abort/i.test(m);
      problemaApp('confirmar_rega', m || 'sem mensagem', { id, tipo });
      const txt = rede ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : m;
      msg(`<div class="msg erro">${esc(txt)}</div>` + (/Corrija as plantas regadas/.test(m) && area ? `<button class="chip" onclick="corrigirRegaAgora('${esc(id)}','${esc(area)}',${v ?? -1})">✏️ Corrigir as plantas regadas</button>` : ''), txt);
      if ($('#cr-ok')) { $('#cr-ok').disabled = false; $('#cr-ok').textContent = 'Confirmar'; }
      return;
    }
    const rc = r.data && r.data.recontagem;
    fecharFolha(); aviso(rc === 'pedida' ? 'Confirmado. Foi pedida a recontagem ao M&E.' : rc === 'ja_havia' ? 'Confirmado. Já há uma recontagem em curso neste campo.' : 'Confirmado.', 'ok');
    await carregarMeuDia(); actHoje();
  };
}
function botaoMonitoria(a) {
  const m = (Array.isArray(S.mon) ? S.mon : []).find((x) => x.area_id === a.id);
  if (!m) return '';
  return monFeita(m) ? '<div class="msg ok">Monitoria: campo já verificado.</div>'
    : `<button class="btn" onclick="ecraMonitoria('${esc(m.amostra_id)}')">✓ Verificar este campo (monitoria)</button>`;
}
const escolha = (id, ops) => `<div class="chips" id="${id}">${ops.map(([v, t]) => `<button class="chip" data-v="${v}">${t}</button>`).join('')}</div>`;
// Monitoria por planta (11/10/2026, Valdo): o técnico escolhe o percurso (X, W, Z, diagonal) e regista cada planta observada:
// solo húmido (rega efectiva) sim/não + viva/seca/morta. Nota = % de plantas com solo húmido ÷ 10. Campo regado se ≥ 80%.
// Número de plantas a observar: amostra de Cochran (95%, ±15% desde v145 — antes ±10%, p = 80%) com correcção para população finita.
// v145 (30/10/2026, Valdo, depois da mensagem do Nuro sobre a carga de trabalho): monitoria leve — 1 dia por semana × 2 campos e
// menos plantas por campo; o servidor pode parar o sorteio (config monitoria_pausa).
// Nos campos pequenos a amostra aproxima-se do total de plantas (até 6 plantas: todas).
function tamanhoAmostra(N, p = CFG.monP, margem = CFG.monMargem) {
  if (!(N > 0)) return 0;
  const n0 = CFG.monZ ** 2 * p * (1 - p) / margem ** 2;
  return Math.min(N, Math.ceil(n0 / (1 + (n0 - 1) / N)));
}
const METODOS = { X: 'M12 12L88 88M88 12L12 88', W: 'M10 12L30 88L50 30L70 88L90 12', Z: 'M12 12L88 12L12 88L88 88', Diagonal: 'M12 12L88 88' };
const desenhoMetodo = (m) => `<svg viewBox="0 0 100 100" width="96" height="96" aria-hidden="true" style="flex:none"><rect x="4" y="4" width="92" height="92" rx="6" fill="#eef4ea" stroke="#9fb59a"/><path d="${METODOS[m]}" fill="none" stroke="#1f5130" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 9"/><path d="${METODOS[m]}" fill="none" stroke="#1f5130" stroke-width="1.5" opacity=".5"/></svg>`;
function ecraMonitoria(amostraId, r) {
  const m = S.mon.find((x) => x.amostra_id === amostraId), a = S.areas.find((x) => x.id === m.area_id) || {};
  S.monFoto = null;
  if (r && r.amostraId === amostraId && r.P) S.monP = r.P;   // rascunho guardado no telefone (14/10/2026)
  else { LS.del('rascMon'); r = null; S.monP = { amostraId, metodo: null, N: plantasN(a) || 0, obs: [], h: null, e: null, c: null }; }
  folha(`<h2>${esc(a.produtor)}</h2>${r?.camara ? AVISO_CAMARA : ''}<p class="pequeno">${esc(a.pr || '')} · ${esc(a.comunidade || '')} · ${esc(nomeAct(m.activista_id))} · rega de ${fmtData(m.data_rega)}</p>
    <label>Percurso no campo</label>${escolha('m-metodo', Object.keys(METODOS).map((k) => [k, k]))}
    <div id="m-desenho" style="display:flex;gap:12px;align-items:center;margin-top:8px"></div>
    <div class="cartao" style="margin-top:10px"><div class="lin"><span>Plantas no campo</span><b id="m-Nv">${S.monP.N ? num(S.monP.N) : '—'}</b></div>
      <p class="pequeno" id="m-Nfonte" style="margin:4px 0 0">${S.monP.N ? `Da base (${plantasTxt(a)}). A app calcula a amostra a partir deste número.` : 'A base não tem o número de plantas deste campo. Conte as plantas e escreva o número.'}</p>
      <div id="m-Nedit" ${S.monP.N ? 'hidden' : ''}><label>Plantas que existem hoje no campo<input id="m-N" type="number" inputmode="numeric" min="1" value="${S.monP.N || ''}"></label></div>
      ${S.monP.N ? `<button class="chip" id="m-Nmudar" style="margin-top:6px">O número de plantas mudou? Corrigir</button>` : ''}</div>
    <div id="m-planta"></div>
    ${campoFoto('m-foto', 'Fotografia do campo')}
    <img id="m-prev" alt="" style="display:none;width:100%;max-height:180px;object-fit:cover;border-radius:10px;margin-top:8px">
    <textarea id="m-obs" rows="2" placeholder="Observação (opcional)"></textarea>
    <button class="btn" id="m-gravar" onclick="gravarMonitoria('${esc(amostraId)}')">Gravar verificação</button>
    <button class="btn sec" onclick="LS.del('rascMon');abrirFicha('${esc(m.area_id)}')">Voltar</button>`);
  document.querySelectorAll('#m-metodo .chip').forEach((b) => b.onclick = () => {
    document.querySelectorAll('#m-metodo .chip').forEach((x) => x.classList.toggle('on', x === b)); S.monP.metodo = b.dataset.v; desenharPlantaMon(); });
  $('#m-N').oninput = () => { S.monP.N = parseInt($('#m-N').value, 10) || 0; S.monP.Ncorrigido = true; $('#m-Nv').textContent = S.monP.N ? num(S.monP.N) : '—';
    $('#m-Nfonte').textContent = 'Corrigido no campo. A app recalcula a amostra.'; desenharPlantaMon(); };
  if ($('#m-Nmudar')) $('#m-Nmudar').onclick = () => { $('#m-Nedit').hidden = false; $('#m-Nmudar').remove(); $('#m-N').focus(); };
  ligarFoto('m-foto', 'rascMon', (foto) => { S.monFoto = foto; const img = $('#m-prev'); if (foto) { img.src = URL.createObjectURL(foto); img.style.display = ''; } else img.style.display = 'none'; });
  if (r) {
    if (r.obsTxt) $('#m-obs').value = r.obsTxt;
    if (S.monP.metodo) document.querySelectorAll('#m-metodo .chip').forEach((x) => x.classList.toggle('on', x.dataset.v === S.monP.metodo));
    if (S.monP.Ncorrigido) { $('#m-Nv').textContent = S.monP.N ? num(S.monP.N) : '—'; $('#m-Nfonte').textContent = 'Corrigido no campo. A app recalcula a amostra.'; $('#m-N').value = S.monP.N || ''; }
  }
  $('#m-obs').addEventListener('input', () => rascGuardar('rascMon', { obsTxt: $('#m-obs').value }));
  if (r?.camara) rascGuardar('rascMon', { camara: false });
  desenharPlantaMon();
}
function resumoMon(obs) {
  const n = obs.length, h = obs.filter((o) => o.humido).length, pc = n ? Math.round(1000 * h / n) / 10 : 0;
  return { n, h, pct: pc, nota: Math.round(pc) / 10, regado: n > 0 && pc >= CFG.monLimiar,
    vivas: obs.filter((o) => o.estado === 'viva').length, secas: obs.filter((o) => o.estado === 'seca').length, mortas: obs.filter((o) => o.estado === 'morta').length,
    cob: obs.filter((o) => o.cobertura).length, cava: obs.filter((o) => o.cavaroda).length };
}
function desenharPlantaMon() {
  if (S.monP && $('#m-planta')) rascGuardar('rascMon', { amostraId: S.monP.amostraId, perfil: S.perfil?.id, P: S.monP });
  const P = S.monP, alvo = tamanhoAmostra(P.N), r = resumoMon(P.obs), el = $('#m-planta'); if (!el) return;
  $('#m-desenho').innerHTML = P.metodo ? desenhoMetodo(P.metodo) + `<p class="pequeno" style="margin:0">Siga o percurso ${esc(P.metodo)} e observe as plantas a intervalos regulares${alvo && P.N > alvo ? ` (cerca de 1 em cada ${Math.max(1, Math.round(P.N / alvo))})` : ' (todas as plantas)'}.</p>` : '';
  if (!P.metodo || !alvo) { el.innerHTML = `<p class="pequeno">${!P.metodo ? 'Escolha o percurso.' : 'Escreva o número de plantas no campo.'}</p>`; return; }
  const feito = r.n >= alvo;
  el.innerHTML = `<div class="cartao" style="margin-top:10px">
      <div class="lin"><span>Plantas a observar</span><b>${alvo}${alvo === P.N ? ' (todas)' : ` de ${P.N}`}</b></div>
      <div class="lin"><span>Observadas</span><b>${r.n} de ${alvo}</b></div>
      <div class="lin"><span>Com solo húmido</span><b>${r.n ? r.pct.toLocaleString(LOC) + '%' : '—'}</b></div>
      <div class="lin"><span>Nota</span><b>${r.n ? r.nota.toLocaleString(LOC) : '—'}</b></div>
      <div class="lin"><span>Campo regado (≥ ${CFG.monLimiar}%)</span><b>${r.n ? (r.regado ? 'Sim' : '<span style="color:#b42318">Não</span>') : '—'}</b></div>
      <div class="lin"><span>Vivas / secas / mortas</span><b>${r.vivas} / ${r.secas} / ${r.mortas}</b></div>
      <div class="lin"><span>Com mulching / com cava-roda</span><b>${r.n ? `${r.cob} / ${r.cava} de ${r.n}` : '—'}</b></div></div>
    <h3 style="margin:14px 0 4px">${feito ? 'Amostra completa' : `Planta ${r.n + 1}`}</h3>
    ${feito ? '<p class="pequeno">Pode observar mais plantas, se quiser.</p>' : ''}
    <label>Solo húmido (rega efectiva)?</label>${escolha('m-h', [['1', 'Sim'], ['0', 'Não']])}
    <label>Estado da planta</label>${escolha('m-e', [['viva', 'Viva'], ['seca', 'Seca'], ['morta', 'Morta']])}
    <label>Mulching e cava-roda</label>${escolha('m-c', [['ambos', 'Os dois'], ['mulching', 'Só mulching'], ['cava', 'Só cava-roda'], ['nenhum', 'Nenhum']])}
    <p class="pequeno">Com mulching (cobertura morta), um campo regado na véspera ainda mostra humidade.</p>
    ${r.n ? '<button class="btn sec" onclick="desfazerPlantaMon()">Desfazer a última planta</button>' : ''}`;
  for (const [g, k] of [['m-h', 'h'], ['m-e', 'e'], ['m-c', 'c']]) document.querySelectorAll(`#${g} .chip`).forEach((b) => b.onclick = () => {
    P[k] = b.dataset.v; document.querySelectorAll(`#${g} .chip`).forEach((x) => x.classList.toggle('on', x === b));
    if (P.h != null && P.e != null && P.c != null) { P.obs.push({ humido: P.h === '1', estado: P.e, cobertura: ['ambos', 'mulching'].includes(P.c), cavaroda: ['ambos', 'cava'].includes(P.c) }); P.h = P.e = P.c = null; desenharPlantaMon(); }
  });
}
function desfazerPlantaMon() { S.monP.obs.pop(); desenharPlantaMon(); }
const escolhido = (g) => document.querySelector(`#${g} .chip.on`)?.dataset.v;
// reduz a fotografia no telefone: lado maior 1024 px, JPEG 60% (≈150 KB em vez de 3–5 MB)
async function reduzirFoto(f) {
  let img;
  try { img = await createImageBitmap(f, { imageOrientation: 'from-image' }); }
  catch { img = await new Promise((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = falha; i.src = URL.createObjectURL(f); }); }
  const k = Math.min(1, 1024 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return await new Promise((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error('foto'))), 'image/jpeg', 0.6));
}
// fotografias à espera de envio: ficam na base de dados do telefone (IndexedDB)
const FOTOS = {
  db: null,
  abrir() { return (this.db ||= new Promise((ok, falha) => { const r = indexedDB.open('rega-coco', 1); r.onupgradeneeded = () => r.result.createObjectStore('fotos'); r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); })); },
  async op(modo, fn) { const db = await this.abrir(); return new Promise((ok, falha) => { const t = db.transaction('fotos', modo), q = fn(t.objectStore('fotos')); t.oncomplete = () => ok(q?.result); t.onerror = () => falha(t.error); }); },
  guardar(k, v) { return this.op('readwrite', (st) => st.put(v, k)); },
  ler(k) { return this.op('readonly', (st) => st.get(k)); },
  apagar(k) { return this.op('readwrite', (st) => st.delete(k)); },
};
async function gravarMonitoria(amostraId) {
  const m = S.mon.find((x) => x.amostra_id === amostraId), a = S.areas.find((x) => x.id === m.area_id) || {};
  const P = S.monP, alvo = tamanhoAmostra(P.N), r = resumoMon(P.obs);
  if (!P.metodo) { alert('Escolha o percurso.'); return; }
  if (!alvo || r.n < alvo) { alert(`Observe ${alvo} plantas (faltam ${Math.max(0, alvo - r.n)}).`); return; }
  if (!S.monFoto) { alert('Tire a fotografia do campo.'); return; }
  const foto = S.monFoto, obs = $('#m-obs').value.trim();
  $('#m-gravar').disabled = true;
  let g; try { g = await validarPosicao(a); } catch (e) { $('#m-gravar').disabled = false; return aviso(e.message, 'erro'); }
  if (g.valido === false) { $('#m-gravar').disabled = false; return aviso(`Está a ${g.dist} m do campo. A verificação faz-se no campo (até ${g.poligono ? CFG.margemPoligono + ' m da borda' : CFG.margemGPS + ' m'}).`, 'erro'); }
  const reg = { id: crypto.randomUUID(), amostra_id: amostraId, verificador_id: S.perfil.id, area_id: m.area_id, data_rega: m.data_rega, feito_em: new Date().toISOString(),
    lat: g.lat, lon: g.lon, gps_precisao_m: g.precisao, distancia_m: g.dist, gps_valido: g.valido,
    solo_regado: r.regado, mudas_estado: null, nota: r.nota, observacao: obs || null,
    metodo: P.metodo, plantas_no_campo: P.N, plantas_alvo: alvo, plantas_obs: P.obs, pct_humido: r.pct, n_vivas: r.vivas, n_secas: r.secas, n_mortas: r.mortas };
  try { await FOTOS.guardar(reg.id, foto); } catch { reg.sem_foto_local = true; S.fotosMem = { ...(S.fotosMem || {}), [reg.id]: foto }; }
  const f = LS.get('filaMon', []); f.push(reg); LS.set('filaMon', f); LS.del('rascMon'); actSync();
  abrirFicha(m.area_id, `<div class="msg ok">Verificação guardada${navigator.onLine ? '' : ' no telefone (será enviada quando houver rede)'}.</div>`);
  sincronizar(true);
}
async function enviarMonitorias() {
  for (const x of LS.get('filaMon', [])) {
    let foto = null; try { foto = await FOTOS.ler(x.id); } catch {} foto = foto || S.fotosMem?.[x.id] || null;
    const caminho = `${S.perfil.id}/${x.id}.jpg`;
    if (foto) { const up = await sb.storage.from('monitoria-fotos').upload(caminho, foto, { contentType: 'image/jpeg', upsert: true }); if (up.error) { if (!fotoRecusada(up.error)) return up.error.message; marcarRecusa('filaMon', x, erroFoto(up.error), 'monitoria-fotos'); continue; } }
    const { sem_foto_local, _recusa, ...linha } = x;
    const r = await sb.from('monitorias').insert({ ...linha, foto_path: foto ? caminho : null });
    if (r.error && erroPassageiro(r.error)) return r.error.message;                         // sem rede: fica na fila
    if (r.error && r.error.code !== '23505') { marcarRecusa('filaMon', x, r.error, 'monitorias'); continue; }   // 23505 = já estava no servidor
    LS.set('monFeitas', [...LS.get('monFeitas', []), x.amostra_id].slice(-50));
    LS.set('filaMon', LS.get('filaMon', []).filter((y) => y.id !== x.id));
    try { await FOTOS.apagar(x.id); } catch {}
  }
  return null;
}

// ---------- v277: interruptor «Rega» (Gestão › Configurações; só o gestor principal) ----------
const podeLigarRega = () => S.perfil?.papel === 'gestor' && S.perfil?.gere_acessos !== false && !S.perfil?.so_teste;
function cartaoRegaOnOff() {
  if (!podeLigarRega()) return '';
  const on = regaOn();
  return `<div class="cartao" id="rega-onoff"><h2>💧 <span>Rega</span></h2>
    <p id="rg-estado"><b>${on ? '<span style="color:var(--ok,#2e7d32)">Ligada</span>' : '<span style="color:var(--erro,#c62828)">Desligada</span>'}</b></p>
    <p class="pequeno">${on ? 'As equipas marcam regas, com planos, itinerário e meta.' : 'Desligada desde 30/11/2026: ninguém marca regas; o histórico e o painel continuam para ver. As equipas trabalham nos outros módulos (cava-roda e mulching, medição da área, inventário de plantas mórbidas).'}</p>
    <button class="btn sec" id="rg-btn" onclick="mudarRegaOnOff(${on ? 'false' : 'true'})">${on ? 'Desligar a rega' : 'Voltar a ligar a rega'}</button>
    <p class="pequeno">Precisa de rede. Os telefones mudam quando abrirem a app com rede.</p></div>`;
}
async function lerRegaOnOff() {
  if (!navigator.onLine) return;
  try { const r = await sb.from('config').select('valor').eq('chave', 'rega_activa').maybeSingle(); if (!r.error && r.data) { LS.set('regaActiva', r.data.valor === true || r.data.valor === 'true'); const el = $('#rega-onoff'); if (el) el.outerHTML = cartaoRegaOnOff(); } } catch {}
}
async function mudarRegaOnOff(on) {
  if (!podeLigarRega()) return;
  if (!navigator.onLine) return aviso('Precisa de rede para ligar ou desligar a rega.', 'erro');
  if (!confirm(on ? 'Voltar a ligar a rega para todas as equipas?' : 'Desligar a rega para todas as equipas? Ninguém poderá marcar regas até a voltar a ligar.')) return;
  const b = $('#rg-btn'); if (b) b.disabled = true;
  const r = await sb.rpc('definir_rega_activa', { p_activa: !!on });
  if (r.error) { if (b) b.disabled = false; return aviso(semRede(r.error) ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : r.error.message, 'erro'); }
  LS.set('regaActiva', !!on); aviso(on ? 'Rega ligada.' : 'Rega desligada.', 'ok');
  const el = $('#rega-onoff'); if (el) el.outerHTML = cartaoRegaOnOff();
}
// ---------- v301: interruptor «Plantio em teste» (Gestão › Configurações; só o gestor principal) ----------
function cartaoPltTesteOnOff() {
  if (!podeLigarRega()) return '';
  const on = pltCfg().teste;
  return `<div class="cartao" id="plt-onoff"><h2>🌳 <span>Plantio em teste</span></h2>
    <p id="pt-estado"><b>${on ? '<span style="color:var(--ok,#2e7d32)">Ligado</span>' : '<span style="color:var(--suave,#777)">Desligado</span>'}</b></p>
    <p class="pequeno">${on ? 'Técnicos, supervisores e gestores podem registar o plantio em qualquer campo como teste. Os testes não contam para as equipas nem nos relatórios; vêem-se na ficha do campo e no painel.' : 'Só se regista o plantio nos campos da campanha do plantio, a sério.'}</p>
    <button class="btn sec" id="pt-btn" onclick="mudarPltTeste(${on ? 'false' : 'true'})">${on ? 'Desligar o teste' : 'Ligar o teste'}</button>
    <p class="pequeno">Precisa de rede. Os telefones mudam quando abrirem a app com rede.</p></div>`;
}
async function mudarPltTeste(on) {
  if (!podeLigarRega()) return;
  if (!navigator.onLine) return aviso('Precisa de rede para ligar ou desligar o teste do plantio.', 'erro');
  const b = $('#pt-btn'); if (b) b.disabled = true;
  const r = await sb.rpc('definir_plantio_teste', { p_ligado: !!on });
  if (r.error) { if (b) b.disabled = false; return aviso(semRede(r.error) ? 'Sem ligação ao servidor. Tente de novo quando tiver rede.' : r.error.message, 'erro'); }
  const c = LS.get('plantioCfg', null) || {}; c.teste = !!on; LS.set('plantioCfg', c); S._pltC = null;
  aviso(on ? 'Plantio em teste ligado.' : 'Plantio em teste desligado.', 'ok');
  const el = $('#plt-onoff'); if (el) el.outerHTML = cartaoPltTesteOnOff();
}
// ---------- v223 (09/11/2026, Valdo pelo 💡): Gestão › «Equipa de campo», só para o gestor principal ----------
// "Preciso de ter um painel de gestão, para eu perceber se cada técnico supervisor fez ou não o que devia fazer e se não fez o que
// falta fazer. Esse painel só eu devo ter acesso." Servidor: RPC gestao_equipa_campo() (devolve null a quem não é gere_acessos).
const souGestorPrincipal = () => S.perfil?.papel === 'gestor' && S.perfil?.gere_acessos === true && !S.perfil?.so_teste && !window.DEMO;
const TIPO_ALERTA = { mais_que_base: 'Plantas regadas acima da base', ritmo: 'Ritmo fora do habitual', foto_data: 'Fotografia de outro dia' };
const motivoDsrTxt = (m) => (MOTIVOS_DSR.find((x) => x[0] === m) || [m, m])[1];
// v259 (23/11/2026, Valdo: "cada tema estar dentro de um cartão… modelo de cascata… separar cada coisa no seu sítio para não ficar
// tudo apinhado"): a Gestão é uma lista de cartões que abrem ao tocar, um de cada vez; o fechado mostra o número do que está à
// espera. O telefone lembra o último aberto (gestaoAberto). Cada papel vê só os cartões a que já tinha acesso.
const GAC = [
  ['eq', '👷 Equipa de campo', 'O que cada técnico e supervisor fez e o que falta', () => souGestorPrincipal(), true],
  ['msg', '✉️ Mensagens', 'Escrever a uma pessoa e ver as respostas', () => enviaMensagens(), true],
  ['sug', '💡 Sugestões e problemas', 'Sugestões da equipa e problemas registados pela app', () => S.perfil?.gere_acessos !== false, true],
  ['acessos', '🔑 Acessos', 'Logins de activistas e outros acessos', () => true, false],
  ['conf', '⚙️ Configurações', () => regaOn() ? 'Rega, coberturas, monitoria e quem viu o painel' : 'Rega (desligada), coberturas e quem viu o painel', () => true, false],
  ['sim', '🎬 Modo simulação', 'Mostrar a app como outra função a vê', () => !!cartaoDemo(), true],
];
function montarAcordeao() {
  const el = $('#gestao-ac'); if (!el) return;
  const vis = GAC.filter((g) => g[3]()), chave = vis.map((g) => g[0]).join(',');
  if (el.dataset.k === chave) return;                       // já está montado para este papel
  const guardado = LS.get('gestaoAberto'), aberto = guardado === undefined || guardado === null ? (vis[0] || [])[0] : guardado;
  el.dataset.k = chave;
  el.innerHTML = vis.map(([k, t, sub, , so1]) => `<details class="gac" data-k="${k}" id="gac-${k}"${k === aberto || window.__TAR_ABERTAS ? ' open' : ''} ontoggle="abrirGac(this)">
    <summary><span class="tt"><span>${t}</span><small>${typeof sub === 'function' ? sub() : sub}</small></span><span class="nb" id="gac-n-${k}"></span>${CHEV}</summary>
    <div class="gac-c${so1 ? ' so1' : ''}" id="gac-c-${k}">${k === 'eq' ? '<div id="gestao-eq"></div>' : k === 'sim' ? '<div id="gestao-demo"></div>' : '<p class="pequeno">A carregar…</p>'}</div></details>`).join('');
}
function abrirGac(el) {
  if (window.__TAR_ABERTAS) return;
  if (!el.open) { if (LS.get('gestaoAberto') === el.dataset.k) LS.set('gestaoAberto', ''); return; }
  LS.set('gestaoAberto', el.dataset.k);
  document.querySelectorAll('#gestao-ac details.gac[open]').forEach((d) => { if (d !== el) d.open = false; });
  if (el.dataset.k === 'eq') desenharEquipaCampo();
  setTimeout(() => { const r = el.getBoundingClientRect(); if (r.top < 0 || r.top > innerHeight * 0.6) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 30);
}
// número no cartão fechado (n = null: sem número; 0: cinzento)
function numGac(k, n) { const b = $('#gac-n-' + k); if (!b) return; b.className = 'nb' + (n ? '' : ' z'); b.textContent = n == null ? '' : num(n); }
async function desenharEquipaCampo() {
  const el = $('#gestao-eq'); if (!el || !souGestorPrincipal()) return;
  const g = LS.get('gestaoEq');
  el.innerHTML = g ? htmlEquipaCampo(g) : '<p>A carregar…</p>';
  if (!navigator.onLine) { if (!g) el.innerHTML = '<div class="msg info">Sem rede. Este painel aparece quando houver rede.</div>'; return; }
  const { data, error } = await sb.rpc('gestao_equipa_campo');
  if (error || !data) { if (!g) el.innerHTML = `<div class="msg erro">${esc(error?.message || 'Sem acesso a este painel.')}</div>`; return; }
  LS.set('gestaoEq', data);
  if ($('#gestao-eq')) $('#gestao-eq').innerHTML = htmlEquipaCampo(data);
}
// estado do fecho do dia: ok (até às 18:00), tarde (depois), pend (hoje, ainda antes das 18:00), nao (não fechou)
function estadoFecho(dia, fecho, hoje, depois) {
  if (fecho) return fecho <= '18:00' ? ['ok', '✅', 'Fechou o dia às', fecho] : ['tarde', '⚠️', 'Fechou o dia depois das 18:00, às', fecho];
  if (dia === hoje && !depois) return ['pend', '⏳', 'Ainda não fechou o dia (pode fechar até às 18:00)', ''];
  return ['nao', '❌', 'Não fechou o dia', ''];
}
const nomesSem = (l) => `<span class="sem-trad">${esc(l.join(', '))}</span>`;
function htmlEquipaCampo(d) {
  const hoje = d.dia, depois = (d.agora || '').slice(11, 16) > '18:00' || hojeISO() > hoje;
  const pessoas = (d.pessoas || []).map((p) => {
    const dh = (p.dias || []).find((x) => x.data === hoje) || null, f = [];
    if (dh && dh.sem_rega.length) f.push([depois ? 'v' : 'a', depois ? 'Equipas sem actividade nem motivo' : 'Equipas ainda sem actividade nem motivo', dh.sem_rega.length,
      `<p class="pequeno">${nomesSem(dh.sem_rega)}</p>`]);
    // v224: um motivo registado depois do próprio dia não podia ser confirmado nesse dia: aparece, mas não conta como falta
    const mFalta = p.motivos.filter((m) => !m.registado || m.registado <= m.data);
    if (p.motivos.length) f.push([mFalta.length ? 'v' : 'a', 'Motivos por confirmar', mFalta.length, p.motivos.map((m) =>
      `<div class="sub"><span class="sem-trad">${esc(m.activista)}</span> · ${fmtData(m.data)} · <span>${esc(motivoDsrTxt(m.motivo))}</span>${m.registado && m.registado > m.data ? ` · <span>registado a</span> ${fmtData(m.registado)} <span>(não conta como falta)</span>` : ''}</div>`).join('')
      + '<p class="pequeno">Desde a versão 224 estes motivos aparecem no «O meu dia» › Motivos de dias anteriores por confirmar.</p>']);
    // v278: com a rega desligada, os avisos ⚠️ das regas antigas aparecem a azul e não contam como coisas por fazer
    if (p.alertas.length) f.push([regaOn() ? 'a' : 'b', regaOn() ? 'Regas com ⚠️ por tratar' : 'Regas antigas com ⚠️ por tratar (não contam)', p.alertas.length, p.alertas.map((a) =>
      `<div class="sub"><span class="sem-trad">${esc(a.activista)}</span> · <b>${esc(a.pr)}</b> · ${fmtData(a.data)} · <span>${esc(TIPO_ALERTA[a.tipo] || a.tipo)}</span>${a.tipo === 'mais_que_base' ? ` (<b>${num(a.plantas)}</b> / <b>${num(a.base)}</b>)` : ''}</div>`).join('')]);
    if (p.medicoes.length) f.push(['a', 'Medições de área por aprovar', p.medicoes.length, p.medicoes.map((m) =>
      `<div class="sub"><span class="sem-trad">${esc(m.produtor || '')}</span> · <b>${esc(m.pr)}</b> · <span class="sem-trad">${esc(m.activista)}</span> · ${fmtDataHora(m.em)}</div>`).join('')]);
    if (p.sem_equipa) f.push(['a', 'Campos sem equipa nas comunidades das suas equipas', p.sem_equipa, '<p class="pequeno">Atribuir na app: Campos › Por atribuir.</p>']);
    if (dh && dh.monitoria && !d.monitoria_pausa) f.push(['v', 'Campos da monitoria por verificar', dh.monitoria, '']);
    if (dh && dh.fora) f.push(['v', 'Regas fora da lista sem motivo', dh.fora, '']);
    const npend = f.reduce((t, x) => t + (x[0] === 'b' ? 0 : x[2]), 0), ef = dh ? estadoFecho(hoje, dh.fecho, hoje, depois) : null;
    return { p, dh, f, npend: npend + (ef && ef[0] === 'nao' ? 1 : 0), ef };
  }).sort((a, b) => b.npend - a.npend || a.p.nome.localeCompare(b.p.nome));
  const fecharam = pessoas.filter((x) => x.dh?.fecho).length, comPend = pessoas.filter((x) => x.npend).length;
  setTimeout(() => numGac('eq', comPend), 0);
  const corCel = { ok: '#2e7d32', tarde: '#b45309', pend: '#9aa19b', nao: '#c62828' };
  return `<div class="cartao"><h2>👷 Equipa de campo</h2>
    <p class="pequeno"><span>O que cada técnico e supervisor fez e o que falta.</span> <span>Só o gestor principal vê este painel.</span></p>
    <div class="sub"><span>Hoje</span> <b>${fmtData(hoje)}</b> · <span>actualizado às</span> <b>${esc((d.agora || '').slice(11, 16))}</b> <button class="chip" onclick="desenharEquipaCampo()">↻ Actualizar</button></div>
    <div class="kpis-eq"><div><b>${fecharam}</b> <span>de</span> <b>${pessoas.length}</b><small>fecharam o dia hoje</small></div><div><b class="${comPend ? 'erro-txt' : ''}">${comPend}</b><small>com coisas por fazer</small></div></div>
    <div class="leg-eq"><span><i style="background:${corCel.ok}"></i>Fechou até às 18:00</span><span><i style="background:${corCel.tarde}"></i>Fechou depois das 18:00</span><span><i style="background:${corCel.nao}"></i>Não fechou</span><span><i style="background:${corCel.pend}"></i>Hoje, ainda pode fechar</span></div>
    ${d.monitoria_pausa ? '<p class="pequeno">⏸ <span>A monitoria está parada: não conta.</span></p>' : ''}</div>
  ${(d.telefones || []).length ? `<div class="cartao" id="eq-tel">${linhaTar('eq-tel', 'Telefones com registos recusados há mais de 1 hora', d.telefones.length, 'a', linhasTelefones(d.telefones) + NOTA_TEL)}</div>` : ''}
  ${pessoas.map(({ p, dh, f, npend, ef }) => {
    const dias = [...(p.dias || [])].sort((a, b) => (a.data < b.data ? -1 : 1));
    const faixa = dias.map((x) => { const e = estadoFecho(x.data, x.fecho, hoje, depois), dw = DIAS_SEM[new Date(x.data + 'T12:00:00').getDay() - 1] || '';
      return `<div class="cel" style="background:${corCel[e[0]]}"><span>${esc(dw)}</span><b>${esc(x.data.slice(8, 10) + '/' + x.data.slice(5, 7))}</b>${x.fecho ? `<small>${esc(x.fecho)}</small>` : ''}</div>`; }).join('');
    const anteriores = dias.filter((x) => x.data !== hoje).reverse().map((x) => { const e = estadoFecho(x.data, x.fecho, hoje, depois);
      return `<div class="item"><div><div class="nome">${DIAS_SEM[new Date(x.data + 'T12:00:00').getDay() - 1] ? `<span>${DIAS_SEM[new Date(x.data + 'T12:00:00').getDay() - 1]}</span> ` : ''}<b>${fmtData(x.data)}</b></div>
        <div class="sub">${e[1]} <span>${e[2]}</span>${e[3] ? ` <b>${esc(e[3])}</b>` : ''}</div>
        ${x.sem_rega.length ? `<div class="sub erro-txt"><span>Sem actividade nem motivo:</span> ${nomesSem(x.sem_rega)}</div>` : ''}
        ${x.chegadas.length ? `<div class="sub"><span>Chegaram depois das</span> <b>${esc(d.hora_chegada)}</b>: <span class="sem-trad">${esc(x.chegadas.map((c) => c.nome + ' ' + c.hora).join(', '))}</span></div>` : ''}
        ${x.monitoria && !d.monitoria_pausa ? `<div class="sub erro-txt"><span>Monitoria por verificar:</span> <b>${x.monitoria}</b></div>` : ''}
        ${x.fora ? `<div class="sub erro-txt"><span>Regas fora da lista sem motivo:</span> <b>${x.fora}</b></div>` : ''}
        ${x.acomp ? `<div class="sub"><span>Acompanhamentos:</span> <b>${x.acomp}</b></div>` : ''}</div></div>`; }).join('');
    const info2 = dh ? [dh.chegadas.length ? `<div class="sub"><span>Chegaram ao 1.º campo depois das</span> <b>${esc(d.hora_chegada)}</b>: <span class="sem-trad">${esc(dh.chegadas.map((c) => c.nome + ' ' + c.hora).join(', '))}</span></div>` : '',
      `<div class="sub"><span>Acompanhamentos hoje:</span> <b>${dh.acomp}</b></div>`].join('') : '';
    return `<div class="cartao eqc" data-p="${esc(p.id)}">
      <div class="eqc-cab"><div><div class="nome sem-trad">${esc(p.nome)}</div><div class="sub"><span>${p.papel === 'supervisor' ? 'Supervisor' : 'Técnico'}</span> · <b>${p.equipas.length}</b> <span>equipas</span></div></div>${npend ? `<span class="nb v">${npend}</span>` : '<span class="nb ok">✓</span>'}</div>
      ${ef ? `<div class="msg ${ef[0] === 'ok' ? 'ok' : ef[0] === 'pend' ? 'info' : 'erro'}">${ef[1]} <span>${ef[2]}</span>${ef[3] ? ` <b>${esc(ef[3])}</b>` : ''}</div>` : '<div class="msg info"><span>Hoje não é dia de trabalho.</span></div>'}
      ${f.length ? `<div class="fi-tit">O que falta</div>${f.map(([cor, t, n, c], i) => linhaTar(`eq-${p.id}-${i}`, t, n, cor, c || '<p class="pequeno">—</p>')).join('')}` : '<p class="ok-txt">✓ Nada por fazer hoje.</p>'}
      ${info2}
      <div class="fi-tit">Fecho do dia nos últimos dias</div><div class="faixa-eq">${faixa}</div>
      ${anteriores ? `<details class="fi-mais"${window.__TAR_ABERTAS ? ' open' : ''}><summary>Ver os dias anteriores</summary>${anteriores}</details>` : ''}
      <details class="fi-mais"><summary>Equipas</summary><p class="pequeno">${nomesSem(p.equipas)}</p></details></div>`;
  }).join('') || '<div class="msg info">Não há técnicos nem supervisores com equipas.</div>'}`;
}
// ---------- gestão (gestor) ----------
async function chamarGestor(corpo) {
  const { data, error } = await sb.functions.invoke('gestor-activistas', { body: corpo });
  if (error) { let m = error.message; try { m = (await error.context.json()).erro || m; } catch {} throw new Error(m); }
  return data;
}
const sugerirUtilizador = (nome) => nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9]/g, '');
async function desenharGestao(msg = '') {
  montarAcordeao();      // v259: cartões em cascata (antes, v223: separadores «Equipa de campo» / «Acessos e configurações»)
  if ($('#gestao-demo')) $('#gestao-demo').innerHTML = cartaoDemo();
  if ($('#gestao-eq')) desenharEquipaCampo();
  if (enviaMensagens()) numGac('msg', msgPorVer().filter((m) => m.resposta_a).length);
  const guardado = LS.get('gestaoListar');
  $('#gestao').innerHTML = msg;
  if (guardado) montarGestao(guardado, msg);
  let d; try { d = await chamarGestor({ accao: 'listar' }); } catch (e) { if (!guardado) $('#gestao').innerHTML = `${msg}<div class="msg erro">${esc(e.message)}</div>`; return; }
  LS.set('gestaoListar', d);
  if (!guardado || JSON.stringify(guardado) !== JSON.stringify(d)) montarGestao(d, msg);
}
async function montarGestao(d, msg = '') {
  const sem = d.activistas.filter((a) => !a.tem_login && a.activo !== false), com = d.activistas.filter((a) => a.tem_login);
  const gere = S.perfil?.gere_acessos !== false;   // false: gestor que não cria acessos nem muda senhas/PIN (15/10/2026)
  montarAcordeao();
  const poe = (k, h) => { const c = $('#gac-c-' + k); if (c) c.innerHTML = h; };
  $('#gestao').innerHTML = msg;
  if (enviaMensagens() && !$('#g-msg')) poe('msg', '<div class="cartao" id="g-msg"><h2>✉️ Mensagens</h2><p class="pequeno">A carregar…</p></div>');
  if (gere && !$('#g-sug')) poe('sug', '<div class="cartao" id="g-sug"><h2>💡 Sugestões e problemas</h2><p class="pequeno">A carregar…</p></div>');
  numGac('acessos', gere ? sem.length : null);
  poe('acessos', `${gere ? `<div class="cartao"><h2>Criar login de activista</h2>
    ${sem.length ? '' : '<div class="msg info">Todos os activistas activos já têm login.</div>'}
    <label>Activista<select id="g-act" ${sem.length ? '' : 'disabled'}><option value="">— Escolha o activista —</option>${sem.map((a) => `<option value="${a.id}" data-u="${sugerirUtilizador(a.nome)}">${esc(a.nome)} — ${esc(a.comunidade_principal || '')}</option>`).join('')}</select></label>
    <label>Utilizador<input id="g-user" autocapitalize="none"></label>
    <label>PIN provisório (6 dígitos)<input id="g-pin" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"></label><p class="pequeno">Ao entrar pela primeira vez, o activista escolhe um PIN só dele.</p>
    <p class="pequeno">Anote o PIN e entregue-o ao activista. A app não volta a mostrá-lo.</p>
    <button class="btn" id="g-criar" disabled>Criar login</button></div>` : '<div class="msg info">Criar acessos e mudar senhas ou PIN é só com o gestor principal.</div>'}
    <div class="cartao"><h2>Activistas com login (${com.length} de ${d.activistas.length})</h2>
    ${com.map((a) => `<div class="item"><div><div class="nome">${esc(a.nome)}</div><div class="sub">utilizador: <b>${esc(a.utilizador || '')}</b></div></div>${gere ? `<button class="chip" onclick="reporPin('${a.id}','${esc(a.nome)}')">Novo PIN</button>` : ''}</div>`).join('') || '<p class="pequeno">Ainda nenhum.</p>'}</div>
    ${gere ? `<div class="cartao"><h2>Outros acessos</h2>
    <p class="pequeno">${Object.entries(FUNCOES).map(([k, f]) => `<b>${f.nome}</b>: ${descFuncao(k)}`).join('<br>')}</p>
    <div id="c-nada"></div>
    <label>Função<select id="c-papel"><option value="">— Escolha a função —</option>${Object.entries(FUNCOES).map(([k, f]) => `<option value="${k}">${f.nome}</option>`).join('')}</select></label>
    <label>Nome<span id="c-nome-caixa"></span></label>
    <label>Utilizador<input id="c-user" autocapitalize="none"></label>
    <label>Senha provisória (8 ou mais caracteres)<input id="c-senha" type="password" autocomplete="new-password"></label><p class="pequeno">Ao entrar pela primeira vez, a pessoa escolhe uma senha só dela.</p>
    <button class="btn" id="c-criar" disabled>Criar acesso</button></div>` : ''}
    <div class="cartao"><h2>Acessos criados (${(d.utilizadores || []).length})</h2>
    ${(d.utilizadores || []).map((c) => `<div class="item"><div><div class="nome">${esc(c.nome)}</div><div class="sub">${esc(FUNCOES[c.papel]?.nome || c.papel)} · utilizador: <b>${esc(c.utilizador || '')}</b></div></div>${gere ? `<button class="chip" onclick="reporSenha('${c.id}','${esc(c.nome)}')">Nova senha</button>` : ''}</div>`).join('') || '<p class="pequeno">Ainda nenhum.</p>'}</div>`);
  poe('conf', `${cartaoRegaOnOff()}${cartaoPltTesteOnOff()}<div class="cartao"><h2>Coberturas (ausências)</h2>
    <p class="pequeno">Quando um técnico ou supervisor está ausente, um colega passa a ver e gerir as equipas dele durante o período indicado.</p>
    <label>Quem cobre<select id="k-quem">${(d.utilizadores || []).filter((u) => u.papel === 'tecnico' || u.papel === 'supervisor').map((u) => `<option value="${u.id}" data-p="${u.papel}" data-n="${esc(u.nome)}">${esc(u.nome)} — ${esc(FUNCOES[u.papel].nome)}</option>`).join('')}</select></label>
    <label>Cobre as equipas de<select id="k-cobre"></select></label>
    <label>Desde<input id="k-desde" type="date" value="${hojeISO()}"></label>
    <label>Até (vazio = até terminar)<input id="k-ate" type="date"></label>
    <button class="btn" id="k-gravar">Gravar cobertura</button>
    <div id="k-lista"><p class="pequeno">A carregar…</p></div></div>
    <div class="cartao" id="g-mon-c"${regaOn() ? '' : ' hidden'}><h2>Monitoria por amostragem</h2>
    <p class="pequeno">Cada técnico e supervisor escolhe o seu dia; na véspera, a partir das 18:00, recebe uma lista de campos regados nesse dia para verificar. Listas diferentes para cada pessoa, campos sorteados.</p>
    <div id="m-pausa"></div>
    <label>Campos no dia de monitoria, por pessoa<input id="m-n" type="number" inputmode="numeric" min="1" max="10"></label>
    <button class="btn sec" id="m-gravar-n">Gravar</button><div id="m-escala"></div></div>
    <div class="cartao"><h2>Quem viu o painel</h2><div id="g-visitas"><p class="pequeno">A carregar…</p></div></div>`);
  desenharVisitas(); desenharCoberturas(d); lerRegaOnOff();
  if (gere) { if (S.sug) desenharSugestoes(); cartaoSugestoes(); }
  if (enviaMensagens()) cartaoMensagensGestao();   // v258
  sb.from('config').select('valor').eq('chave', 'monitoria_campos_escala').maybeSingle().then(({ data }) => { if (data && $('#m-n')) $('#m-n').value = data.valor; });
  sb.rpc('monitoria_escala_ver').then(({ data: e }) => { if (!e || !$('#m-escala')) return;
    if ($('#m-pausa')) $('#m-pausa').innerHTML = e.pausa ? '<div class="msg info">⏸ <b>O sorteio está parado</b> <span>(decisão de 30/10/2026). Ninguém recebe campos novos.</span></div>' : '';
    const por = DIAS_SEM.map((n, i) => [n, (e.pessoas || []).filter((p) => (p.dias || []).includes(i + 1)).map((p) => p.nome.split(' ')[0])]);
    $('#m-escala').innerHTML = `<h3 style="font-size:14px;margin:12px 0 4px">📅 Dias de monitoria escolhidos</h3><p class="pequeno">${e.n_dias === 1 ? `Cada técnico e supervisor escolhe 1 dia (${e.campos} campos).` : `Cada técnico e supervisor escolhe ${e.n_dias} dias (${e.campos} campos em cada um).`} Quem ainda não escolheu não recebe campos.</p>
      ${por.map(([n, q]) => `<div class="item"><div class="nome">${n}</div><div class="sub ${q.length ? '' : 'erro-txt'}"><span class="sem-trad">${q.length ? esc(q.join(', ')) : ''}</span>${q.length ? '' : 'Ninguém ainda'}</div></div>`).join('')}
      ${(e.pessoas || []).some((p) => !p.dias) ? `<p class="pequeno"><span>Ainda não escolheram:</span> <span class="sem-trad">${esc(e.pessoas.filter((p) => !p.dias).map((p) => p.nome).join(', '))}</span></p>` : ''}`; });
  $('#m-gravar-n').onclick = async () => {
    const n = parseInt($('#m-n').value, 10);
    const { error } = await sb.rpc('definir_monitoria_campos', { p_n: n });
    aviso(error ? error.message : `Monitoria: ${n} campos no dia de monitoria, por pessoa.`, error ? 'erro' : 'ok');
  };
  if (!gere) return;
  const comLogin = new Set((d.utilizadores || []).map((u) => u.papel + '|' + u.nome));
  // lista de pessoas por função (tabela pessoas_acesso, vinda do Excel de logins); quem já tem acesso aparece desactivado
  const rp = await sb.from('pessoas_acesso').select('nome,entidade,papel,utilizador').order('nome');
  const pessoas = Array.isArray(rp.data) ? rp.data : [];
  // v141 (29/10/2026, sugestão do Valdo pelo 💡: "desativar a função de acessos quando não tiver nenhum acesso por criar. E deixar
  // sempre predefinido um campo vazio, sem nome"): função e nome começam vazios; as funções sem ninguém por criar ficam desactivadas
  // (com o nº por criar ao lado das outras); o botão só fica activo com um nome escolhido.
  const listaDe = (papel) => {
    let lista = pessoas.filter((x) => x.papel === papel);
    if (['tecnico', 'supervisor'].includes(papel)) {          // técnico/supervisor: o nome tem de ser igual ao da lista de activistas
      const validos = (d.nomes || {})[papel] || [];
      lista = validos.map((n) => lista.find((x) => x.nome === n) || { nome: n, utilizador: null });
    }
    return lista;
  };
  const porCriar = (papel) => listaDe(papel).filter((x) => !comLogin.has(papel + '|' + x.nome)).length;
  let nOutros = 0;
  [...$('#c-papel').options].forEach((o) => { if (!o.value) return; const n = porCriar(o.value); nOutros += n;
    o.disabled = !n; o.textContent = `${FUNCOES[o.value].nome} (${n ? n + ' por criar' : 'todos com acesso'})`; });
  numGac('acessos', sem.length + nOutros);
  if (![...$('#c-papel').options].some((o) => o.value && !o.disabled)) {
    $('#c-nada').innerHTML = '<div class="msg info">Não há acessos por criar: todas as pessoas da lista já têm acesso. Para uma pessoa nova, acrescente-a primeiro à lista do Excel de logins (aba OUTROS_ACESSOS).</div>';
    $('#c-papel').disabled = true;
  }
  const podeCriar = () => { const v = $('#c-nome')?.value; $('#c-criar').disabled = !v || (v === '__outro' && $('#c-nome-outro').value.trim().length < 3); };
  const caixaNome = () => {
    const papel = $('#c-papel').value, fixo = ['tecnico', 'supervisor'].includes(papel);
    if (!papel) { $('#c-nome-caixa').innerHTML = '<select id="c-nome" disabled><option value="">— Escolha primeiro a função —</option></select>'; $('#c-user').value = ''; podeCriar(); return; }
    const lista = listaDe(papel);
    $('#c-nome-caixa').innerHTML = `<select id="c-nome"><option value="">— Escolha o nome —</option>${lista.map((x) => `<option value="${esc(x.nome)}" data-u="${esc((x.utilizador || '').toLowerCase())}" ${comLogin.has(papel + '|' + x.nome) ? 'disabled' : ''}>${esc(x.nome)}${x.entidade ? ' — ' + esc(x.entidade) : ''}${comLogin.has(papel + '|' + x.nome) ? ' (já tem acesso)' : ''}</option>`).join('')}
      ${fixo ? '' : '<option value="__outro">Outra pessoa (escrever o nome)…</option>'}</select><input id="c-nome-outro" placeholder="Nome completo" style="display:none">`;
    const sel = $('#c-nome'), outro = $('#c-nome-outro');
    const sug = () => {
      const o = sel.selectedOptions[0], escrever = sel.value === '__outro';
      outro.style.display = escrever ? '' : 'none';
      $('#c-user').value = !sel.value ? '' : escrever ? sugerirUtilizador(outro.value || ' ') : (o?.dataset.u || sugerirUtilizador(sel.value || ' '));
      podeCriar();
    };
    sel.onchange = sug; outro.oninput = sug; sug();
  };
  const nomeEscolhido = () => ($('#c-nome').value === '__outro' ? $('#c-nome-outro').value : $('#c-nome').value).trim();
  $('#c-papel').onchange = caixaNome; caixaNome();
  $('#c-criar').onclick = async () => {
    const corpo = { accao: 'criar_utilizador', nome: nomeEscolhido(), papel: $('#c-papel').value, utilizador: $('#c-user').value.trim().toLowerCase(), senha: $('#c-senha').value };
    try { const r = await chamarGestor(corpo); desenharGestao(`<div class="msg ok">Acesso criado: ${esc(r.nome)} → utilizador <b>${esc(r.utilizador)}</b>.</div>`); }
    catch (e) { aviso(e.message, 'erro'); }
  };
  const sel = $('#g-act'), user = $('#g-user');
  if (sel) { const pre = () => { user.value = sel.selectedOptions[0]?.dataset.u || ''; $('#g-criar').disabled = !sel.value; }; sel.onchange = pre; pre(); }
  $('#g-criar').onclick = async () => {
    const corpo = { accao: 'criar', activista_id: sel.value, utilizador: user.value.trim().toLowerCase(), pin: $('#g-pin').value.trim() };
    try { const r = await chamarGestor(corpo); desenharGestao(`<div class="msg ok">Login criado: ${esc(r.activista)} → utilizador <b>${esc(r.utilizador)}</b>.</div>`); }
    catch (e) { aviso(e.message, 'erro'); }
  };
}
// ---------- coberturas ----------
async function desenharCoberturas(d) {
  const quem = $('#k-quem'), cobre = $('#k-cobre');
  const opcoes = () => { const o = quem.selectedOptions[0]; if (!o) { cobre.innerHTML = ''; return; }
    cobre.innerHTML = ((d.nomes || {})[o.dataset.p] || []).filter((n) => n !== o.dataset.n).map((n) => `<option>${esc(n)}</option>`).join(''); };
  quem.onchange = opcoes; opcoes();
  $('#k-gravar').onclick = async () => {
    const o = quem.selectedOptions[0]; if (!o || !cobre.value) return aviso('Escolha quem cobre e quem é coberto.', 'erro');
    const linha = { perfil_id: o.value, papel: o.dataset.p, cobre_nome: cobre.value, desde: $('#k-desde').value || hojeISO(), ate: $('#k-ate').value || null };
    const { error } = await sb.from('coberturas').insert(linha);
    if (error) return aviso(error.message, 'erro');
    aviso('Cobertura gravada.', 'ok'); desenharCoberturas(d);
  };
  const { data, error } = await sb.from('coberturas').select('id,perfil_id,papel,cobre_nome,desde,ate').or(`ate.is.null,ate.gte.${hojeISO()}`).order('desde');
  const el = $('#k-lista'); if (!el) return;
  if (error) { el.innerHTML = `<div class="msg erro">${esc(error.message)}</div>`; return; }
  const nome = (id) => ((d.utilizadores || []).find((u) => u.id === id) || {}).nome || '?';
  el.innerHTML = data.length ? data.map((c) => `<div class="item"><div><div class="nome">${esc(nome(c.perfil_id))} cobre ${esc(c.cobre_nome)}</div>
      <div class="sub">${fmtData(c.desde)} → ${c.ate ? fmtData(c.ate) : 'até terminar'}${c.desde > hojeISO() ? ' · ainda não começou' : ''}</div></div>
      <button class="chip" onclick="terminarCobertura('${c.id}','${c.desde}')">${c.desde > hojeISO() ? 'Anular' : 'Terminar hoje'}</button></div>`).join('')
    : '<p class="pequeno">Nenhuma cobertura activa.</p>';
}
async function terminarCobertura(id, desde) {
  const r = desde > hojeISO() ? await sb.from('coberturas').delete().eq('id', id) : await sb.from('coberturas').update({ ate: hojeISO() }).eq('id', id);
  if (r.error) return aviso(r.error.message, 'erro');
  aviso(desde > hojeISO() ? 'Cobertura anulada.' : 'Cobertura termina hoje.', 'ok'); desenharGestao();
}
async function desenharVisitas() {
  const { data, error } = await sb.rpc('visitas_painel_resumo');
  const el = $('#g-visitas'); if (!el) return;
  if (error) { el.innerHTML = `<div class="msg erro">${esc(error.message)}</div>`; return; }
  el.innerHTML = data.length ? `<div style="overflow-x:auto"><table><tr><th>Pessoa</th><th>Última visita</th><th class="n">Visitas (30 dias)</th><th class="n">Total</th></tr>` +
    data.map((v) => `<tr><td>${esc(v.nome)}<div class="pequeno">${esc(FUNCOES[v.papel]?.nome || (v.papel === 'gestor' ? 'Gestor' : v.papel))} · ${esc(v.utilizador || '')}</div></td><td>${new Date(v.ultima_visita).toLocaleString(LOC, { dateStyle: 'short', timeStyle: 'short' })}</td><td class="n">${v.visitas_30_dias}</td><td class="n">${v.visitas_total}</td></tr>`).join('') + '</table></div>' +
    '<p class="pequeno">Conta no máximo uma visita por pessoa a cada 30 minutos.</p>'
    : '<p class="pequeno">Ainda ninguém abriu o painel.</p>';
}
// nova senha / novo PIN num ecrã da app (alguns navegadores não mostram a janela "prompt")
function reporSenha(id, nome) { ecraNovaCredencial('senha', id, nome); }
function reporPin(id, nome) { ecraNovaCredencial('pin', id, nome); }
function ecraNovaCredencial(tipo, id, nome) {
  const pin = tipo === 'pin';
  folha(`<h2>${pin ? 'Novo PIN' : 'Nova senha'}</h2><p>${esc(nome)}</p>
    <label>${pin ? 'PIN provisório (6 dígitos)' : 'Senha provisória (8 ou mais caracteres)'}<input id="n-cred" type="password" ${pin ? 'inputmode="numeric" maxlength="6"' : ''} autocomplete="new-password"></label>
    <button class="chip" type="button" onclick="const i=$('#n-cred');i.type=i.type==='password'?'text':'password';this.textContent=i.type==='password'?'Mostrar':'Esconder'">Mostrar</button>
    <p class="pequeno">${pin ? 'É provisório: ao entrar, a pessoa escolhe um PIN só dela e o senhor deixa de o saber.' : 'É provisória: ao entrar, a pessoa escolhe uma senha só dela e o senhor deixa de a saber.'}</p>
    <button class="btn" id="n-gravar">Gravar</button><button class="btn sec" onclick="fecharFolha()">Cancelar</button>`);
  $('#n-cred').focus();
  $('#n-gravar').onclick = async () => {
    const v = $('#n-cred').value.trim();
    if (pin ? !/^\d{6}$/.test(v) : v.length < 8) return aviso(pin ? 'O PIN tem de ter 6 dígitos.' : 'A senha tem de ter pelo menos 8 caracteres.', 'erro');
    $('#n-gravar').disabled = true;
    try {
      await chamarGestor(pin ? { accao: 'repor_pin', activista_id: id, pin: v } : { accao: 'repor_senha', perfil_id: id, senha: v });
      fecharFolha(); aviso(pin ? `PIN de ${nome} alterado.` : `Senha de ${nome} alterada.`, 'ok');
    } catch (e) { $('#n-gravar').disabled = false; aviso(e.message, 'erro'); }
  };
}

// ---------- navegação e arranque ----------
function aviso(t, tipo = 'info') {
  const el = document.createElement('div'); el.className = 'msg ' + tipo; el.textContent = t;
  Object.assign(el.style, { position: 'fixed', left: '12px', right: '12px', top: '64px', zIndex: 2000, boxShadow: '0 2px 10px rgba(0,0,0,.2)' });
  document.body.appendChild(el); setTimeout(() => el.remove(), 4500);
}
function mudar(e) {
  if ($('#dd-exp')) fecharListaExp();
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.e === e));
  document.querySelectorAll('.ecra').forEach((s) => s.classList.toggle('on', s.id === 'e-' + e));
  if (e === 'mapa') setTimeout(() => { mapa.invalidateSize(); if (S.expEnq) { S.expEnq = false; if (soExpMapa()) desenharMapa(true); } }, 50);   // v309: enquadra a área escolhida nos Campos
  if (e === 'lista') desenharLista();
  if (e === 'hoje') desenharHoje({ auto: true });        // v249: ao passar de separador não repete os pedidos do último minuto
  if (e === 'gestao') desenharGestao();
  if (e === 'painel') { const f = $('#painel-f'); if (!f.src) { f.src = 'painel.html?embutido=1'; _painelEm = Date.now(); }
    else if (Date.now() - _painelEm > 120000) { _painelEm = Date.now(); f.contentWindow?.postMessage('actualizar', location.origin); } }   // v249: no máximo de 2 em 2 min
}
let _painelEm = 0;
// Regas fora da lista sem motivo (v115, 26/10/2026, Valdo: "tem de ter motivo. Obrigatório ter motivo."). O servidor não
// recusa a rega (pode vir de um telefone com a lista antiga, sem rede) mas marca-a "Sem justificação"; a app pede o motivo a
// quem a registou até estar escrito: faixa vermelha por baixo do menu e ecrã sem ✕. Funciona sem rede (fila 'justif').
async function carregarSemMotivo() {
  const r = await sb.rpc('regas_sem_motivo'); if (r.error || !Array.isArray(r.data)) return;
  const pend = new Set(LS.get('filaAlt', []).filter((x) => x.tipo === 'justif').map((x) => x.registo_id));
  LS.set('semMotivo', r.data.filter((x) => !pend.has(x.id))); avisoSemMotivo(true);
}
function avisoSemMotivo(abrir) {
  const L = LS.get('semMotivo', []) || []; let f = $('#sem-motivo');
  if (!L.length) { if (f) f.remove(); return; }
  if (!f) { f = document.createElement('div'); f.id = 'sem-motivo'; f.onclick = () => ecraSemMotivo();
    f.style.cssText = 'background:#c62828;color:#fff;padding:8px 12px;font-size:14px;font-weight:600;cursor:pointer';
    const g = $('#gps-neg'); if (g) g.after(f); else document.body.prepend(f); }
  f.innerHTML = `⚠️ <span>${L.length === 1 ? '1 rega fora da lista sem motivo. Toque aqui para escrever o motivo.' : `${L.length} regas fora da lista sem motivo. Toque aqui para escrever o motivo.`}</span>`;
  if (abrir && !S.semMotivoVisto && !$('#folha').classList.contains('on')) { S.semMotivoVisto = true; ecraSemMotivo(); }
}
function ecraSemMotivo() {
  const L = LS.get('semMotivo', []) || []; if (!L.length) return;
  folha(`<h2>⚠️ <span>Motivo obrigatório</span></h2>
    <p>${L.length === 1 ? 'Esta rega foi feita num campo que não está na sua lista.' : 'Estas regas foram feitas em campos que não estão na sua lista.'} Escreva porque regou ${L.length === 1 ? 'este campo' : 'cada campo'}.</p>
    ${L.map((x, i) => `<div class="cartao" style="margin:8px 0"><b class="sem-trad">${esc(x.produtor || x.area_id)}</b><div class="pequeno"><span class="sem-trad">${esc(x.pr || '')} · ${esc(x.comunidade || '')}</span> · ${fmtData(x.data)}${x.entrada_em ? ' ' + fmtHora(x.entrada_em) : ''}${x.dono ? ` · <span>campo de</span> <span class="sem-trad">${esc(x.dono)}</span>` : ''}</div>
      <label>Porque regou este campo?<textarea id="sm-${i}" rows="2" placeholder="Escreva o motivo"></textarea></label></div>`).join('')}
    <p class="pequeno">Só pode marcar a entrada noutro campo depois de escrever o motivo.</p>
    <button class="btn" onclick="gravarSemMotivo()">Gravar ${L.length === 1 ? 'o motivo' : 'os motivos'}</button>`);
  $('#folha-x').style.display = 'none';                                  // obrigatório: sem ✕
}
function gravarSemMotivo() {
  const L = LS.get('semMotivo', []) || [], m = L.map((x, i) => ($(`#sm-${i}`)?.value || '').trim());
  if (m.some((t) => t.length < 3)) return alert('Escreva o motivo de cada rega.');
  const f = LS.get('filaAlt', []);
  L.forEach((x, i) => f.push({ id: crypto.randomUUID(), tipo: 'justif', registo_id: x.id, motivo: m[i] }));
  LS.set('filaAlt', f); LS.set('semMotivo', []); avisoSemMotivo(false);
  $('#folha-x').style.display = ''; fecharFolha(); actSync(); sincronizar(true); aviso('Obrigado. O motivo foi guardado.', 'ok');
}
// Navegador da Xiaomi (v112, 26/10/2026: Eduardo e Ibraimo, "Script error." e GPS bloqueado): a app só é testada no Chrome.
const navXiaomi = () => /MiuiBrowser|XiaoMi\//i.test(navigator.userAgent);
function avisoNavegador() {
  if (!navXiaomi() || $('#nav-xiaomi')) return;
  const d = document.createElement('div'); d.id = 'nav-xiaomi';
  d.style.cssText = 'background:#b26b00;color:#fff;padding:8px 12px;font-size:14px;font-weight:600';
  d.innerHTML = '⚠️ <span>Está a usar o navegador da Xiaomi. Abra a app no Chrome: neste navegador a localização e a câmara falham.</span>';
  const g = $('#gps-neg'); if (g) g.after(d); else document.body.prepend(d);
}
function mostrarApp() {
  const papel = S.perfil.papel;
  faixaDemo();
  $('#login').style.display = 'none'; $('#app').style.display = 'flex'; avisoNavegador(); avisoSemMotivo(false);
  $('#h-nome').textContent = `${S.perfil.nome}${['activista', 'cliente'].includes(papel) ? '' : ' · ' + (S.perfil.titulo || (papel === 'gestor' ? 'Gestor' : FUNCOES[papel]?.nome || papel))}`;
  $('#h-nome').title = $('#h-nome').textContent;   // v182: a dica mostra o nome completo (o nome já não abre a mudança de senha)
  // v182 (Valdo): tocar no nome já não abre nada; mudar a senha/PIN só pelo ⚙️
  { const c = $('#h-conf'); if (c) c.style.display = ''; }   // v212 (G2): o ⚙ tem a língua, a senha/PIN e o Sair (na simulação: língua e terminar)
  $('#nav-gestao').style.display = papel === 'gestor' ? '' : 'none';
  $('#nav-painel').style.display = VER_PAINEL.includes(papel) ? '' : 'none';
  const opPl = document.querySelector('#f-sit option[value="plantas"]'); if (opPl) opPl.hidden = !PODE_COORD.includes(papel);
  document.querySelectorAll('#f-sit .op-coord').forEach((o) => { o.hidden = !PODE_COORD.includes(papel); });
  { const o = document.querySelector('#f-sit option[value="morb"]'); if (o) o.hidden = !VER_MORB.includes(papel); }
  document.querySelectorAll('.leg-morb').forEach((x) => { x.style.display = VER_MORB.includes(papel) ? '' : 'none'; });
  const cliente = papel === 'cliente';                     // cliente: Mapa, Campos e Painel, só para ver (15/10/2026, Valdo)
  document.querySelectorAll('#nav button').forEach((b) => { if (b.dataset.e === 'hoje') b.style.display = cliente ? 'none' : ''; });
  $('#h-sync').style.display = cliente ? 'none' : '';
  // desde 18/10/2026 (Valdo) o servidor só manda ao activista os seus campos: o filtro "As minhas / Todas" deixa de ter sentido
  const lp = ['supervisor', 'tecnico'].includes(papel);
  S.filtro = lp ? LS.get('filtroSup', 'meus') : 'todas';
  S.resumo = LS.get('resumoLista', '') || ''; S.resumoCam = [];   // v240
  $('#f-ambito').value = S.filtro; $('#f-ambito').style.display = lp ? '' : 'none';
  S.projVer = 'rega'; { const c = $('#f-proj-c'); if (c) c.style.display = verProj() ? '' : 'none'; if ($('#f-proj')) $('#f-proj').value = 'rega'; }   // v268
  $('#leg-teste').style.display = (PODE_REGAR.includes(papel) && papel !== 'activista') || VER_TESTES_EQ.includes(papel) ? '' : 'none';
  const opTq = document.querySelector('#f-sit option[value="testeq"]'); if (opTq) opTq.hidden = !VER_TESTES_EQ.includes(papel);
  const opT = document.querySelector('#f-sit option[value="teste"]'); if (opT) opT.hidden = !(PODE_REGAR.includes(papel) && papel !== 'activista');
  const tOpt = document.querySelector('#f-sit option[value="teste"]'); if (tOpt) tOpt.hidden = papel === 'activista';
  const coms = [...new Set(S.areas.map((a) => a.comunidade))].sort();
  if (!souActivista()) {                                  // filtro por activista (supervisor, técnico, gestor…)
    const comCampos = new Set(S.areas.map((a) => a.activista_id).filter(Boolean));
    const acts = S.activistas.filter((t) => comCampos.has(t.id)).sort((x, y) => x.nome.localeCompare(y.nome));
    $('#f-act').innerHTML = '<option value="">Todos os activistas</option>' + acts.map((t) => `<option value="${t.id}">${esc(t.nome)}</option>`).join('') + '<option value="__sem">(sem activista)</option>';
    $('#f-act').style.display = '';
  }
  $('#f-com').innerHTML = '<option value="">Todas as comunidades</option>' + coms.map((c) => `<option value="${esc(c)}">${esc(c)}</option>` +
    zonasDe(c).map((z) => `<option value="${esc(c)}|${esc(z)}">&nbsp;&nbsp;${esc(c)} › ${esc(z)}</option>`).join('') +
    (zonasDe(c).length ? `<option value="${esc(c)}|">&nbsp;&nbsp;${esc(c)} › zona por definir</option>` : '')).join('');
  if (!mapa) iniciarMapa();
  mostrarModo();
  desenharMapa(true); desenharLista(); actSync();
  const emCurso = LS.get('emCurso');
  if (cliente) { mudar('painel'); return; }
  if (souOficial()) { mudar('hoje'); return; }           // oficial de M&E: abre nas recontagens
  if (emCurso) abrirFicha(emCurso.area_id, '<div class="msg info">Tem uma rega em curso.</div>');
  else if (souActivista() && S.perfil.activista_id && !jornadaHoje()) ecraJornada();
}
// formulário que estava aberto quando o telefone fechou a app (ex.: ao abrir a câmara) volta a abrir
function retomarRascunhos() {
  recuperarRasto();
  try {
    const rd = rascLer('rascMedir');
    if (rd && rd.a_andar && rd.perfil === S.perfil?.id && rd.pts?.length && areaMedir(rd.area_id)) return ecraMedir(rd.area_id, rd);
    const rx = rascLer('rascExp');                         // v311: avaliação da área de expansão (câmara)
    if (rx && rx.camara && rx.perfil === S.perfil?.id && (S.expansao || []).some((e) => e.id === rx.eid)) return ecraRegExp(rx.eid, rx);
    const rev = rascLer('rascEvid');                        // v329: trabalho na área de expansão (câmara)
    if (rev && rev.camara && rev.perfil === S.perfil?.id && (S.expansao || []).some((e) => e.id === rev.eid)) return ecraEvidExp(rev.eid, rev);
    const rm = rascLer('rascMon');
    if (rm && rm.perfil === S.perfil?.id && (S.mon || []).some((x) => x.amostra_id === rm.amostraId)) return ecraMonitoria(rm.amostraId, rm);
    const rf = rascLer('rascFotoRega'), ec = LS.get('emCurso');
    if (rf && rf.camara && rf.perfil === S.perfil?.id && ec && S.areas.some((x) => x.id === ec.area_id)) {
      if (rf.tipo === 'saida') { ecraSaida(); $('#folha-c').insertAdjacentHTML('afterbegin', AVISO_CAMARA); return; }
      return ecraFotoRega(rf.tipo, '', rf);
    }
    const rt = rascLer('rascAct'), xa = actCurso();
    if (rt && rt.camara && rt.perfil === S.perfil?.id && xa && S.areas.some((x) => x.id === xa.area_id)) return rt.tipo === 'saida' ? ecraFimAct('', rt) : ecraFotoAct(rt.tipo, '', rt);
    const rp = rascLer('rascPlt'), xp = pltCurso();   // v300
    if (rp && rp.camara && rp.perfil === S.perfil?.id && xp && S.areas.some((x) => x.id === xp.area_id)) return rp.tipo === 'saida' ? ecraFimPlt('', rp) : ecraFotoPlt(rp.tipo, '', rp);
    const ru = rascLer('rascMudas');
    if (ru && ru.camara && ru.perfil === S.perfil?.id && S.areas.some((x) => x.id === ru.area)) return ecraMudas(ru.area, '', ru);
    const rb = rascLer('rascMorb');
    if (rb && rb.camara && rb.perfil === S.perfil?.id && S.areas.some((x) => x.id === rb.area)) return ecraMorbidas(rb.area, rb);
    const ra = rascLer('rascAcomp');
    if (ra && ra.camara && ra.perfil === S.perfil?.id && S.areas.some((x) => x.id === ra.area)) return ecraAcompanhar(ra.area, ra);
    const rq = rascLer('rascQueim');
    if (rq && rq.camara && rq.perfil === S.perfil?.id && S.areas.some((x) => x.id === rq.area)) return ecraQueimada(rq.area, rq);
    const rv = rascLer('rascVara');
    if (rv && rv.camara && rv.perfil === S.perfil?.id) { mudar('mapa'); return ecraVara(rv); }
    const rk = rascLer('rascCoq');
    if (rk && rk.camara && rk.perfil === S.perfil?.id && escreveCoq()) { mudar('mapa'); return ecraCoq(rk); }
    const rr = rascLer('rascRec');
    if (rr && rr.camara && rr.perfil === S.perfil?.id && recontagens().some((x) => x.id === rr.rid)) return ecraRecontar(rr.rid, rr);
    const rc = rascLer('rascChuva');
    if (CHUVA_APP && rc && rc.perfil === S.perfil?.id && (rc.camara || rc.mm !== '')) { mudar('hoje'); return ecraChuva(rc); }
  } catch {}
}
// ---------- modo apresentação (v124, 28/10/2026, Valdo) ----------
// O gestor mostra o que cada função vê, com dados de exemplo. Tudo é respondido no próprio telefone (demo.js): nada chega ao servidor
// e a sessão verdadeira do gestor fica como estava.
const DEMO_FUNCOES = [
  ['activista', 'Activista', 'Os seus campos, a ronda, registar a rega (entrada, 3 fotografias, saída), chuva e dias sem rega.'],
  ['tecnico', 'Técnico', 'Campos das suas equipas, Hoje com as equipas, monitoria por amostragem, pedir recontagens, painel.'],
  ['supervisor', 'Supervisor', 'O mesmo que o técnico, para todas as equipas que supervisiona; atribuir campos.'],
  ['oficial_me', 'Oficial de M&E', 'Só as recontagens que lhe foram encaminhadas: contar, fotografias e declaração.'],
  ['me', 'M&E', 'Encaminhar recontagens aos oficiais e validá-las; ver tudo; painel.'],
  ['director', 'Director', 'Vê todos os campos, a rega do dia, os percursos e o painel; não regista.'],
  ['cliente', 'Cliente / administração', 'Mapa, fichas dos campos (só leitura) e painel.'],
  ['gestor', 'Gestor', 'Tudo o que o gestor vê, com dados de exemplo: Gestão (sugestões: aprovar ou recusar), painel.'],   // v156
];
const nomeFuncaoDemo = (p) => (DEMO_FUNCOES.find((f) => f[0] === p) || [p, p])[1];
function cartaoDemo() {
  if (S.perfil?.papel !== 'gestor' || window.DEMO) return '';
  return `<div class="cartao" style="border-left:4px solid #6a1b9a"><h2>🎬 Modo simulação</h2>
    <p class="pequeno">Para mostrar a app a outras pessoas: escolha uma função e a app passa a mostrar o que essa pessoa vê. Começa do zero: só há campos, equipas e pessoas de exemplo, sem nada registado. O que fizer numa função aparece nas outras. Nada do que fizer é gravado no servidor (nem as sugestões 💡). Os campos de exemplo ficam em Palma; na ficha de cada campo, «🎬 Pôr-me neste campo» leva-o até lá.</p>
    ${DEMO_FUNCOES.map(([k, n, d]) => `<div class="item" onclick="entrarDemo('${k}')"><div><div class="nome">Ver como ${n}</div><div class="sub">${d}</div></div></div>`).join('')}</div>`;
}
function entrarDemo(papel) {
  const ant = window.DEMO;                                // v150: os campos de exemplo ficam sempre em Palma (não usa a posição de quem apresenta)
  const cfg = { papel, lat: ant ? ant.lat : -10.7353, lon: ant ? ant.lon : 40.4684, desde: ant ? ant.desde : new Date().toISOString() };
  try { sessionStorage.setItem('rega.demo', JSON.stringify(cfg)); } catch { return aviso('Este navegador não deixa abrir o modo simulação.', 'erro'); }
  if (ant) ant.limparTelefone();                          // outra função: começa limpa no telefone; a base de exemplo continua (o que se fez noutra função aparece)
  location.reload();
}
function faixaDemo() {
  const f = $('#demo-faixa'); if (!f) return;
  if (!window.DEMO) { f.style.display = 'none'; return; }
  f.style.display = 'flex';
  const hs = horaSimulada();
  f.innerHTML = `<span style="flex:1">🎬 <b>Simulação</b> · ${esc(nomeFuncaoDemo(DEMO.papel))}<br><span id="demo-hora" style="font-size:12px">🕘 ${hs || horaMinMaputo()} · <span>${hs ? 'hora simulada' : 'hora real do relógio'}</span></span></span><button onclick="ecraDemo()">Mudar</button><button onclick="DEMO.terminar()">Terminar</button>`;
  if (!hs && !S.demoRelogio) S.demoRelogio = setInterval(() => { const e = $('#demo-hora'); if (e) e.innerHTML = `🕘 ${horaMinMaputo()} · <span>hora real do relógio</span>`; }, 20000);
}
function ecraDemo() {
  folha(`<h2>🎬 Modo simulação</h2><p class="pequeno">Está a ver a app como ${esc(nomeFuncaoDemo(DEMO.papel))}. Nada é gravado no servidor.</p>
    <p class="pequeno">${DEMO.modo === 'exemplos' ? 'Com exemplos: já há regas, queimadas, recontagens e outros registos de exemplo.' : 'Do zero: só há campos, equipas e pessoas de exemplo. Tudo o que aparece registado foi feito por si nesta simulação.'}</p><p class="pequeno">O GPS não é verificado: a app faz de conta que está nos campos de exemplo, em Palma.</p><p class="pequeno">Na ficha de cada campo, «🎬 Pôr-me neste campo» leva-o até lá. Ao medir a área, o GPS anda sozinho à volta do campo.</p>
    <h3>Ver como outra função</h3>
    ${DEMO_FUNCOES.filter(([k]) => k !== DEMO.papel).map(([k, n, d]) => `<div class="item" onclick="entrarDemo('${k}')"><div><div class="nome">${n}</div><div class="sub">${d}</div></div></div>`).join('')}
    <p class="pequeno">O que fizer numa função aparece nas outras (por exemplo: o oficial conta, o M&E valida).</p>
    <p class="pequeno">As sugestões (💡) feitas na simulação ficam só na simulação (não chegam à Gestão verdadeira).</p>
    <button class="btn sec" onclick="if (confirm('Apagar tudo o que fez na simulação e começar do zero (sem exemplos)?')) DEMO.recomecar('zero')">🧹 Começar do zero (sem exemplos)</button>
    <button class="btn sec" onclick="if (confirm('Apagar o que fez na simulação e voltar aos dados de exemplo?')) DEMO.recomecar('exemplos')">Recomeçar com exemplos</button>
    <button class="btn" onclick="DEMO.terminar()">Terminar a simulação</button>`);
}
// sessão do Supabase guardada no telefone (sem pedir nada à rede)
function sessaoGuardada() {
  try { const s = JSON.parse(localStorage.getItem(`sb-${new URL(CFG.url).hostname.split('.')[0]}-auth-token`) || 'null'); return s && s.user ? s : null; }
  catch { return null; }
}
document.addEventListener('DOMContentLoaded', async () => {
  document.querySelectorAll('#login [data-m]').forEach((b) => { b.onclick = () => modoEntrada(b.dataset.m); });
  ['input', 'focus', 'blur'].forEach((ev) => $('#l-pin').addEventListener(ev, pinCaixas));
  $('#l-mostrar').onclick = () => { const i = $('#l-senha'); i.type = i.type === 'password' ? 'text' : 'password'; $('#l-mostrar').textContent = i.type === 'password' ? 'Mostrar' : 'Esconder'; };
  modoEntrada();
  $('#nav').onclick = (e) => { const b = e.target.closest('button[data-e]'); if (b) mudar(b.dataset.e); };
  $('#h-sync').onclick = () => (recusados().length ? ecraPorEnviar() : sincronizar());
  $('#folha-x').onclick = fecharFolha;
  $('#b-rodar').onclick = alternarRodar; botaoRodar();
  ligarFerramentas();
  $('#b-regua').onclick = alternarRegua;
  $('#b-trilho').onclick = gravarTrilho;
  { const b = $('#b-morb'); if (b) b.onclick = () => alternarMorb(); }
  { const b = $('#b-proj'); if (b) b.onclick = ecraProjVer; const f = $('#f-proj'); if (f) f.onchange = () => setProj(f.value); }
  $('#b-coq').onclick = abrirCoq; $('#cq-marcar').onclick = marcarCoq; $('#cq-fechar').onclick = fecharCoq; $('#cq-desf').onclick = apagarUltimoCoq; $('#cq-csv').onclick = descarregarCoq;
  $('#b-perc').onclick = ecraPercursos; $('#pc-fechar').onclick = fecharPercurso;
  setInterval(() => { if (navigator.onLine && percursoPorEnviar()) sincronizar(true); }, 5 * 60 * 1000);
  $('#rg-fechar').onclick = fecharRegua;
  $('#rg-desf').onclick = () => { if (S.regua?.length) { S.regua.pop(); desenharRegua(); } };
  $('#rg-limpar').onclick = () => { if (S.regua) { S.regua = []; desenharRegua(); } };
  $('#rg-eu').onclick = () => { if (!S.pos) return aviso('Ainda sem posição do GPS. Espere uns segundos.'); pontoRegua([...S.pos], 'Eu'); };
  $('#b-centrar').onclick = () => { S.seguirCentro = true; if (S.pos) mapa.setView(S.pos, 16); else lerGPS().then(() => mapa.setView(S.pos, 16)).catch((e) => aviso(e.message, 'erro')); };
  $('#b-filtro').onclick = () => { S.filtro = S.filtro === 'meus' ? 'todas' : 'meus'; LS.set('filtroSup', S.filtro); $('#f-ambito').value = S.filtro; desenharMapa(true); desenharLista(); };
  ['#f-com', '#f-sit'].forEach((s) => $(s).onchange = desenharLista);
  $('#f-ambito').onchange = () => { S.filtro = $('#f-ambito').value; LS.set('filtroSup', S.filtro); desenharLista(); desenharMapa(true); };
  $('#f-act').onchange = () => { desenharLista(); desenharMapa(true); };
  $('#f-txt').oninput = desenharLista;
  $('#lista').onclick = (e) => {
    const b = e.target.closest('button[data-acc]');
    if (b) { if (b.dataset.acc === 'confirmar') confirmarProposta(b.dataset.id); else ecraAtribuir(b.dataset.id); return; }
    const it = e.target.closest('.item'); if (it) { if (it.dataset.mid) abrirFichaManut(it.dataset.mid); else if (S.selRet) marcarRetirar(it.dataset.id); else abrirFicha(it.dataset.id); }
  };
  window.addEventListener('online', () => sincronizar(true));
  window.addEventListener('offline', actSync);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  // v275: o service worker avisa quando chega uma mensagem (push); com a app aberta, toca o som e mostra-a
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (ev) => {
    if (ev.data?.tipo !== 'mensagem' || !S.perfil) return;
    carregarMensagens().then(() => avisoMensagens(0, !ev.data.abrir)).catch(() => {});
  });
  document.addEventListener('pointerdown', desbloquearSom, { capture: true, passive: true });

  // Sem rede e com a sessão expirada, getSession() fica ~30 s a tentar renovar o token e o ecrã fica branco
  // (Nuro, 14/10/2026). Espera no máximo 1,5 s (8 s com rede) e, se não responder, usa a sessão guardada no telefone;
  // o token renova-se sozinho quando houver rede.
  const pedidoSessao = sb.auth.getSession().then((r) => r.data.session).catch(() => null);
  // v155 (30/10/2026, Valdo: "a app está lenta a carregar"): com sessão e dados no telefone abre logo, sem esperar pela
  // renovação da sessão (podia levar até 8 s com rede fraca); o servidor actualiza por trás.
  const guardada = sessaoGuardada();
  if (guardada && carregarDoTelefone() && S.perfil) {
    S.user = guardada.user; mostrarApp(); retomarRascunhos();
    pedidoSessao.then((s) => {
      if (s) S.user = s.user;
      else if (!sessaoGuardada()) { location.reload(); return; }   // a sessão deixou de valer: volta ao ecrã de entrada
      if (navigator.onLine) carregarTudo().then(() => { if ($('#e-hoje').classList.contains('on')) desenharHoje({ auto: true }); }).catch(() => {}).finally(() => sincronizar(true));
    });
    return;
  }
  let session = await Promise.race([pedidoSessao, new Promise((ok) => setTimeout(() => ok(undefined), navigator.onLine ? 8000 : 1500))]);
  if (session === undefined) session = sessaoGuardada();
  if (session) {
    S.user = session.user;
    const temLocal = carregarDoTelefone();
    if (temLocal && S.perfil) {                           // abre logo com os dados do telefone; o servidor actualiza por trás
      mostrarApp(); retomarRascunhos();
      if (navigator.onLine) carregarTudo().then(() => { if ($('#e-hoje').classList.contains('on')) desenharHoje({ auto: true }); }).catch(() => {}).finally(() => sincronizar(true));
      return;
    }
    if (navigator.onLine) { try { await carregarTudo(); } catch (e) { if (!temLocal) { $('#login').style.display = 'block'; msgEntrada(`<div class="msg erro">${esc(e.message)}</div>`); return; } } }
    if (S.perfil) { mostrarApp(); retomarRascunhos(); sincronizar(true); return; }
  }
  $('#login').style.display = 'block';
});
