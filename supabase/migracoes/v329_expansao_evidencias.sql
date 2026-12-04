-- v329 (04/12/2026, Valdo): evidência georeferenciada do trabalho nas áreas de expansão, visível no mapa da app.
-- Decisões do Valdo (04/12, 07:17): regista-se sempre, mesmo fora da área; a pessoa é avisada de que está fora e a posição onde está
-- fica gravada; no mapa vê-se que o registo foi feito fora da área e a que distância. Tipos: limpeza, demarcação, reunião com o dono,
-- visita, outro (sem «abertura de furo ou poço»). As avaliações também passam a exigir o GPS no momento e a aparecer como ponto no mapa.
-- Fotografias carimbadas com a data e a coordenada (na app).

-- distância (m) de um ponto ao limite de uma área: 0 dentro; fora, à linha mais próxima (como distPoligono na app)
create or replace function privado.dist_poligono_m(p_lat double precision, p_lon double precision, p jsonb)
 returns numeric language plpgsql immutable set search_path to ''
as $function$
declare n int; i int; kx float8; ky float8 := 110540; xa float8; ya float8; xb float8; yb float8; dx float8; dy float8; l2 float8; t float8; best float8 := 'Infinity';
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) < 3 or p_lat is null or p_lon is null then return null; end if;
  if privado.ponto_no_poligono(p_lon, p_lat, p) then return 0; end if;
  n := jsonb_array_length(p); kx := 111320 * cos(radians(p_lat));
  for i in 0 .. n - 1 loop
    xa := ((p->i->>0)::float8 - p_lon) * kx; ya := ((p->i->>1)::float8 - p_lat) * ky;
    xb := ((p->((i + 1) % n)->>0)::float8 - p_lon) * kx; yb := ((p->((i + 1) % n)->>1)::float8 - p_lat) * ky;
    dx := xb - xa; dy := yb - ya; l2 := dx * dx + dy * dy;
    t := case when l2 > 0 then greatest(0, least(1, -(xa * dx + ya * dy) / l2)) else 0 end;
    best := least(best, sqrt((xa + t * dx) ^ 2 + (ya + t * dy) ^ 2));
  end loop;
  return round(best::numeric, 1);
end $function$;

create table if not exists public.expansao_evidencias (
  id uuid primary key,
  area_id text not null references public.areas_expansao(id),
  feito_em timestamptz not null,
  perfil_id uuid not null,
  tipo text not null check (tipo in ('limpeza', 'demarcacao', 'reuniao_dono', 'visita', 'outro')),
  tipo_outro text, observacao text,
  lat double precision not null, lon double precision not null, precisao_m numeric,
  dist_m numeric,                       -- 0 = dentro da área; > 0 = fora, a essa distância da borda
  fotos text[] not null default '{}', fotos_origem jsonb,
  removido boolean not null default false, removido_em timestamptz, removido_por uuid,
  criado_em timestamptz not null default now()
);
alter table public.expansao_evidencias enable row level security;
create index if not exists expansao_evidencias_area on public.expansao_evidencias (area_id, feito_em desc);
drop trigger if exists guarda_so_teste on public.expansao_evidencias;
create trigger guarda_so_teste before insert or update or delete on public.expansao_evidencias for each row execute function privado.guarda_so_teste();

alter table public.expansao_registos add column if not exists dist_m numeric, add column if not exists fotos_origem jsonb;

create or replace function public.gravar_evidencia_expansao(p jsonb)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare v_id uuid := (p->>'id')::uuid; v_area text := p->>'area_id'; v_pol jsonb; f text; v_fotos text[] := '{}';
  v_lat float8 := (p->>'lat')::float8; v_lon float8 := (p->>'lon')::float8; v_dist numeric; v_tipo text := p->>'tipo';
