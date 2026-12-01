-- v311 (01/12/2026, Valdo, depois da reunião «Revisão das áreas de expansão de plantio»):
-- 1) ficha de avaliação de cada área de expansão (registar no campo em vez do WhatsApp): limpeza, hectares, água, dono, o que falta, prazo, fotografias;
--    v311 (01/12, Valdo, 18:16): «se uma parte está limpa e a outra não, é importante medir as duas… Não fica apenas discurso»: mede-se
--    na app, andando pela borda, a parte limpa e a área total (limites guardados no registo); «Outras informações»; até 4 fotografias pequenas;
-- 2) estado da área: Em avaliação / Prioritária / Em espera (condição) / Descartada. As descartadas ficam a cinzento no mapa («Coloca só apagada»).
alter table public.areas_expansao
  add column if not exists estado text not null default 'avaliacao',
  add column if not exists estado_condicao text,
  add column if not exists estado_em timestamptz,
  add column if not exists estado_por uuid;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'areas_expansao_estado_check') then
    alter table public.areas_expansao add constraint areas_expansao_estado_check check (estado in ('avaliacao', 'prioritaria', 'espera', 'descartada'));
  end if;
end $$;

create table if not exists public.expansao_estados (
  id bigint generated always as identity primary key,
  area_id text not null references public.areas_expansao(id),
  estado text not null, condicao text, em timestamptz not null default now(), por uuid
);
alter table public.expansao_estados enable row level security;

create table if not exists public.expansao_registos (
  id uuid primary key,
  area_id text not null references public.areas_expansao(id),
  feito_em timestamptz not null,
  perfil_id uuid not null,
  lat double precision, lon double precision, precisao_m numeric,
  limpeza text check (limpeza in ('limpa', 'parcial', 'por_limpar')),
  limpeza_garantida text check (limpeza_garantida in ('sim', 'nao', 'nao_sabe')),
  ha_limpos numeric check (ha_limpos is null or ha_limpos between 0 and 100000),
  ha_possiveis numeric check (ha_possiveis is null or ha_possiveis between 0 and 100000),
  agua text check (agua in ('furo', 'poco', 'linha_agua', 'tanque', 'nenhuma', 'outra')),
  agua_quem text check (agua_quem in ('dono', 'projecto', 'por_decidir')),
  agua_prazo date, agua_obs text,
  dono text, dono_situacao text check (dono_situacao in ('engajado', 'interessado', 'por_contactar', 'nao_interessado')),
  falta text, prazo date, notas text,
  poligono_limpo jsonb, area_limpa_m2 numeric, poligono_total jsonb, area_total_m2 numeric, precisao_medicao numeric,
  fotos text[] not null default '{}',
  removido boolean not null default false, removido_em timestamptz, removido_por uuid,
  criado_em timestamptz not null default now()
);
alter table public.expansao_registos enable row level security;
create index if not exists expansao_registos_area on public.expansao_registos (area_id, feito_em desc);
drop trigger if exists guarda_so_teste on public.expansao_registos;
create trigger guarda_so_teste before insert or update or delete on public.expansao_registos for each row execute function privado.guarda_so_teste();

-- quem regista a avaliação: técnico, supervisor e gestor (sem contas de testes); quem muda o estado: gestor (sem contas de testes)
create or replace function privado.regista_expansao() returns boolean language sql stable security definer set search_path to ''
as $$ select exists (select 1 from public.perfis p where p.id = auth.uid() and p.papel in ('tecnico', 'supervisor', 'gestor') and not coalesce(p.so_teste, false)) $$;
create or replace function privado.estado_expansao() returns boolean language sql stable security definer set search_path to ''
as $$ select exists (select 1 from public.perfis p where p.id = auth.uid() and p.papel = 'gestor' and not coalesce(p.so_teste, false)) $$;

