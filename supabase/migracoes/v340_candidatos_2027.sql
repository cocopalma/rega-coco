-- v340 (06/12/2026, Valdo: pedido «Validação de campos para o plantio de 2027»): os produtores interessados carregados no NAVUNA
-- passam para a Agrotecnia como campos candidatos; o técnico marca validado (medido no NAVUNA), condicional (sujo, o produtor promete
-- limpar até 31/01/2027) ou não validado (polígono, fotografia carimbada e motivo da lista). Nas comunidades prioritárias os activistas
-- fazem o registo preliminar (polígono, fotografia e proposta de estado) e o técnico aprova ou desaprova, sempre com motivo.
-- Primeira fase: só os campos das comunidades prioritárias e dos produtores prioritários (decisão do Valdo de 06/12).

create table if not exists public.candidatos_comunidades (
  comunidade text primary key,              -- como vem no NAVUNA (mercado)
  prioritaria boolean not null default false,
  motivo text, taxa numeric,
  tecnico text, supervisor text,            -- nome, como em activistas.tecnico / supervisor
  com_activistas text,                      -- comunidade_principal dos activistas que fazem o registo preliminar
  data_engajamento date,                    -- reunião de engajamento da comunidade (referência quando o produtor não tem data própria)
  actualizado_em timestamptz not null default now()
);
alter table public.candidatos_comunidades enable row level security;

create table if not exists public.candidatos (
  id text primary key,                      -- referência do NAVUNA (Pr…); PRIO-<n> = produtor prioritário ainda sem código no NAVUNA
  nome text not null, comunidade text not null,
  data_registo date,                        -- registo no NAVUNA
  data_lista date,                          -- entrega da lista de interessados com o nome
  data_engajamento date,                    -- reunião de engajamento (apresentação dos protocolos de limpeza e ambiental)
  prioritario boolean not null default false,
  fonte text, activo boolean not null default true,
  importado_em timestamptz not null default now()
);
alter table public.candidatos enable row level security;

create table if not exists public.candidatos_registos (
  id uuid primary key,
  candidato_id text not null references public.candidatos(id),
  tipo text not null check (tipo in ('tecnico', 'preliminar')),
  estado text not null check (estado in ('validado', 'condicional', 'nao_validado')),
  motivo text check (motivo in ('sem_agua', 'sujo', 'corte_arvores', 'queimada', 'outro')),
  motivo_texto text, condicao text,
  poligono jsonb, area_m2 numeric, precisao_medicao numeric,
  lat double precision, lon double precision, precisao_m numeric,
  dist_m numeric,                           -- distância do GPS ao polígono (0 = dentro)
  fotos text[] not null default '{}', fotos_origem jsonb, observacao text,
  feito_por uuid not null, papel text not null, feito_em timestamptz not null, recebido_em timestamptz not null default now(),
  aprovacao text check (aprovacao in ('por_aprovar', 'aprovado', 'desaprovado')),
  aprovado_por uuid, aprovado_em timestamptz, aprovacao_motivo text,
  removido boolean not null default false
);
alter table public.candidatos_registos enable row level security;
create index if not exists candidatos_registos_cand on public.candidatos_registos (candidato_id, feito_em desc);
drop trigger if exists guarda_so_teste on public.candidatos_registos;
create trigger guarda_so_teste before insert or update or delete on public.candidatos_registos for each row execute function privado.guarda_so_teste();

insert into public.config (chave, valor) values ('candidatos_prazo_condicional', '"2027-01-31"'::jsonb), ('candidatos_meta_dia', '5'::jsonb), ('candidatos_inicio', '"2026-12-07"'::jsonb)
on conflict (chave) do nothing;

-- a candidatura conta para a primeira fase? (comunidade prioritária ou produtor prioritário)
create or replace function privado.cand_fase1(p_com text, p_prio boolean)
 returns boolean language sql stable set search_path to ''
as $$ select coalesce(p_prio, false) or coalesce((select prioritaria from public.candidatos_comunidades where comunidade = p_com), false) $$;

-- comunidade do activista que entra: a sua comunidade principal
create or replace function privado.cand_com_activista()
 returns text language sql stable security definer set search_path to ''
as $$ select a.comunidade_principal from public.perfis p join public.activistas a on a.id = p.activista_id where p.id = auth.uid() $$;

-- estado de cada candidato: o último registo do técnico, ou o último preliminar aprovado; condicional depois do prazo sem outro registo
-- passa a não validado (motivo «sujo»)
create or replace function privado.cand_estado()
 returns table (candidato_id text, estado text, motivo text, registo uuid, feito_em timestamptz, condicional_vencido boolean)
 language sql stable set search_path to ''