begin
  if not privado.regista_expansao() then raise exception 'Só o técnico, o supervisor e o gestor registam o trabalho na área'; end if;
  if exists (select 1 from public.expansao_evidencias where id = v_id) then return json_build_object('ja', true); end if;
  select poligono into v_pol from public.areas_expansao where id = v_area and not removida;
  if not found then raise exception 'Área de expansão não encontrada'; end if;
  if coalesce(v_tipo, '') not in ('limpeza', 'demarcacao', 'reuniao_dono', 'visita', 'outro') then raise exception 'Escolha o tipo de trabalho'; end if;
  if v_tipo = 'outro' and length(trim(coalesce(p->>'tipo_outro', ''))) < 3 then raise exception 'Escreva que trabalho foi feito'; end if;
  if v_lat is null or v_lon is null then raise exception 'Sem posição do GPS: o registo precisa da posição onde está'; end if;
  if v_lat not between -12 and -9 or v_lon not between 39 and 41.5 then raise exception 'A posição está fora da zona do projecto'; end if;
  for f in select jsonb_array_elements_text(coalesce(p->'fotos', '[]'::jsonb)) loop
    if f not like auth.uid()::text || '/expev-%' then raise exception 'Fotografia inválida'; end if;
    v_fotos := v_fotos || f;
  end loop;
  if coalesce(array_length(v_fotos, 1), 0) < 1 then raise exception 'Falta a fotografia'; end if;
  if array_length(v_fotos, 1) > 4 then raise exception 'No máximo 4 fotografias'; end if;
  v_dist := privado.dist_poligono_m(v_lat, v_lon, v_pol);
  insert into public.expansao_evidencias (id, area_id, feito_em, perfil_id, tipo, tipo_outro, observacao, lat, lon, precisao_m, dist_m, fotos, fotos_origem)
  values (v_id, v_area, coalesce((p->>'feito_em')::timestamptz, now()), auth.uid(), v_tipo,
    case when v_tipo = 'outro' then trim(p->>'tipo_outro') end, nullif(trim(coalesce(p->>'observacao', '')), ''),
    v_lat, v_lon, (p->>'precisao_m')::numeric, v_dist, v_fotos, case when jsonb_typeof(p->'fotos_origem') = 'object' then p->'fotos_origem' end);
  return json_build_object('ok', true, 'dist_m', v_dist);
end $function$;

create or replace function public.remover_evidencia_expansao(p_id uuid)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare n int;
begin
  update public.expansao_evidencias set removido = true, removido_em = now(), removido_por = auth.uid()
   where id = p_id and not removido
     and ((perfil_id = auth.uid() and feito_em > now() - interval '7 days') or privado.estado_expansao());
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Só quem registou (até 7 dias) ou o gestor pode remover'; end if;
  return json_build_object('removido', true);
end $function$;

-- pontos do mapa: trabalho registado e avaliações com GPS (das áreas que não foram retiradas)
create or replace function public.expansao_pontos()
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel();
begin
  if v_papel is null or v_papel = 'activista' then return '[]'::json; end if;
  return coalesce((select json_agg(x order by x.feito_em desc) from (
      select v.id, v.area_id, v.tipo, v.tipo_outro, v.observacao, v.feito_em, pr.nome quem, v.perfil_id = auth.uid() meu,
             v.lat, v.lon, v.precisao_m, v.dist_m, v.fotos
        from public.expansao_evidencias v join public.areas_expansao e on e.id = v.area_id and not e.removida
        left join public.perfis pr on pr.id = v.perfil_id
       where not v.removido
      union all
      select r.id, r.area_id, 'avaliacao', null, r.notas, r.feito_em, pr.nome, r.perfil_id = auth.uid(),
             r.lat, r.lon, r.precisao_m, coalesce(r.dist_m, privado.dist_poligono_m(r.lat, r.lon, e.poligono)), r.fotos
        from public.expansao_registos r join public.areas_expansao e on e.id = r.area_id and not e.removida
        left join public.perfis pr on pr.id = r.perfil_id
       where not r.removido and r.lat is not null and r.lon is not null) x), '[]'::json);
end $function$;