create or replace function public.areas_expansao_lista()
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel();
begin
  if v_papel is null or v_papel = 'activista' then return '[]'::json; end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', e.id, 'nome', e.nome, 'ano', e.ano, 'comunidade', e.comunidade, 'area_m2', e.area_m2, 'nota', e.nota, 'poligono', e.poligono,
      'estado', e.estado, 'estado_condicao', e.estado_condicao, 'estado_em', e.estado_em, 'estado_por', pe.nome,
      'n_registos', (select count(*) from public.expansao_registos r where r.area_id = e.id and not r.removido),
      'ultimo', (select json_build_object('id', r.id, 'feito_em', r.feito_em, 'quem', pr.nome, 'limpeza', r.limpeza, 'limpeza_garantida', r.limpeza_garantida,
                   'ha_limpos', r.ha_limpos, 'ha_possiveis', r.ha_possiveis, 'agua', r.agua, 'agua_quem', r.agua_quem, 'agua_prazo', r.agua_prazo, 'agua_obs', r.agua_obs,
                   'dono', r.dono, 'dono_situacao', r.dono_situacao, 'falta', r.falta, 'prazo', r.prazo, 'notas', r.notas, 'fotos', r.fotos,
                   'poligono_limpo', r.poligono_limpo, 'area_limpa_m2', r.area_limpa_m2, 'poligono_total', r.poligono_total, 'area_total_m2', r.area_total_m2)
                 from public.expansao_registos r left join public.perfis pr on pr.id = r.perfil_id
                 where r.area_id = e.id and not r.removido order by r.feito_em desc limit 1),
      'campos', coalesce((
        select json_agg(json_build_object('id', a.id, 'pr', a.pr, 'area_n', a.area_n, 'produtor', a.produtor, 'comunidade', a.comunidade,
                 'activa', a.activa, 'na_rega', coalesce(a.na_rega, false), 'nao_existe', coalesce(a.nao_existe, false), 'vivas', a.vivas, 'instaladas', a.instaladas,
                 'activista', ac.nome, 'lat', a.latitude, 'lon', a.longitude,
                 'area_m2', round(coalesce(a.area_m2, case when jsonb_typeof(a.poligono) = 'array' and jsonb_array_length(a.poligono) >= 3 then privado.area_poligono_m2(a.poligono) end))) order by coalesce(a.na_rega, false) desc, a.activa desc, a.produtor)
        from public.areas a left join public.activistas ac on ac.id = a.activista_id
        where a.latitude is not null and a.longitude is not null
          and a.latitude between bb.y0 and bb.y1 and a.longitude between bb.x0 and bb.x1
          and privado.ponto_no_poligono_arr(a.longitude, a.latitude, e.poligono)), '[]'::json)) order by e.ano nulls last, e.nome)
    from public.areas_expansao e
    left join public.perfis pe on pe.id = e.estado_por
    cross join lateral (select min((q->>0)::float8) x0, max((q->>0)::float8) x1, min((q->>1)::float8) y0, max((q->>1)::float8) y1 from jsonb_array_elements(e.poligono) q) bb
    where not e.removida), '[]'::json);
end $function$;

create or replace function public.definir_estado_expansao(p_id text, p_estado text, p_condicao text)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare c text := nullif(trim(coalesce(p_condicao, '')), '');
begin
  if not privado.estado_expansao() then raise exception 'Só o gestor pode mudar o estado da área de expansão'; end if;
  if p_estado not in ('avaliacao', 'prioritaria', 'espera', 'descartada') then raise exception 'Estado inválido'; end if;
  if p_estado in ('espera', 'descartada') and length(coalesce(c, '')) < 3 then
    raise exception '%', case when p_estado = 'espera' then 'Escreva a condição' else 'Escreva o motivo' end; end if;
  if not exists (select 1 from public.areas_expansao where id = p_id and not removida) then raise exception 'Área de expansão não encontrada'; end if;
  update public.areas_expansao set estado = p_estado, estado_condicao = c, estado_em = now(), estado_por = auth.uid() where id = p_id;
  insert into public.expansao_estados (area_id, estado, condicao, por) values (p_id, p_estado, c, auth.uid());
  return json_build_object('estado', p_estado);
end $function$;

create or replace function public.gravar_registo_expansao(p jsonb)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare v_id uuid := (p->>'id')::uuid; v_area text := p->>'area_id'; f text; v_fotos text[] := '{}'; k text;
begin
  if not privado.regista_expansao() then raise exception 'Só o técnico, o supervisor e o gestor registam a avaliação da área'; end if;
  if exists (select 1 from public.expansao_registos where id = v_id) then return json_build_object('ja', true); end if;
  if not exists (select 1 from public.areas_expansao where id = v_area and not removida) then raise exception 'Área de expansão não encontrada'; end if;
  if coalesce(p->>'limpeza', '') = '' then raise exception 'Diga se a área está limpa'; end if;
  if coalesce(p->>'agua', '') = '' then raise exception 'Diga que água há na área'; end if;
  for f in select jsonb_array_elements_text(coalesce(p->'fotos', '[]'::jsonb)) loop
    if f not like auth.uid()::text || '/exp-%' then raise exception 'Fotografia inválida'; end if;
    v_fotos := v_fotos || f;
  end loop;
  if coalesce(array_length(v_fotos, 1), 0) > 4 then raise exception 'No máximo 4 fotografias'; end if;
  foreach k in array array['poligono_limpo', 'poligono_total'] loop
    if p ? k and jsonb_typeof(p->k) = 'array' then
      if jsonb_array_length(p->k) < 3 or jsonb_array_length(p->k) > 3000 then raise exception 'Medição da área inválida'; end if;
      if exists (select 1 from jsonb_array_elements(p->k) q where (q->>0)::float8 not between 39 and 41.5 or (q->>1)::float8 not between -12 and -9) then
        raise exception 'Medição da área fora da zona do projecto'; end if;
    end if;
  end loop;
  insert into public.expansao_registos (id, area_id, feito_em, perfil_id, lat, lon, precisao_m, limpeza, limpeza_garantida, ha_limpos, ha_possiveis,
    agua, agua_quem, agua_prazo, agua_obs, dono, dono_situacao, falta, prazo, notas, fotos,
    poligono_limpo, area_limpa_m2, poligono_total, area_total_m2, precisao_medicao)
  values (v_id, v_area, coalesce((p->>'feito_em')::timestamptz, now()), auth.uid(), (p->>'lat')::float8, (p->>'lon')::float8, (p->>'precisao_m')::numeric,
    p->>'limpeza', nullif(p->>'limpeza_garantida', ''), (p->>'ha_limpos')::numeric, (p->>'ha_possiveis')::numeric,
    p->>'agua', nullif(p->>'agua_quem', ''), (p->>'agua_prazo')::date, nullif(trim(coalesce(p->>'agua_obs', '')), ''),
    nullif(trim(coalesce(p->>'dono', '')), ''), nullif(p->>'dono_situacao', ''), nullif(trim(coalesce(p->>'falta', '')), ''), (p->>'prazo')::date,
    nullif(trim(coalesce(p->>'notas', '')), ''), v_fotos,
    case when jsonb_typeof(p->'poligono_limpo') = 'array' then p->'poligono_limpo' end, (p->>'area_limpa_m2')::numeric,
    case when jsonb_typeof(p->'poligono_total') = 'array' then p->'poligono_total' end, (p->>'area_total_m2')::numeric, (p->>'precisao_medicao')::numeric);
  return json_build_object('ok', true);
