-- v301 (01/12/2026, Valdo: «O plantio vai começar em Fevereiro, mas eu queria que o módulo já estivesse ligado para teste»)
-- 1. Plantio em teste (config plantio_teste = true): técnico, supervisor e gestor registam as 4 etapas e a chegada das mudas em
--    qualquer campo que vêem, como teste (teste = true). Os registos de teste não contam em lado nenhum (O meu dia, fecho do dia,
--    painel «Equipa de campo», cumprimento, relatório); vêem-se na ficha do campo e no painel do plantio («Ver os registos de teste»).
-- 2. O plantio real (campos da campanha do plantio) passa a contar como actividade do dia, como a cava-roda e o mulching.
-- 3. Painel do plantio (painel_plantio).
-- Só acrescenta; as funções existentes são alteradas por substituição exacta de texto (falha se o texto não for encontrado).

insert into public.config (chave, valor) values ('plantio_teste', 'true'::jsonb) on conflict (chave) do nothing;

alter table public.plantio_registos add column if not exists teste boolean not null default false;
alter table public.plantio_mudas add column if not exists teste boolean not null default false;

create or replace function privado.plantio_teste_on() returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((select (c.valor #>> '{}')::boolean from public.config c where c.chave = 'plantio_teste'), false)
$$;
revoke all on function privado.plantio_teste_on() from public, anon, authenticated;

-- conta de testes: deixa passar os registos de teste do plantio
create or replace function privado.guarda_so_teste() returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if not privado.so_teste() then return coalesce(new, old); end if;
  if tg_op <> 'DELETE' then
    if tg_table_name in ('registos_rega', 'jornadas', 'chuva', 'percursos', 'acompanhamentos', 'plantio_registos', 'plantio_mudas') then
      if (to_jsonb(new) ->> 'teste')::boolean then return new; end if;
    elsif tg_table_name = 'constrangimentos' and tg_op = 'INSERT' then
      if exists (select 1 from public.registos_rega r where r.id::text = (to_jsonb(new) ->> 'registo_id') and r.teste) then return new; end if;
    end if;
  end if;
  raise exception 'Conta de testes: esta acção não é gravada (só regas, chuva, percursos, acompanhamentos e plantio de teste).';
end $function$;

-- quem pode registar em teste: técnico, supervisor e gestor que vêem o campo (qualquer campanha), com o teste ligado
create or replace function privado.plantio_quem_teste(p_area text) returns text language plpgsql stable security definer set search_path to '' as $$
declare a record; v_papel text := privado.meu_papel();
begin
  if not privado.plantio_teste_on() then raise exception 'O plantio já não está em teste'; end if;
  select ar.id, ar.activista_id, ar.comunidade into a from public.areas ar where ar.id = p_area;
  if a.id is null then raise exception 'Campo não encontrado'; end if;
  if v_papel not in ('tecnico', 'supervisor', 'gestor') then raise exception 'sem acesso'; end if;
  if not privado.le_area(a.activista_id, a.comunidade) then raise exception 'sem acesso'; end if;
  return v_papel;
end $$;
revoke all on function privado.plantio_quem_teste(text) from public, anon, authenticated;

create or replace function public.gravar_plantio(p jsonb) returns json language plpgsql security definer set search_path to '' as $$
declare
  v_id uuid := (p->>'id')::uuid; v_area text := p->>'area_id'; v_act uuid := nullif(p->>'activista_id', '')::uuid;
  v_et text := p->>'etapa'; v_ent timestamptz := (p->>'entrada_em')::timestamptz; v_sai timestamptz := (p->>'saida_em')::timestamptz;
  v_q int := nullif(p->>'quantidade', '')::int; v_pess int := nullif(p->>'pessoas', '')::int;
  v_mtec text := nullif(trim(coalesce(p->>'motivo_tecnico', '')), ''); v_apoio uuid := nullif(p->>'apoio_id', '')::uuid;
  v_teste boolean := coalesce((p->>'teste')::boolean, false);
  v_hoje date := (now() at time zone 'Africa/Maputo')::date; v_d date; v_papel text; v_doses jsonb; v_ins jsonb;
begin
  if v_id is null or v_area is null or v_ent is null or v_sai is null or v_et is null then raise exception 'Dados em falta'; end if;
  if exists (select 1 from public.plantio_registos x where x.id = v_id) then return json_build_object('id', v_id, 'ja', true); end if;
  if v_et not in ('demarcacao', 'abertura', 'preparacao', 'plantio') then raise exception 'Escolha a etapa'; end if;
  v_d := (v_ent at time zone 'Africa/Maputo')::date;
  if v_teste then
    v_papel := privado.plantio_quem_teste(v_area); v_act := null; v_mtec := null; v_apoio := null;
  else
    v_papel := privado.plantio_quem(v_area, v_act, v_mtec, v_apoio, v_d);
    if not privado.pode_comecar(v_act, v_ent) then raise exception 'Depois da hora limite só se começa o trabalho com horas extras activadas pelo técnico, pelo supervisor ou pelo gestor'; end if;
  end if;
  if v_d < v_hoje - 7 or v_d > v_hoje + 1 then raise exception 'Data inválida'; end if;
  if v_sai < v_ent then raise exception 'O fim é antes do início'; end if;
  if coalesce(p->>'foto_entrada', '') = '' or coalesce(p->>'foto_durante', '') = '' or coalesce(p->>'foto_saida', '') = '' then raise exception 'Faltam fotografias'; end if;
  if v_q is null or v_q < 1 or v_q > 20000 then raise exception 'Escreva a quantidade feita'; end if;
  if v_pess is not null and (v_pess < 1 or v_pess > 30) then raise exception 'Número de pessoas inválido'; end if;
  for k in 0..1 loop
    if (p->>(case k when 0 then 'entrada_lat' else 'saida_lat' end)) is not null
       and (((p->>(case k when 0 then 'entrada_lat' else 'saida_lat' end))::double precision not between -12 and -9)
         or ((p->>(case k when 0 then 'entrada_lon' else 'saida_lon' end))::double precision not between 39 and 41.5))
      then raise exception 'Ponto fora da zona'; end if;
  end loop;
  if v_et = 'preparacao' then
    select c.valor into v_doses from public.config c where c.chave = 'plantio_doses';
    v_ins := json_build_object('calcario_kg', round((v_q * (v_doses->>'calcario')::numeric), 2), 'superfosfato_kg', round((v_q * (v_doses->>'superfosfato')::numeric), 2),
      'hidrogel_kg', round((v_q * (v_doses->>'hidrogel')::numeric), 3), 'doses', v_doses)::jsonb;
  end if;
  insert into public.plantio_registos (id, area_id, activista_id, etapa, data, entrada_em, entrada_lat, entrada_lon, entrada_precisao_m, entrada_dist_m,
    saida_em, saida_lat, saida_lon, saida_precisao_m, saida_dist_m, pessoas, quantidade, insumos, foto_entrada, foto_durante, foto_saida, observacao,
    motivo_tecnico, apoio_id, user_id, papel, teste)
  values (v_id, v_area, v_act, v_et, v_d, v_ent, (p->>'entrada_lat')::double precision, (p->>'entrada_lon')::double precision, (p->>'entrada_precisao_m')::int, (p->>'entrada_dist_m')::int,
    v_sai, (p->>'saida_lat')::double precision, (p->>'saida_lon')::double precision, (p->>'saida_precisao_m')::int, (p->>'saida_dist_m')::int,
    v_pess, v_q, v_ins, p->>'foto_entrada', p->>'foto_durante', p->>'foto_saida', nullif(trim(coalesce(p->>'observacao', '')), ''),
    case when v_papel = 'activista' or v_act is null then null else v_mtec end, v_apoio, auth.uid(), v_papel, v_teste);
  if not v_teste and v_act is not null and v_papel <> 'activista' and not exists (select 1 from public.jornadas j where j.activista_id = v_act and j.data = v_d and not j.teste) then
    insert into public.jornadas (id, activista_id, data, pessoas, inicio_em, teste) values (gen_random_uuid(), v_act, v_d, coalesce(v_pess, 1), v_ent, false);
  end if;
  return json_build_object('id', v_id, 'insumos', v_ins, 'teste', v_teste);
end $$;

create or replace function public.gravar_mudas(p jsonb) returns json language plpgsql security definer set search_path to '' as $$
declare
  v_id uuid := (p->>'id')::uuid; v_area text := p->>'area_id'; v_act uuid := nullif(p->>'activista_id', '')::uuid;
  v_em timestamptz := (p->>'chegada_em')::timestamptz; v_m int := nullif(p->>'mudas', '')::int; v_tr text := p->>'transporte';
  v_vei text := nullif(trim(coalesce(p->>'veiculo', '')), ''); v_mtec text := nullif(trim(coalesce(p->>'motivo_tecnico', '')), '');
  v_teste boolean := coalesce((p->>'teste')::boolean, false);
  v_hoje date := (now() at time zone 'Africa/Maputo')::date; v_d date; v_papel text;
begin
  if v_id is null or v_area is null or v_em is null then raise exception 'Dados em falta'; end if;
  if exists (select 1 from public.plantio_mudas x where x.id = v_id) then return json_build_object('id', v_id, 'ja', true); end if;
  v_d := (v_em at time zone 'Africa/Maputo')::date;
  if v_teste then v_papel := privado.plantio_quem_teste(v_area); v_act := null;
  else v_papel := privado.plantio_quem(v_area, v_act, v_mtec, nullif(p->>'apoio_id', '')::uuid, v_d); end if;
  if v_d < v_hoje - 7 or v_d > v_hoje + 1 then raise exception 'Data inválida'; end if;
  if v_m is null or v_m < 1 or v_m > 20000 then raise exception 'Escreva quantas mudas chegaram'; end if;
  if v_tr is null or v_tr not in ('tuktuk', 'camiao', 'tractor') then raise exception 'Escolha o transporte'; end if;
  if v_tr = 'tuktuk' and v_vei is null then raise exception 'Escolha o tuk-tuk'; end if;
  if coalesce(p->>'foto_path', '') = '' then raise exception 'Falta a fotografia'; end if;
  if (p->>'lat') is not null and (((p->>'lat')::double precision not between -12 and -9) or ((p->>'lon')::double precision not between 39 and 41.5)) then raise exception 'Ponto fora da zona'; end if;
  insert into public.plantio_mudas (id, area_id, activista_id, data, chegada_em, mudas, transporte, veiculo, foto_path, lat, lon, precisao_m, dist_m, observacao, user_id, papel, teste)
  values (v_id, v_area, v_act, v_d, v_em, v_m, v_tr, v_vei, p->>'foto_path', (p->>'lat')::double precision, (p->>'lon')::double precision,
    (p->>'precisao_m')::int, (p->>'dist_m')::int, nullif(trim(coalesce(p->>'observacao', '')), ''), auth.uid(), v_papel, v_teste);
  return json_build_object('id', v_id, 'teste', v_teste);
end $$;

-- totais por campo: só registos reais (os de teste vão em plantio_campos_teste)
create or replace function public.plantio_campos() returns json language sql stable security definer set search_path to '' as $$
  select coalesce(json_agg(json_build_object('area_id', t.area_id, 'demarcacao', t.dm, 'abertura', t.ab, 'preparacao', t.pp, 'plantio', t.pl, 'mudas', t.mu, 'ultima', t.ult)), '[]'::json)
  from (select ar.id area_id,
      coalesce(sum(r.quantidade) filter (where r.etapa = 'demarcacao'), 0) dm, coalesce(sum(r.quantidade) filter (where r.etapa = 'abertura'), 0) ab,
      coalesce(sum(r.quantidade) filter (where r.etapa = 'preparacao'), 0) pp, coalesce(sum(r.quantidade) filter (where r.etapa = 'plantio'), 0) pl,
      (select coalesce(sum(m.mudas), 0) from public.plantio_mudas m where m.area_id = ar.id and not m.removido and not m.teste) mu, max(r.saida_em) ult
    from public.areas ar left join public.plantio_registos r on r.area_id = ar.id and not r.removido and not r.teste
    where ar.campanha = privado.campanha_plantio() and ar.activa and privado.le_area(ar.activista_id, ar.comunidade)
    group by ar.id) t
  where t.dm + t.ab + t.pp + t.pl + t.mu > 0
$$;

create or replace function public.plantio_campos_teste() returns json language sql stable security definer set search_path to '' as $$
  select coalesce(json_agg(json_build_object('area_id', t.area_id, 'demarcacao', t.dm, 'abertura', t.ab, 'preparacao', t.pp, 'plantio', t.pl, 'mudas', t.mu)), '[]'::json)
  from (select ar.id area_id,
      coalesce((select sum(r.quantidade) from public.plantio_registos r where r.area_id = ar.id and r.teste and not r.removido and r.etapa = 'demarcacao'), 0) dm,
      coalesce((select sum(r.quantidade) from public.plantio_registos r where r.area_id = ar.id and r.teste and not r.removido and r.etapa = 'abertura'), 0) ab,
      coalesce((select sum(r.quantidade) from public.plantio_registos r where r.area_id = ar.id and r.teste and not r.removido and r.etapa = 'preparacao'), 0) pp,
      coalesce((select sum(r.quantidade) from public.plantio_registos r where r.area_id = ar.id and r.teste and not r.removido and r.etapa = 'plantio'), 0) pl,
      coalesce((select sum(m.mudas) from public.plantio_mudas m where m.area_id = ar.id and m.teste and not m.removido), 0) mu
    from public.areas ar
    where ar.id in (select r.area_id from public.plantio_registos r where r.teste and not r.removido union select m.area_id from public.plantio_mudas m where m.teste and not m.removido)
      and privado.le_area(ar.activista_id, ar.comunidade)) t
$$;

-- ficha do campo: registos reais e de teste (marcados)
create or replace function public.plantio_campo(p_area text) returns json language plpgsql stable security definer set search_path to '' as $$
declare a record; v_papel text := privado.meu_papel();
begin
  select ar.activista_id, ar.comunidade into a from public.areas ar where ar.id = p_area;
  if not found or not privado.le_area(a.activista_id, a.comunidade) then return json_build_object('registos', '[]'::json, 'mudas', '[]'::json); end if;
  return json_build_object(
    'registos', coalesce((select json_agg(json_build_object('id', x.id, 'etapa', x.etapa, 'data', x.data, 'entrada_em', x.entrada_em, 'saida_em', x.saida_em,
        'pessoas', x.pessoas, 'quantidade', x.quantidade, 'insumos', x.insumos, 'motivo_tecnico', x.motivo_tecnico, 'observacao', x.observacao,
        'equipa', ac.nome, 'quem', pf.nome, 'teste', x.teste,
        'foto_entrada', case when v_papel <> 'activista' or x.user_id = auth.uid() then x.foto_entrada end,
        'foto_durante', case when v_papel <> 'activista' or x.user_id = auth.uid() then x.foto_durante end,
        'foto_saida', case when v_papel <> 'activista' or x.user_id = auth.uid() then x.foto_saida end) order by x.saida_em desc)
      from public.plantio_registos x left join public.activistas ac on ac.id = x.activista_id left join public.perfis pf on pf.id = x.user_id
      where x.area_id = p_area and not x.removido), '[]'::json),
    'mudas', coalesce((select json_agg(json_build_object('id', m.id, 'data', m.data, 'chegada_em', m.chegada_em, 'mudas', m.mudas, 'transporte', m.transporte,
        'veiculo', m.veiculo, 'observacao', m.observacao, 'equipa', ac.nome, 'quem', pf.nome, 'teste', m.teste,
        'foto_path', case when v_papel <> 'activista' or m.user_id = auth.uid() then m.foto_path end) order by m.chegada_em desc)
      from public.plantio_mudas m left join public.activistas ac on ac.id = m.activista_id left join public.perfis pf on pf.id = m.user_id
      where m.area_id = p_area and not m.removido), '[]'::json));
end $$;

-- ligar e desligar o teste (Gestão › Configurações; só o gestor principal)
create or replace function public.definir_plantio_teste(p_ligado boolean) returns boolean language plpgsql security definer set search_path to '' as $$
begin
  if not privado.gestor_principal() then raise exception 'Só o gestor principal muda isto'; end if;
  insert into public.config (chave, valor) values ('plantio_teste', to_jsonb(coalesce(p_ligado, false)))
    on conflict (chave) do update set valor = excluded.valor;
  return coalesce(p_ligado, false);
end $$;

-- painel do plantio: período (etapas, insumos, mudas, por dia, por equipa) e estado de cada campo (sem período)
create or replace function public.painel_plantio(p_de date default null, p_ate date default null, p_teste boolean default false)
returns json language plpgsql stable security definer set search_path to '' as $$
declare v_papel text := privado.meu_papel(); v_c int := privado.campanha_plantio(); v_t boolean := coalesce(p_teste, false);
begin
  if v_papel is null or v_papel not in ('gestor','director','me','tecnico','supervisor','cliente') then return null; end if;
  return (with
  reg as (select r.*, ar.produtor, ar.pr, ar.area_n, ar.comunidade, ar.zona, ac.nome equipa, pf.nome quem
          from public.plantio_registos r join public.areas ar on ar.id = r.area_id
          left join public.activistas ac on ac.id = r.activista_id left join public.perfis pf on pf.id = r.user_id
          where not r.removido and r.teste = v_t),
  mud as (select m.*, ac.nome equipa from public.plantio_mudas m left join public.activistas ac on ac.id = m.activista_id where not m.removido and m.teste = v_t),
  regp as (select * from reg where (p_de is null or reg.data >= p_de) and (p_ate is null or reg.data <= p_ate)),
  mudp as (select * from mud where (p_de is null or mud.data >= p_de) and (p_ate is null or mud.data <= p_ate)),
  camp as (select ar.id, ar.produtor, ar.pr, ar.area_n, ar.comunidade, ar.zona, ar.instaladas, ac.nome equipa
           from public.areas ar left join public.activistas ac on ac.id = ar.activista_id
           where ar.activa and not coalesce(ar.nao_existe, false)
             and case when v_t then ar.id in (select reg.area_id from reg union select mud.area_id from mud) else ar.campanha = v_c end)
  select json_build_object(
    'campanha', v_c, 'teste', v_t, 'teste_ligado', privado.plantio_teste_on(),
    'n_teste', (select count(*) from public.plantio_registos z where z.teste and not z.removido) + (select count(*) from public.plantio_mudas z where z.teste and not z.removido),
    'doses', (select c.valor from public.config c where c.chave = 'plantio_doses'),
    'campos', (select count(*) from camp),
    'etapas', (select coalesce(json_agg(json_build_object('etapa', e.etapa, 'quantidade', e.q, 'registos', e.n, 'pessoas_dia', e.pd, 'campos', e.c, 'equipas', e.eq)), '[]')
       from (select regp.etapa, sum(regp.quantidade) q, count(*) n, coalesce(sum(regp.pessoas), 0) pd, count(distinct regp.area_id) c, count(distinct regp.activista_id) eq from regp group by regp.etapa) e),
    'insumos', (select json_build_object('covas', coalesce(sum(regp.quantidade), 0), 'calcario_kg', coalesce(sum((regp.insumos->>'calcario_kg')::numeric), 0),
        'superfosfato_kg', coalesce(sum((regp.insumos->>'superfosfato_kg')::numeric), 0), 'hidrogel_kg', coalesce(sum((regp.insumos->>'hidrogel_kg')::numeric), 0))
       from regp where regp.etapa = 'preparacao'),
    'mudas', (select json_build_object('mudas', coalesce(sum(mudp.mudas), 0), 'chegadas', count(*),
        'tuktuk', coalesce(sum(mudp.mudas) filter (where mudp.transporte = 'tuktuk'), 0), 'camiao', coalesce(sum(mudp.mudas) filter (where mudp.transporte = 'camiao'), 0),
        'tractor', coalesce(sum(mudp.mudas) filter (where mudp.transporte = 'tractor'), 0),
        'viagens_tuktuk', count(*) filter (where mudp.transporte = 'tuktuk'), 'viagens_camiao', count(*) filter (where mudp.transporte = 'camiao'),
        'viagens_tractor', count(*) filter (where mudp.transporte = 'tractor')) from mudp),
    'por_dia', (select coalesce(json_agg(json_build_object('data', d.data, 'demarcacao', d.dm, 'abertura', d.ab, 'preparacao', d.pp, 'plantio', d.pl, 'mudas', d.mu, 'pessoas_dia', d.pd) order by d.data), '[]')
       from (select dd.data,
               (select coalesce(sum(regp.quantidade), 0) from regp where regp.data = dd.data and regp.etapa = 'demarcacao') dm,
               (select coalesce(sum(regp.quantidade), 0) from regp where regp.data = dd.data and regp.etapa = 'abertura') ab,
               (select coalesce(sum(regp.quantidade), 0) from regp where regp.data = dd.data and regp.etapa = 'preparacao') pp,
               (select coalesce(sum(regp.quantidade), 0) from regp where regp.data = dd.data and regp.etapa = 'plantio') pl,
               (select coalesce(sum(mudp.mudas), 0) from mudp where mudp.data = dd.data) mu,
               (select coalesce(sum(regp.pessoas), 0) from regp where regp.data = dd.data) pd
             from (select regp.data from regp union select mudp.data from mudp) dd) d),
    'por_equipa', (select coalesce(json_agg(json_build_object('equipa', e.equipa, 'etapa', e.etapa, 'quantidade', e.q, 'pessoas_dia', e.pd, 'registos', e.n, 'dias', e.dias)), '[]')
       from (select coalesce(regp.equipa, '') equipa, regp.etapa, sum(regp.quantidade) q, coalesce(sum(regp.pessoas), 0) pd, count(*) n, count(distinct regp.data) dias
             from regp group by 1, 2) e),
    'por_campo', (select coalesce(json_agg(json_build_object('area_id', c.id, 'produtor', c.produtor, 'pr', c.pr, 'area_n', c.area_n, 'comunidade', c.comunidade, 'zona', c.zona,
        'equipa', c.equipa, 'instaladas', c.instaladas,
        'demarcacao', (select coalesce(sum(reg.quantidade), 0) from reg where reg.area_id = c.id and reg.etapa = 'demarcacao'),
        'abertura', (select coalesce(sum(reg.quantidade), 0) from reg where reg.area_id = c.id and reg.etapa = 'abertura'),
        'preparacao', (select coalesce(sum(reg.quantidade), 0) from reg where reg.area_id = c.id and reg.etapa = 'preparacao'),
        'plantio', (select coalesce(sum(reg.quantidade), 0) from reg where reg.area_id = c.id and reg.etapa = 'plantio'),
        'mudas', (select coalesce(sum(mud.mudas), 0) from mud where mud.area_id = c.id),
        'ultima', (select max(reg.data) from reg where reg.area_id = c.id)) order by c.comunidade, c.produtor), '[]') from camp c),
    'registos', (select coalesce(json_agg(json_build_object('data', regp.data, 'etapa', regp.etapa, 'area_id', regp.area_id, 'produtor', regp.produtor, 'pr', regp.pr,
        'area_n', regp.area_n, 'comunidade', regp.comunidade, 'equipa', regp.equipa, 'quem', regp.quem, 'entrada_em', regp.entrada_em, 'saida_em', regp.saida_em,
        'pessoas', regp.pessoas, 'quantidade', regp.quantidade, 'insumos', regp.insumos, 'observacao', regp.observacao,
        'foto_entrada', regp.foto_entrada, 'foto_durante', regp.foto_durante, 'foto_saida', regp.foto_saida) order by regp.entrada_em desc), '[]')
       from (select * from regp order by regp.entrada_em desc limit 2000) regp)
  ));
end $$;

revoke all on function public.plantio_campos_teste(), public.definir_plantio_teste(boolean), public.painel_plantio(date, date, boolean) from public, anon;
grant execute on function public.plantio_campos_teste(), public.definir_plantio_teste(boolean), public.painel_plantio(date, date, boolean) to authenticated;

-- 2. o plantio real conta como actividade do dia (substituição exacta de texto nas funções que já contam a cava-roda e o mulching)
do $do$
declare d text; n text;
begin
  -- fecho do dia
  d := pg_get_functiondef('public.fechar_dia(date)'::regprocedure);
  n := replace(d, 'and not exists (select 1 from public.actividades_campo x where x.activista_id = t.id and x.data = p_data and not x.removido)',
    'and not exists (select 1 from public.actividades_campo x where x.activista_id = t.id and x.data = p_data and not x.removido)
    and not exists (select 1 from public.plantio_registos z where z.activista_id = t.id and z.data = p_data and not z.removido and not z.teste)');
  if n = d then raise exception 'v301: fechar_dia não mudou'; end if; execute n;
  -- O meu dia: chegada ao 1.º campo e resumo do plantio de cada equipa
  d := pg_get_functiondef('public.meu_dia(date)'::regprocedure);
  n := replace(d, 'union all select x.entrada_em from public.actividades_campo x where x.activista_id = t.id and x.data = v_d and not x.removido) q),',
    'union all select x.entrada_em from public.actividades_campo x where x.activista_id = t.id and x.data = v_d and not x.removido
                                 union all select z.entrada_em from public.plantio_registos z where z.activista_id = t.id and z.data = v_d and not z.removido and not z.teste) q),');
  n := replace(n, 'from public.actividades_campo x where x.activista_id = t.id and x.data = v_d and not x.removido having count(*) > 0),',
    'from public.actividades_campo x where x.activista_id = t.id and x.data = v_d and not x.removido having count(*) > 0),
        -- v301: plantio
        ''plantio'', (select json_build_object(''campos'', count(distinct z.area_id), ''demarcacao'', coalesce(sum(z.quantidade) filter (where z.etapa = ''demarcacao''), 0),
            ''abertura'', coalesce(sum(z.quantidade) filter (where z.etapa = ''abertura''), 0), ''preparacao'', coalesce(sum(z.quantidade) filter (where z.etapa = ''preparacao''), 0),
            ''plantio'', coalesce(sum(z.quantidade) filter (where z.etapa = ''plantio''), 0))
          from public.plantio_registos z where z.activista_id = t.id and z.data = v_d and not z.removido and not z.teste having count(*) > 0),');
  if n = d or position('plantio_registos z where z.activista_id = t.id and z.data = v_d and not z.removido and not z.teste) q)' in n) = 0
     or position('''plantio'', (select' in n) = 0 then raise exception 'v301: meu_dia não mudou'; end if;
  execute n;
  -- painel «Equipa de campo» (gestor principal)
  d := pg_get_functiondef('public.gestao_equipa_campo(date)'::regprocedure);
  n := replace(d, 'union all select x.activista_id, x.data, x.entrada_em from public.actividades_campo x where not x.removido and x.data between v_dia - 7 and v_dia) q',
    'union all select x.activista_id, x.data, x.entrada_em from public.actividades_campo x where not x.removido and x.data between v_dia - 7 and v_dia
      union all select z.activista_id, z.data, z.entrada_em from public.plantio_registos z where not z.removido and not z.teste and z.activista_id is not null and z.data between v_dia - 7 and v_dia) q');
  n := replace(n, 'and not exists (select 1 from public.actividades_campo x where x.activista_id = pe.activista_id and x.data = dd.d and not x.removido)',
    'and not exists (select 1 from public.actividades_campo x where x.activista_id = pe.activista_id and x.data = dd.d and not x.removido)
           and not exists (select 1 from public.plantio_registos z where z.activista_id = pe.activista_id and z.data = dd.d and not z.removido and not z.teste)');
  if n = d or position('plantio_registos z where not z.removido' in n) = 0 or position('plantio_registos z where z.activista_id = pe.activista_id' in n) = 0 then raise exception 'v301: gestao_equipa_campo não mudou'; end if;
  execute n;
  -- cumprimento dos técnicos e supervisores
  d := pg_get_functiondef('public.painel_cumprimento(date,date)'::regprocedure);
  n := replace(d, 'or exists (select 1 from public.actividades_campo x where x.activista_id = eq.eid and x.data = dias.d and not x.removido) regou,',
    'or exists (select 1 from public.actividades_campo x where x.activista_id = eq.eid and x.data = dias.d and not x.removido)
        or exists (select 1 from public.plantio_registos z where z.activista_id = eq.eid and z.data = dias.d and not z.removido and not z.teste) regou,');
  if n = d then raise exception 'v301: painel_cumprimento não mudou'; end if; execute n;
end $do$;
