-- v348 (07/12/2026, Valdo): na validação dos campos 2027, quando o campo fica condicional ou não validado, mede-se a área,
-- diz-se o motivo e respondem-se os critérios: fonte de água, campo limpo, protocolo ambiental (queimada para limpar: proibido)
-- e protocolo de limpeza (corte de árvores com DAP acima de 12 cm: proibido).
-- As versões da app em cache (sem «criterios») continuam a gravar como antes.
alter table public.candidatos_registos add column if not exists criterios jsonb;

create or replace function public.gravar_candidato_registo(p jsonb)
 returns json
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_papel text := privado.meu_papel(); v_id uuid := (p->>'id')::uuid; v_cand text := p->>'candidato_id'; c record; cc record;
  v_est text := p->>'estado'; v_mot text := nullif(p->>'motivo', ''); v_pol jsonb; f text; v_fotos text[] := '{}'; v_tipo text;
  v_lat float8 := (p->>'lat')::float8; v_lon float8 := (p->>'lon')::float8; v_dist numeric; v_area numeric;
  v_crit jsonb; v_novo boolean := p ? 'criterios';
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
  -- critérios (app v348): água, limpo, queimada, corte
  if jsonb_typeof(p->'criterios') = 'object' then
    v_crit := jsonb_strip_nulls(jsonb_build_object('agua', p->'criterios'->>'agua', 'limpo', p->'criterios'->>'limpo',
      'queimada', p->'criterios'->>'queimada', 'corte', p->'criterios'->>'corte'));
    if coalesce(v_crit->>'agua', 'sim') not in ('sim', 'nao') or coalesce(v_crit->>'limpo', 'sim') not in ('sim', 'parte', 'nao')
       or coalesce(v_crit->>'queimada', 'nao') not in ('sim', 'nao') or coalesce(v_crit->>'corte', 'nao') not in ('sim', 'nao') then
      raise exception 'Critérios inválidos'; end if;
    if v_crit = '{}'::jsonb then v_crit := null; end if;
  end if;
  if v_novo and v_est in ('nao_validado', 'condicional') then
    if v_pol is null then raise exception 'Falta o polígono do campo'; end if;
    if v_crit is null or not (v_crit ?& array['agua', 'limpo', 'queimada', 'corte']) then raise exception 'Responda aos quatro critérios'; end if;
  end if;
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
    lat, lon, precisao_m, dist_m, fotos, fotos_origem, observacao, feito_por, papel, feito_em, aprovacao, criterios)
  values (v_id, v_cand, v_tipo, v_est, v_mot, case when v_mot is not null then nullif(trim(coalesce(p->>'motivo_texto', '')), '') end,
    case when v_est = 'condicional' then trim(p->>'condicao') end, v_pol, v_area, (p->>'precisao_medicao')::numeric,
    v_lat, v_lon, (p->>'precisao_m')::numeric, v_dist, v_fotos, case when jsonb_typeof(p->'fotos_origem') = 'object' then p->'fotos_origem' end,
    nullif(trim(coalesce(p->>'observacao', '')), ''), auth.uid(), v_papel, coalesce((p->>'feito_em')::timestamptz, now()),
    case when v_tipo = 'preliminar' then 'por_aprovar' end, v_crit);
  return json_build_object('ok', true, 'dist_m', v_dist, 'tipo', v_tipo);
end $function$;

create or replace function public.candidato_registos(p_cand text)
 returns json
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare v_papel text := privado.meu_papel();
begin
  if v_papel is null or v_papel in ('cliente', 'oficial_me') then return '[]'::json; end if;
  return coalesce((select json_agg(x order by x.feito_em desc) from (
    select r.id, r.tipo, r.estado, r.motivo, r.motivo_texto, r.condicao, r.area_m2, r.poligono, r.lat, r.lon, r.precisao_m, r.dist_m, r.observacao, r.feito_em,
           pr.nome quem, r.papel, r.feito_por = auth.uid() meu, r.aprovacao, r.aprovado_em, pa.nome aprovado_por, r.aprovacao_motivo, r.criterios,
           case when v_papel = 'activista' and r.feito_por <> auth.uid() then '{}'::text[] else r.fotos end fotos
      from public.candidatos_registos r left join public.perfis pr on pr.id = r.feito_por left join public.perfis pa on pa.id = r.aprovado_por
     where r.candidato_id = p_cand and not r.removido
       and (v_papel <> 'activista' or r.feito_por = auth.uid() or r.tipo = 'tecnico')) x), '[]'::json);
end $function$;