end $function$;

create or replace function public.registos_expansao(p_area text)
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel();
begin
  if v_papel is null or v_papel = 'activista' then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('id', r.id, 'feito_em', r.feito_em, 'quem', pr.nome, 'meu', r.perfil_id = auth.uid(),
      'limpeza', r.limpeza, 'limpeza_garantida', r.limpeza_garantida, 'ha_limpos', r.ha_limpos, 'ha_possiveis', r.ha_possiveis,
      'agua', r.agua, 'agua_quem', r.agua_quem, 'agua_prazo', r.agua_prazo, 'agua_obs', r.agua_obs, 'dono', r.dono, 'dono_situacao', r.dono_situacao,
      'falta', r.falta, 'prazo', r.prazo, 'notas', r.notas, 'fotos', r.fotos, 'lat', r.lat, 'lon', r.lon,
      'poligono_limpo', r.poligono_limpo, 'area_limpa_m2', r.area_limpa_m2, 'poligono_total', r.poligono_total, 'area_total_m2', r.area_total_m2) order by r.feito_em desc)
    from public.expansao_registos r left join public.perfis pr on pr.id = r.perfil_id
    where r.area_id = p_area and not r.removido), '[]'::json);
end $function$;

create or replace function public.remover_registo_expansao(p_id uuid)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare n int;
begin
  update public.expansao_registos set removido = true, removido_em = now(), removido_por = auth.uid()
   where id = p_id and not removido
     and ((perfil_id = auth.uid() and feito_em > now() - interval '7 days') or privado.estado_expansao());
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Só quem registou (até 7 dias) ou o gestor pode remover'; end if;
  return json_build_object('removido', true);
end $function$;

revoke all on function public.definir_estado_expansao(text, text, text), public.gravar_registo_expansao(jsonb), public.registos_expansao(text), public.remover_registo_expansao(uuid) from public, anon;
grant execute on function public.definir_estado_expansao(text, text, text), public.gravar_registo_expansao(jsonb), public.registos_expansao(text), public.remover_registo_expansao(uuid) to authenticated;
revoke all on function privado.regista_expansao(), privado.estado_expansao() from public, anon;
grant execute on function privado.regista_expansao(), privado.estado_expansao() to authenticated;

-- decisões da reunião de 01/12/2026 (Valdo, 18:14): Nturene e Muangaza descartadas; Quirinde em espera (entra se estiver limpa)
update public.areas_expansao set removida = false, removida_em = null, removida_por = null, removida_motivo = null
 where id in ('exp-muangaza-ali-suale', 'exp2027-quirinde');
update public.areas_expansao set estado = 'descartada', estado_condicao = 'Reunião de 01/12/2026: o proprietário não tem condições de limpar os 20 ha; nada estava limpo. Se o proprietário limpar, entra no projecto.',
  estado_em = now(), estado_por = '8a1b9364-5b17-464a-b30b-f52136036c2f' where id = 'exp-nturene-momade-adremane';
update public.areas_expansao set estado = 'descartada', estado_condicao = 'Reunião de 01/12/2026: descartada (Valdo).',
  estado_em = now(), estado_por = '8a1b9364-5b17-464a-b30b-f52136036c2f' where id = 'exp-muangaza-ali-suale';
update public.areas_expansao set estado = 'espera', estado_condicao = 'Entra se a área estiver limpa (plantio previsto para Fevereiro).',
  estado_em = now(), estado_por = '8a1b9364-5b17-464a-b30b-f52136036c2f' where id = 'exp2027-quirinde';
insert into public.expansao_estados (area_id, estado, condicao, por)
  select id, estado, estado_condicao, estado_por from public.areas_expansao where id in ('exp-nturene-momade-adremane', 'exp-muangaza-ali-suale', 'exp2027-quirinde');
