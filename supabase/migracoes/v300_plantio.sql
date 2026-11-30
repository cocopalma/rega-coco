-- v300 (30/11/2026, Valdo: «o módulo do plantio pode ser colocado mesmo sem termos já área de 2027»)
-- Fase 2a da Agrotecnia: registo das 4 etapas do plantio (demarcação, abertura de covas, preparação das covas, plantio)
-- e da chegada das mudas ao campo. Só nos campos da campanha do plantio (config plantio_campanha = 2027), que vêm do NAVUNA.
-- Doses por cova na preparação (orçamento 2026-27, folha INSUMOS, tabela principal; Valdo, 30/11/2026: «Usa a tabela principal»).
-- Só acrescenta: nada do que existe muda.

alter table public.areas add column if not exists campanha int;
update public.areas set campanha = extract(year from data_plantio)::int where campanha is null and data_plantio is not null;

insert into public.config (chave, valor) values
  ('plantio_campanha', '2027'::jsonb),
  ('plantio_doses', '{"calcario": 0.2, "superfosfato": 0.3, "hidrogel": 0.02, "unidade": "kg por cova", "fonte": "Orçamento Coco 2026-27, folha INSUMOS, tabela principal"}'::jsonb)
on conflict (chave) do nothing;

create or replace function privado.campanha_plantio() returns int language sql stable security definer set search_path to '' as $$
  select coalesce((select (c.valor #>> '{}')::int from public.config c where c.chave = 'plantio_campanha'), 2027)
$$;

create table if not exists public.plantio_registos (
  id uuid primary key, area_id text not null references public.areas(id), activista_id uuid references public.activistas(id),
  etapa text not null check (etapa in ('demarcacao', 'abertura', 'preparacao', 'plantio')), data date not null,
  entrada_em timestamptz not null, entrada_lat double precision, entrada_lon double precision, entrada_precisao_m int, entrada_dist_m int,
  saida_em timestamptz not null, saida_lat double precision, saida_lon double precision, saida_precisao_m int, saida_dist_m int,
  pessoas int, quantidade int not null, insumos jsonb, foto_entrada text, foto_durante text, foto_saida text, observacao text,
  motivo_tecnico text, apoio_id uuid, user_id uuid, papel text, criado_em timestamptz not null default now(), removido boolean not null default false);
create index if not exists plantio_registos_area on public.plantio_registos (area_id) where not removido;
alter table public.plantio_registos enable row level security;
revoke all on public.plantio_registos from anon, authenticated;

create table if not exists public.plantio_mudas (
  id uuid primary key, area_id text not null references public.areas(id), activista_id uuid references public.activistas(id),
  data date not null, chegada_em timestamptz not null, mudas int not null,
  transporte text not null check (transporte in ('tuktuk', 'camiao', 'tractor')), veiculo text,
  foto_path text, lat double precision, lon double precision, precisao_m int, dist_m int, observacao text,
  user_id uuid, papel text, criado_em timestamptz not null default now(), removido boolean not null default false);
create index if not exists plantio_mudas_area on public.plantio_mudas (area_id) where not removido;
alter table public.plantio_mudas enable row level security;
revoke all on public.plantio_mudas from anon, authenticated;

drop trigger if exists guarda_so_teste on public.plantio_registos;
create trigger guarda_so_teste before insert or delete or update on public.plantio_registos for each row execute function privado.guarda_so_teste();
drop trigger if exists guarda_so_teste on public.plantio_mudas;
create trigger guarda_so_teste before insert or delete or update on public.plantio_mudas for each row execute function privado.guarda_so_teste();

-- quem regista: como a cava-roda (activista nos seus campos ou em apoio; técnico/supervisor/gestor pela equipa, com motivo; campo sem activista: técnico/supervisor/gestor que o vêem)
create or replace function privado.plantio_quem(p_area text, p_act uuid, p_mtec text, p_apoio uuid, p_dia date)
returns text language plpgsql stable security definer set search_path to '' as $$
declare a record; v_papel text := privado.meu_papel(); v_meu uuid;
begin
  select ar.id, ar.activista_id, ar.comunidade, ar.campanha into a from public.areas ar where ar.id = p_area;
  if a.id is null then raise exception 'Campo não encontrado'; end if;
  if a.campanha is distinct from privado.campanha_plantio() then raise exception 'Este campo não é da campanha do plantio (%)', privado.campanha_plantio(); end if;
  if p_act is null then
    if a.activista_id is not null then raise exception 'Dados em falta'; end if;
    if v_papel not in ('tecnico', 'supervisor', 'gestor') or coalesce(privado.so_teste(), false) then raise exception 'sem acesso'; end if;
    if not privado.ve_area(null, a.comunidade) then raise exception 'sem acesso'; end if;
  elsif v_papel = 'activista' then
    select pf.activista_id into v_meu from public.perfis pf where pf.id = auth.uid();
    if v_meu is distinct from p_act then raise exception 'sem acesso'; end if;
  elsif v_papel in ('tecnico', 'supervisor', 'gestor') then
    if not (privado.rega_pela_equipa(p_act) or privado.regista_por(p_act)) then raise exception 'sem acesso'; end if;
    if p_mtec is null or length(p_mtec) < 3 then raise exception 'Escreva porque regista pela equipa'; end if;
  else raise exception 'sem acesso'; end if;
  if a.activista_id is distinct from p_act and not exists (
       select 1 from public.apoios ap where ap.id = p_apoio and ap.ajuda_activista_id = p_act and p_area = any (ap.area_ids)
         and p_dia >= ap.inicio and (ap.terminado_em is null or p_dia <= (ap.terminado_em at time zone 'Africa/Maputo')::date))
    then raise exception 'Este campo não é da lista da equipa'; end if;
  return v_papel;
end $$;

create or replace function public.gravar_plantio(p jsonb) returns json language plpgsql security definer set search_path to '' as $$
declare
  v_id uuid := (p->>'id')::uuid; v_area text := p->>'area_id'; v_act uuid := nullif(p->>'activista_id', '')::uuid;
  v_et text := p->>'etapa'; v_ent timestamptz := (p->>'entrada_em')::timestamptz; v_sai timestamptz := (p->>'saida_em')::timestamptz;
  v_q int := nullif(p->>'quantidade', '')::int; v_pess int := nullif(p->>'pessoas', '')::int;
  v_mtec text := nullif(trim(coalesce(p->>'motivo_tecnico', '')), ''); v_apoio uuid := nullif(p->>'apoio_id', '')::uuid;
  v_hoje date := (now() at time zone 'Africa/Maputo')::date; v_d date; v_papel text; v_doses jsonb; v_ins jsonb;
begin
  if v_id is null or v_area is null or v_ent is null or v_sai is null or v_et is null then raise exception 'Dados em falta'; end if;
  if exists (select 1 from public.plantio_registos x where x.id = v_id) then return json_build_object('id', v_id, 'ja', true); end if;
  if v_et not in ('demarcacao', 'abertura', 'preparacao', 'plantio') then raise exception 'Escolha a etapa'; end if;
  v_d := (v_ent at time zone 'Africa/Maputo')::date;
  v_papel := privado.plantio_quem(v_area, v_act, v_mtec, v_apoio, v_d);
  if v_d < v_hoje - 7 or v_d > v_hoje + 1 then raise exception 'Data inválida'; end if;
  if not privado.pode_comecar(v_act, v_ent) then raise exception 'Depois da hora limite só se começa o trabalho com horas extras activadas pelo técnico, pelo supervisor ou pelo gestor'; end if;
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
    motivo_tecnico, apoio_id, user_id, papel)
  values (v_id, v_area, v_act, v_et, v_d, v_ent, (p->>'entrada_lat')::double precision, (p->>'entrada_lon')::double precision, (p->>'entrada_precisao_m')::int, (p->>'entrada_dist_m')::int,
    v_sai, (p->>'saida_lat')::double precision, (p->>'saida_lon')::double precision, (p->>'saida_precisao_m')::int, (p->>'saida_dist_m')::int,
    v_pess, v_q, v_ins, p->>'foto_entrada', p->>'foto_durante', p->>'foto_saida', nullif(trim(coalesce(p->>'observacao', '')), ''),
    case when v_papel = 'activista' or v_act is null then null else v_mtec end, v_apoio, auth.uid(), v_papel);
  if v_act is not null and v_papel <> 'activista' and not exists (select 1 from public.jornadas j where j.activista_id = v_act and j.data = v_d and not j.teste) then
    insert into public.jornadas (id, activista_id, data, pessoas, inicio_em, teste) values (gen_random_uuid(), v_act, v_d, coalesce(v_pess, 1), v_ent, false);
  end if;
  return json_build_object('id', v_id, 'insumos', v_ins);
end $$;

create or replace function public.gravar_mudas(p jsonb) returns json language plpgsql security definer set search_path to '' as $$
declare
  v_id uuid := (p->>'id')::uuid; v_area text := p->>'area_id'; v_act uuid := nullif(p->>'activista_id', '')::uuid;
  v_em timestamptz := (p->>'chegada_em')::timestamptz; v_m int := nullif(p->>'mudas', '')::int; v_tr text := p->>'transporte';
  v_vei text := nullif(trim(coalesce(p->>'veiculo', '')), ''); v_mtec text := nullif(trim(coalesce(p->>'motivo_tecnico', '')), '');
  v_hoje date := (now() at time zone 'Africa/Maputo')::date; v_d date; v_papel text;
begin
  if v_id is null or v_area is null or v_em is null then raise exception 'Dados em falta'; end if;
  if exists (select 1 from public.plantio_mudas x where x.id = v_id) then return json_build_object('id', v_id, 'ja', true); end if;
  v_d := (v_em at time zone 'Africa/Maputo')::date;
  v_papel := privado.plantio_quem(v_area, v_act, v_mtec, nullif(p->>'apoio_id', '')::uuid, v_d);
  if v_d < v_hoje - 7 or v_d > v_hoje + 1 then raise exception 'Data inválida'; end if;
  if v_m is null or v_m < 1 or v_m > 20000 then raise exception 'Escreva quantas mudas chegaram'; end if;
  if v_tr is null or v_tr not in ('tuktuk', 'camiao', 'tractor') then raise exception 'Escolha o transporte'; end if;
  if v_tr = 'tuktuk' and v_vei is null then raise exception 'Escolha o tuk-tuk'; end if;
  if coalesce(p->>'foto_path', '') = '' then raise exception 'Falta a fotografia'; end if;
  if (p->>'lat') is not null and (((p->>'lat')::double precision not between -12 and -9) or ((p->>'lon')::double precision not between 39 and 41.5)) then raise exception 'Ponto fora da zona'; end if;
  insert into public.plantio_mudas (id, area_id, activista_id, data, chegada_em, mudas, transporte, veiculo, foto_path, lat, lon, precisao_m, dist_m, observacao, user_id, papel)
  values (v_id, v_area, v_act, v_d, v_em, v_m, v_tr, v_vei, p->>'foto_path', (p->>'lat')::double precision, (p->>'lon')::double precision,
    (p->>'precisao_m')::int, (p->>'dist_m')::int, nullif(trim(coalesce(p->>'observacao', '')), ''), auth.uid(), v_papel);
  return json_build_object('id', v_id);
end $$;

-- totais por campo da campanha do plantio que a pessoa vê (para a lista e o mapa)
create or replace function public.plantio_campos() returns json language sql stable security definer set search_path to '' as $$
  select coalesce(json_agg(json_build_object('area_id', t.area_id, 'demarcacao', t.dm, 'abertura', t.ab, 'preparacao', t.pp, 'plantio', t.pl, 'mudas', t.mu, 'ultima', t.ult)), '[]'::json)
  from (select ar.id area_id,
      coalesce(sum(r.quantidade) filter (where r.etapa = 'demarcacao'), 0) dm, coalesce(sum(r.quantidade) filter (where r.etapa = 'abertura'), 0) ab,
      coalesce(sum(r.quantidade) filter (where r.etapa = 'preparacao'), 0) pp, coalesce(sum(r.quantidade) filter (where r.etapa = 'plantio'), 0) pl,
      (select coalesce(sum(m.mudas), 0) from public.plantio_mudas m where m.area_id = ar.id and not m.removido) mu, max(r.saida_em) ult
    from public.areas ar left join public.plantio_registos r on r.area_id = ar.id and not r.removido
    where ar.campanha = privado.campanha_plantio() and ar.activa and privado.le_area(ar.activista_id, ar.comunidade)
    group by ar.id) t
  where t.dm + t.ab + t.pp + t.pl + t.mu > 0
$$;

-- ficha do campo: registos, chegadas das mudas e totais
create or replace function public.plantio_campo(p_area text) returns json language plpgsql stable security definer set search_path to '' as $$
declare a record; v_papel text := privado.meu_papel();
begin
  select ar.activista_id, ar.comunidade into a from public.areas ar where ar.id = p_area;
  if not found or not privado.le_area(a.activista_id, a.comunidade) then return json_build_object('registos', '[]'::json, 'mudas', '[]'::json); end if;
  return json_build_object(
    'registos', coalesce((select json_agg(json_build_object('id', x.id, 'etapa', x.etapa, 'data', x.data, 'entrada_em', x.entrada_em, 'saida_em', x.saida_em,
        'pessoas', x.pessoas, 'quantidade', x.quantidade, 'insumos', x.insumos, 'motivo_tecnico', x.motivo_tecnico, 'observacao', x.observacao,
        'equipa', ac.nome, 'quem', pf.nome,
        'foto_entrada', case when v_papel <> 'activista' or x.user_id = auth.uid() then x.foto_entrada end,
        'foto_durante', case when v_papel <> 'activista' or x.user_id = auth.uid() then x.foto_durante end,
        'foto_saida', case when v_papel <> 'activista' or x.user_id = auth.uid() then x.foto_saida end) order by x.saida_em desc)
      from public.plantio_registos x left join public.activistas ac on ac.id = x.activista_id left join public.perfis pf on pf.id = x.user_id
      where x.area_id = p_area and not x.removido), '[]'::json),
    'mudas', coalesce((select json_agg(json_build_object('id', m.id, 'data', m.data, 'chegada_em', m.chegada_em, 'mudas', m.mudas, 'transporte', m.transporte,
        'veiculo', m.veiculo, 'observacao', m.observacao, 'equipa', ac.nome, 'quem', pf.nome,
        'foto_path', case when v_papel <> 'activista' or m.user_id = auth.uid() then m.foto_path end) order by m.chegada_em desc)
      from public.plantio_mudas m left join public.activistas ac on ac.id = m.activista_id left join public.perfis pf on pf.id = m.user_id
      where m.area_id = p_area and not m.removido), '[]'::json));
end $$;

revoke all on function privado.campanha_plantio() from public, anon, authenticated;
revoke all on function privado.plantio_quem(text, uuid, text, uuid, date) from public, anon, authenticated;
revoke all on function public.gravar_plantio(jsonb), public.gravar_mudas(jsonb), public.plantio_campos(), public.plantio_campo(text) from public, anon;
grant execute on function public.gravar_plantio(jsonb), public.gravar_mudas(jsonb), public.plantio_campos(), public.plantio_campo(text) to authenticated;