-- avaliação: guarda a distância à área e a origem das fotografias (o resto como na v311; as versões em cache sem GPS continuam a gravar)
create or replace function public.gravar_registo_expansao(p jsonb)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare v_id uuid := (p->>'id')::uuid; v_area text := p->>'area_id'; f text; v_fotos text[] := '{}'; k text; v_pol jsonb;
begin
  if not privado.regista_expansao() then raise exception 'Só o técnico, o supervisor e o gestor registam a avaliação da área'; end if;
  if exists (select 1 from public.expansao_registos where id = v_id) then return json_build_object('ja', true); end if;
  select poligono into v_pol from public.areas_expansao where id = v_area and not removida;
  if not found then raise exception 'Área de expansão não encontrada'; end if;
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
    poligono_limpo, area_limpa_m2, poligono_total, area_total_m2, precisao_medicao, dist_m, fotos_origem)
  values (v_id, v_area, coalesce((p->>'feito_em')::timestamptz, now()), auth.uid(), (p->>'lat')::float8, (p->>'lon')::float8, (p->>'precisao_m')::numeric,
    p->>'limpeza', nullif(p->>'limpeza_garantida', ''), (p->>'ha_limpos')::numeric, (p->>'ha_possiveis')::numeric,
    p->>'agua', nullif(p->>'agua_quem', ''), (p->>'agua_prazo')::date, nullif(trim(coalesce(p->>'agua_obs', '')), ''),
    nullif(trim(coalesce(p->>'dono', '')), ''), nullif(p->>'dono_situacao', ''), nullif(trim(coalesce(p->>'falta', '')), ''), (p->>'prazo')::date,
    nullif(trim(coalesce(p->>'notas', '')), ''), v_fotos,
    case when jsonb_typeof(p->'poligono_limpo') = 'array' then p->'poligono_limpo' end, (p->>'area_limpa_m2')::numeric,
    case when jsonb_typeof(p->'poligono_total') = 'array' then p->'poligono_total' end, (p->>'area_total_m2')::numeric, (p->>'precisao_medicao')::numeric,
    privado.dist_poligono_m((p->>'lat')::float8, (p->>'lon')::float8, v_pol), case when jsonb_typeof(p->'fotos_origem') = 'object' then p->'fotos_origem' end);
  return json_build_object('ok', true);
end $function$;

-- histórico das avaliações com a distância (o resto como na v311)
create or replace function public.registos_expansao(p_area text)
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel();
begin
  if v_papel is null or v_papel = 'activista' then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('id', r.id, 'feito_em', r.feito_em, 'quem', pr.nome, 'meu', r.perfil_id = auth.uid(),
      'limpeza', r.limpeza, 'limpeza_garantida', r.limpeza_garantida, 'ha_limpos', r.ha_limpos, 'ha_possiveis', r.ha_possiveis,
      'agua', r.agua, 'agua_quem', r.agua_quem, 'agua_prazo', r.agua_prazo, 'agua_obs', r.agua_obs, 'dono', r.dono, 'dono_situacao', r.dono_situacao,
      'falta', r.falta, 'prazo', r.prazo, 'notas', r.notas, 'fotos', r.fotos, 'lat', r.lat, 'lon', r.lon, 'precisao_m', r.precisao_m, 'dist_m', r.dist_m,
      'poligono_limpo', r.poligono_limpo, 'area_limpa_m2', r.area_limpa_m2, 'poligono_total', r.poligono_total, 'area_total_m2', r.area_total_m2) order by r.feito_em desc)
    from public.expansao_registos r left join public.perfis pr on pr.id = r.perfil_id
    where r.area_id = p_area and not r.removido), '[]'::json);
end $function$;

revoke all on function public.gravar_evidencia_expansao(jsonb), public.remover_evidencia_expansao(uuid), public.expansao_pontos(),
  public.gravar_registo_expansao(jsonb), public.registos_expansao(text) from public, anon;
grant execute on function public.gravar_evidencia_expansao(jsonb), public.remover_evidencia_expansao(uuid), public.expansao_pontos(),
  public.gravar_registo_expansao(jsonb), public.registos_expansao(text) to authenticated;
revoke all on function privado.dist_poligono_m(double precision, double precision, jsonb) from public, anon;
grant execute on function privado.dist_poligono_m(double precision, double precision, jsonb) to authenticated;