as $$
  with u as (
    select distinct on (r.candidato_id) r.candidato_id, r.estado, r.motivo, r.id, r.feito_em
      from public.candidatos_registos r
     where not r.removido and (r.tipo = 'tecnico' or r.aprovacao = 'aprovado')
     order by r.candidato_id, coalesce(r.aprovado_em, r.feito_em) desc
  ), pz as (select coalesce((select valor #>> '{}' from public.config where chave = 'candidatos_prazo_condicional'), '2027-01-31')::date d)
  select u.candidato_id,
         case when u.estado = 'condicional' and (now() at time zone 'Africa/Maputo')::date > pz.d then 'nao_validado' else u.estado end,
         case when u.estado = 'condicional' and (now() at time zone 'Africa/Maputo')::date > pz.d then 'sujo' else u.motivo end,
         u.id, u.feito_em,
         u.estado = 'condicional' and (now() at time zone 'Africa/Maputo')::date > pz.d
    from u cross join pz
$$;

-- lista para a app
create or replace function public.candidatos_lista()
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel(); v_com text;
begin
  if v_papel is null or v_papel in ('cliente', 'oficial_me') then return '[]'::json; end if;
  if v_papel = 'activista' then v_com := privado.cand_com_activista(); if v_com is null then return '[]'::json; end if; end if;
  return coalesce((select json_agg(x order by x.prioritario desc, x.comunidade, x.nome) from (
    select c.id, c.nome, c.comunidade, c.data_registo, c.data_lista, c.prioritario,
           coalesce(c.data_engajamento, cc.data_engajamento) data_engajamento, c.data_engajamento is null and cc.data_engajamento is not null engajamento_com,
           privado.cand_fase1(c.comunidade, c.prioritario) fase1,
           cc.prioritaria com_prioritaria, cc.tecnico, cc.supervisor,
           e.estado, e.motivo, e.feito_em estado_em, e.condicional_vencido,
           (select a.id from public.areas a where a.campanha = 2027 and upper(a.id) like upper(c.id) || '-%' order by a.id limit 1) area_id,
           (select count(*) from public.candidatos_registos r where r.candidato_id = c.id and not r.removido and r.aprovacao = 'por_aprovar') por_aprovar,
           (select json_build_object('id', r.id, 'tipo', r.tipo, 'estado', r.estado, 'feito_em', r.feito_em, 'quem', pr.nome, 'aprovacao', r.aprovacao, 'dist_m', r.dist_m, 'meu', r.feito_por = auth.uid())
              from public.candidatos_registos r left join public.perfis pr on pr.id = r.feito_por
             where r.candidato_id = c.id and not r.removido order by r.feito_em desc limit 1) ultimo
      from public.candidatos c
      left join public.candidatos_comunidades cc on cc.comunidade = c.comunidade
      left join privado.cand_estado() e on e.candidato_id = c.id
     where c.activo
       and (v_papel <> 'activista' or (coalesce(cc.com_activistas, c.comunidade) = v_com and privado.cand_fase1(c.comunidade, c.prioritario)))) x), '[]'::json);
end $function$;

-- histórico de um candidato
create or replace function public.candidato_registos(p_cand text)
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel();
begin
  if v_papel is null or v_papel in ('cliente', 'oficial_me') then return '[]'::json; end if;
  return coalesce((select json_agg(x order by x.feito_em desc) from (
    select r.id, r.tipo, r.estado, r.motivo, r.motivo_texto, r.condicao, r.area_m2, r.poligono, r.lat, r.lon, r.precisao_m, r.dist_m, r.observacao, r.feito_em,
           pr.nome quem, r.papel, r.feito_por = auth.uid() meu, r.aprovacao, r.aprovado_em, pa.nome aprovado_por, r.aprovacao_motivo,
           case when v_papel = 'activista' and r.feito_por <> auth.uid() then '{}'::text[] else r.fotos end fotos
      from public.candidatos_registos r left join public.perfis pr on pr.id = r.feito_por left join public.perfis pa on pa.id = r.aprovado_por
     where r.candidato_id = p_cand and not r.removido
       and (v_papel <> 'activista' or r.feito_por = auth.uid() or r.tipo = 'tecnico')) x), '[]'::json);
end $function$;

create or replace function public.gravar_candidato_registo(p jsonb)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel(); v_id uuid := (p->>'id')::uuid; v_cand text := p->>'candidato_id'; c record; cc record;
  v_est text := p->>'estado'; v_mot text := nullif(p->>'motivo', ''); v_pol jsonb; f text; v_fotos text[] := '{}'; v_tipo text;
  v_lat float8 := (p->>'lat')::float8; v_lon float8 := (p->>'lon')::float8; v_dist numeric; v_area numeric;
begin
  if v_papel is null or v_papel not in ('activista', 'tecnico', 'supervisor', 'gestor') then raise exception 'Só o activista, o técnico, o supervisor e o gestor registam a validação'; end if;
  if exists (select 1 from public.candidatos_registos where id = v_id) then return json_build_object('ja', true); end if;
  select * into c from public.candidatos where id = v_cand and activo;
  if not found then raise exception 'Campo candidato não encontrado'; end if;
  select * into cc from public.candidatos_comunidades where comunidade = c.comunidade;
  v_tipo := case when v_papel = 'activista' then 'preliminar' else 'tecnico' end;
  if v_tipo = 'preliminar' and (coalesce(cc.com_activistas, c.comunidade) is distinct from privado.cand_com_activista() or not privado.cand_fase1(c.comunidade, c.prioritario)) then
    raise exception 'Este campo não é da sua comunidade prioritária'; end if;
  if coalesce(v_est, '') not in ('validado', 'condicional', 'nao_validado') then raise exception 'Escolha a situação do campo'; end if;
  if v_lat is null or v_lon is null then raise exception 'Sem posição do GPS: o registo precisa da posição onde está'; end if;
  if v_lat not between -12 and -9 or v_lon not between 39 and 41.5 then raise exception 'A posição está fora da zona do projecto'; end if;
  for f in select jsonb_array_elements_text(coalesce(p->'fotos', '[]'::jsonb)) loop
    if f not like auth.uid()::text || '/cand-%' then raise exception 'Fotografia inválida'; end if;
    v_fotos := v_fotos || f;
  end loop;
  if coalesce(array_length(v_fotos, 1), 0) > 4 then raise exception 'No máximo 4 fotografias'; end if;
  if jsonb_typeof(p->'poligono') = 'array' then
    v_pol := p->'poligono';
    if jsonb_array_length(v_pol) < 3 or jsonb_array_length(v_pol) > 3000 then raise exception 'Polígono inválido'; end if;
    if exists (select 1 from jsonb_array_elements(v_pol) q where (q->>0)::float8 not between 39 and 41.5 or (q->>1)::float8 not between -12 and -9) then
      raise exception 'O polígono está fora da zona do projecto'; end if;
    v_area := (p->>'area_m2')::numeric;
  end if;
  -- exigências por situação (pedido de 06/12): não validado = polígono + fotografia + motivo; condicional = condição + fotografia;
  -- registo preliminar do activista = polígono + fotografia + proposta
  if v_est = 'nao_validado' then
    if v_pol is null then raise exception 'Falta o polígono do campo'; end if;
    if v_mot is null then raise exception 'Escolha o motivo'; end if;
    if v_mot = 'outro' and length(trim(coalesce(p->>'motivo_texto', ''))) < 3 then raise exception 'Escreva o motivo'; end if;
  else v_mot := null; end if;
  if v_est = 'condicional' and length(trim(coalesce(p->>'condicao', ''))) < 3 then raise exception 'Escreva qual é a condição'; end if;
  if v_est in ('nao_validado', 'condicional') and coalesce(array_length(v_fotos, 1), 0) < 1 then raise exception 'Falta a fotografia'; end if;
  if v_tipo = 'preliminar' then
    if v_pol is null then raise exception 'Falta o polígono do campo'; end if;
    if coalesce(array_length(v_fotos, 1), 0) < 1 then raise exception 'Falta a fotografia'; end if;
  end if;
  if v_pol is null and v_est = 'validado' then
    select a.poligono into v_pol from public.areas a where a.campanha = 2027 and upper(a.id) like upper(c.id) || '-%' and a.poligono is not null order by a.id limit 1;
    v_dist := privado.dist_poligono_m(v_lat, v_lon, v_pol); v_pol := null;
  else v_dist := privado.dist_poligono_m(v_lat, v_lon, v_pol); end if;
  insert into public.candidatos_registos (id, candidato_id, tipo, estado, motivo, motivo_texto, condicao, poligono, area_m2, precisao_medicao,
    lat, lon, precisao_m, dist_m, fotos, fotos_origem, observacao, feito_por, papel, feito_em, aprovacao)
  values (v_id, v_cand, v_tipo, v_est, v_mot, case when v_mot is not null then nullif(trim(coalesce(p->>'motivo_texto', '')), '') end,
    case when v_est = 'condicional' then trim(p->>'condicao') end, v_pol, v_area, (p->>'precisao_medicao')::numeric,
    v_lat, v_lon, (p->>'precisao_m')::numeric, v_dist, v_fotos, case when jsonb_typeof(p->'fotos_origem') = 'object' then p->'fotos_origem' end,
    nullif(trim(coalesce(p->>'observacao', '')), ''), auth.uid(), v_papel, coalesce((p->>'feito_em')::timestamptz, now()),
    case when v_tipo = 'preliminar' then 'por_aprovar' end);
  return json_build_object('ok', true, 'dist_m', v_dist, 'tipo', v_tipo);
end $function$;

-- o técnico (ou supervisor/gestor) aprova ou desaprova o registo preliminar, sempre com motivo
create or replace function public.aprovar_candidato_registo(p_id uuid, p_aprovar boolean, p_motivo text, p_em timestamptz default null)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel(); n int;
begin
  if v_papel is null or v_papel not in ('tecnico', 'supervisor', 'gestor') then raise exception 'Só o técnico, o supervisor e o gestor aprovam o registo preliminar'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva o motivo'; end if;
  if exists (select 1 from public.candidatos_registos where id = p_id and aprovacao in ('aprovado', 'desaprovado')) then return json_build_object('ja', true); end if;
  update public.candidatos_registos set aprovacao = case when p_aprovar then 'aprovado' else 'desaprovado' end, aprovado_por = auth.uid(),
         aprovado_em = coalesce(p_em, now()), aprovacao_motivo = trim(p_motivo)
   where id = p_id and aprovacao = 'por_aprovar' and not removido;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Registo preliminar não encontrado'; end if;
  return json_build_object('ok', true);
end $function$;

-- remover um registo feito por engano: quem registou, no próprio dia e antes de ser aprovado; ou o gestor
create or replace function public.remover_candidato_registo(p_id uuid)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare n int;
begin
  update public.candidatos_registos set removido = true
   where id = p_id and not removido
     and ((feito_por = auth.uid() and (feito_em at time zone 'Africa/Maputo')::date = (now() at time zone 'Africa/Maputo')::date and coalesce(aprovacao, '') <> 'aprovado')
          or privado.meu_papel() = 'gestor');
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Só quem registou (no próprio dia, antes da aprovação) ou o gestor pode remover'; end if;
  return json_build_object('removido', true);
end $function$;

-- indicadores para o painel e para «O meu dia» (por técnico, supervisor e activista; dias de trabalho de segunda a sábado)
create or replace function public.painel_candidatos(p_de date, p_ate date)
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel(); v_de date; v_ate date := coalesce(p_ate, (now() at time zone 'Africa/Maputo')::date);
  v_meta int := coalesce((select valor #>> '{}' from public.config where chave = 'candidatos_meta_dia'), '5')::int;
begin
  if v_papel is null or v_papel in ('activista', 'cliente', 'oficial_me') then return null; end if;
  v_de := greatest(coalesce(p_de, (select valor #>> '{}' from public.config where chave = 'candidatos_inicio')::date), (select valor #>> '{}' from public.config where chave = 'candidatos_inicio')::date);
  return json_build_object('de', v_de, 'ate', v_ate, 'meta_dia', v_meta,
    'prazo_condicional', (select valor #>> '{}' from public.config where chave = 'candidatos_prazo_condicional'),
    'dias', (select count(*) from generate_series(v_de, v_ate, interval '1 day') d where extract(isodow from d) < 7),
    'lista', (select json_build_object('total', count(*), 'fase1', count(*) filter (where privado.cand_fase1(c.comunidade, c.prioritario)),
               'decididos', count(*) filter (where privado.cand_fase1(c.comunidade, c.prioritario) and e.estado is not null),
               'validado', count(*) filter (where e.estado = 'validado'), 'condicional', count(*) filter (where e.estado = 'condicional'),
               'nao_validado', count(*) filter (where e.estado = 'nao_validado'),
               'condicional_vencido', count(*) filter (where e.condicional_vencido),
               'por_visitar_7d', count(*) filter (where privado.cand_fase1(c.comunidade, c.prioritario) and e.estado is null
                    and not exists (select 1 from public.candidatos_registos r where r.candidato_id = c.id and not r.removido)
                    and coalesce(c.data_registo, c.importado_em::date) < (now() at time zone 'Africa/Maputo')::date - 7))
             from public.candidatos c left join privado.cand_estado() e on e.candidato_id = c.id where c.activo),
    'por_comunidade', (select json_agg(x order by x.prioritaria desc, x.comunidade) from (
             select c.comunidade, coalesce(cc.prioritaria, false) prioritaria, cc.tecnico, cc.supervisor, count(*) total,
                    count(*) filter (where privado.cand_fase1(c.comunidade, c.prioritario)) fase1,
                    count(*) filter (where e.estado = 'validado') validado, count(*) filter (where e.estado = 'condicional') condicional,
                    count(*) filter (where e.estado = 'nao_validado') nao_validado
               from public.candidatos c left join public.candidatos_comunidades cc on cc.comunidade = c.comunidade
               left join privado.cand_estado() e on e.candidato_id = c.id where c.activo group by 1, 2, 3, 4) x),
    'pessoas', (select json_agg(x order by x.papel, x.nome) from (
             select r.feito_por perfil_id, pr.nome, r.papel,
                    count(distinct (r.candidato_id, (r.feito_em at time zone 'Africa/Maputo')::date)) visitados,
                    count(distinct (r.feito_em at time zone 'Africa/Maputo')::date) dias_com_registo,
                    count(*) filter (where r.estado = 'validado') validado, count(*) filter (where r.estado = 'condicional') condicional,
                    count(*) filter (where r.estado = 'nao_validado') nao_validado,
                    count(*) filter (where r.dist_m > 50) fora_campo,
                    count(*) filter (where r.tipo = 'preliminar' and r.aprovacao = 'desaprovado') desaprovados,
                    count(*) filter (where r.tipo = 'preliminar' and r.aprovacao in ('aprovado', 'desaprovado')) decididos
               from public.candidatos_registos r left join public.perfis pr on pr.id = r.feito_por
              where not r.removido and (r.feito_em at time zone 'Africa/Maputo')::date between v_de and v_ate
              group by 1, 2, 3) x),
    'aprovadores', (select json_agg(x order by x.nome) from (
             select r.aprovado_por perfil_id, pr.nome, count(*) decididos, count(*) filter (where r.aprovacao = 'desaprovado') desaprovados,
                    round(percentile_cont(0.5) within group (order by extract(epoch from (r.aprovado_em - r.feito_em)) / 3600)::numeric, 1) horas_mediana
               from public.candidatos_registos r left join public.perfis pr on pr.id = r.aprovado_por
              where not r.removido and r.tipo = 'preliminar' and r.aprovacao in ('aprovado', 'desaprovado')
                and (r.aprovado_em at time zone 'Africa/Maputo')::date between v_de and v_ate group by 1, 2) x),
    'por_aprovar', (select json_agg(x order by x.feito_em) from (
             select r.id, r.candidato_id, c.nome, c.comunidade, cc.tecnico, pr.nome quem, r.feito_em,
                    round((extract(epoch from (now() - r.feito_em)) / 3600)::numeric, 1) horas
               from public.candidatos_registos r join public.candidatos c on c.id = r.candidato_id
               left join public.candidatos_comunidades cc on cc.comunidade = c.comunidade left join public.perfis pr on pr.id = r.feito_por
              where not r.removido and r.aprovacao = 'por_aprovar') x),
    'semanas', (select json_agg(x order by x.semana, x.nome) from (
             select date_trunc('week', (r.feito_em at time zone 'Africa/Maputo'))::date semana, pr.nome, r.papel,
                    count(distinct (r.candidato_id, (r.feito_em at time zone 'Africa/Maputo')::date)) visitados,
                    count(*) filter (where r.dist_m > 50) fora_campo
               from public.candidatos_registos r left join public.perfis pr on pr.id = r.feito_por
              where not r.removido and (r.feito_em at time zone 'Africa/Maputo')::date between v_de and v_ate group by 1, 2, 3) x));
end $function$;

revoke all on function public.candidatos_lista(), public.candidato_registos(text), public.gravar_candidato_registo(jsonb),
  public.aprovar_candidato_registo(uuid, boolean, text, timestamptz), public.remover_candidato_registo(uuid), public.painel_candidatos(date, date) from public, anon;
grant execute on function public.candidatos_lista(), public.candidato_registos(text), public.gravar_candidato_registo(jsonb),
  public.aprovar_candidato_registo(uuid, boolean, text, timestamptz), public.remover_candidato_registo(uuid), public.painel_candidatos(date, date) to authenticated;
