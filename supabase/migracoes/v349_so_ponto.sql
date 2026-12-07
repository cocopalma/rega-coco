-- v349 (07/12/2026, Valdo): campo sujo onde não se pode andar à volta: regista-se só um ponto (o GPS da visita), a fotografia
-- e o telefone do produtor (reunião de coordenação de 07/12: o call center liga depois a confirmar a limpeza).
-- Prazo da validação condicional: 15/01/2027 (antes 31/01/2027).
alter table public.candidatos_registos add column if not exists so_ponto boolean not null default false;
alter table public.candidatos_registos add column if not exists telefone_produtor text;
update public.config set valor = to_jsonb('2027-01-15'::text) where chave = 'candidatos_prazo_condicional';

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
  v_so boolean := coalesce((p->>'so_ponto')::boolean, false); v_tel text := nullif(regexp_replace(coalesce(p->>'telefone_produtor', ''), '\D', '', 'g'), '');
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
  -- v349: campo sujo onde não se pode andar à volta: fica só o ponto (GPS), a fotografia e o telefone do produtor
  if v_so then
    if v_est not in ('nao_validado', 'condicional') then raise exception 'Só o ponto vale para condicional e não validado'; end if;
    if coalesce(v_crit->>'limpo', '') <> 'nao' then raise exception 'Só o ponto vale quando o campo está sujo'; end if;
    if v_tel is null or length(v_tel) not between 9 and 12 then raise exception 'Escreva o telefone do produtor'; end if;
    v_pol := null; v_area := null;
  end if;
  if v_novo and v_est in ('nao_validado', 'condicional') then
    if v_pol is null and not v_so then raise exception 'Falta o polígono do campo'; end if;
    if v_crit is null or not (v_crit ?& array['agua', 'limpo', 'queimada', 'corte']) then raise exception 'Responda aos quatro critérios'; end if;
  end if;
  if v_est = 'nao_validado' then
    if v_pol is null and not v_so then raise exception 'Falta o polígono do campo'; end if;
    if v_mot is null then raise exception 'Escolha o motivo'; end if;
    if v_mot = 'outro' and length(trim(coalesce(p->>'motivo_texto', ''))) < 3 then raise exception 'Escreva o motivo'; end if;
  else v_mot := null; end if;
  if v_est = 'condicional' and length(trim(coalesce(p->>'condicao', ''))) < 3 then raise exception 'Escreva qual é a condição'; end if;
  if v_est in ('nao_validado', 'condicional') and coalesce(array_length(v_fotos, 1), 0) < 1 then raise exception 'Falta a fotografia'; end if;
  if v_tipo = 'preliminar' then
    if v_pol is null and not v_so then raise exception 'Falta o polígono do campo'; end if;
    if coalesce(array_length(v_fotos, 1), 0) < 1 then raise exception 'Falta a fotografia'; end if;
  end if;
  if v_pol is null and v_est = 'validado' then
    select a.poligono into v_pol from public.areas a where a.campanha = 2027 and upper(a.id) like upper(coalesce(c.navuna_ref, c.id)) || '-%' and a.poligono is not null order by a.id limit 1;
    v_dist := privado.dist_poligono_m(v_lat, v_lon, v_pol); v_pol := null;
  else v_dist := privado.dist_poligono_m(v_lat, v_lon, v_pol); end if;
  insert into public.candidatos_registos (id, candidato_id, tipo, estado, motivo, motivo_texto, condicao, poligono, area_m2, precisao_medicao,
    lat, lon, precisao_m, dist_m, fotos, fotos_origem, observacao, feito_por, papel, feito_em, aprovacao, criterios, so_ponto, telefone_produtor)
  values (v_id, v_cand, v_tipo, v_est, v_mot, case when v_mot is not null then nullif(trim(coalesce(p->>'motivo_texto', '')), '') end,
    case when v_est = 'condicional' then trim(p->>'condicao') end, v_pol, v_area, (p->>'precisao_medicao')::numeric,
    v_lat, v_lon, (p->>'precisao_m')::numeric, v_dist, v_fotos, case when jsonb_typeof(p->'fotos_origem') = 'object' then p->'fotos_origem' end,
    nullif(trim(coalesce(p->>'observacao', '')), ''), auth.uid(), v_papel, coalesce((p->>'feito_em')::timestamptz, now()),
    case when v_tipo = 'preliminar' then 'por_aprovar' end, v_crit, v_so, case when v_so then v_tel end);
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
           pr.nome quem, r.papel, r.feito_por = auth.uid() meu, r.aprovacao, r.aprovado_em, pa.nome aprovado_por, r.aprovacao_motivo, r.criterios, r.so_ponto, r.telefone_produtor,
           case when v_papel = 'activista' and r.feito_por <> auth.uid() then '{}'::text[] else r.fotos end fotos
      from public.candidatos_registos r left join public.perfis pr on pr.id = r.feito_por left join public.perfis pa on pa.id = r.aprovado_por
     where r.candidato_id = p_cand and not r.removido
       and (v_papel <> 'activista' or r.feito_por = auth.uid() or r.tipo = 'tecnico')) x), '[]'::json);
end $function$;

-- v349 (07/12/2026, Valdo): produtores da lista de validados que ainda não estão no NAVUNA. O NAVUNA aceita introduzi-los à mão e
-- validar, mas não faz invalidações nem validações condicionais: isso só na Agrotecnia. A app deixa o técnico, o supervisor e o gestor
-- introduzir o nome do produtor (id «APP-xxxxxxxx» feito no telefone). Quando o NAVUNA os tiver, o nome tem de ser igual:
-- a importação diária junta-os pelo nome e pela comunidade (navuna_ref), sem criar outro candidato.
alter table public.candidatos add column if not exists criado_por uuid;
alter table public.candidatos add column if not exists criado_em timestamptz;
alter table public.candidatos add column if not exists navuna_ref text;
alter table public.candidatos add column if not exists foto_bi text;
alter table public.candidatos add column if not exists parecidos text[];

create or replace function privado.nome_norm(t text) returns text language sql immutable set search_path to '' as $$
  select trim(regexp_replace(lower(translate(coalesce(t, ''), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç', 'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')), '\s+', ' ', 'g'))
$$;

-- Nome igual ou parecido (Valdo, 07/12/2026): a app pergunta sempre se é a mesma pessoa. Nome igual na mesma comunidade (homónimos):
-- só com a fotografia do BI do produtor (p_foto_bi). p_parecidos = candidatos que quem registou disse que não são esta pessoa.
create or replace function public.criar_candidato(p_id text, p_nome text, p_comunidade text, p_foto_bi text default null, p_parecidos text[] default null)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel(); v_nome text := trim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g')); d record; v_quem text;
begin
  if v_papel is null or v_papel not in ('tecnico', 'supervisor', 'gestor') or privado.so_teste() then raise exception 'Só o técnico, o supervisor e o gestor introduzem produtores'; end if;
  if coalesce(p_id, '') !~ '^APP-[0-9A-F]{8}$' then raise exception 'Identificador inválido'; end if;
  if exists (select 1 from public.candidatos where id = p_id) then return json_build_object('ja', true, 'id', p_id); end if;
  if length(v_nome) < 5 or array_length(string_to_array(v_nome, ' '), 1) < 2 then raise exception 'Escreva o nome completo do produtor'; end if;
  if not exists (select 1 from public.candidatos_comunidades where comunidade = p_comunidade) or p_comunidade = 'Muangaza' then raise exception 'Escolha a comunidade'; end if;
  if p_foto_bi is not null and p_foto_bi not like auth.uid()::text || '/candbi-%' then raise exception 'Fotografia inválida'; end if;
  select id, nome into d from public.candidatos where activo and comunidade = p_comunidade and privado.nome_norm(nome) = privado.nome_norm(v_nome) limit 1;
  if found and p_foto_bi is null then raise exception 'Há um produtor com o mesmo nome nesta comunidade: % (%). Se é outra pessoa, junte a fotografia do BI', d.nome, d.id; end if;
  select nome into v_quem from public.perfis where id = auth.uid();
  insert into public.candidatos (id, nome, comunidade, data_registo, prioritario, fonte, activo, criado_por, criado_em, foto_bi, parecidos)
  values (p_id, v_nome, p_comunidade, (now() at time zone 'Africa/Maputo')::date, true,
          'Agrotecnia: introduzido à mão por ' || coalesce(v_quem, '?') || ' (ainda não está no NAVUNA)', true, auth.uid(), now(), p_foto_bi,
          nullif(array(select x from unnest(coalesce(p_parecidos, '{}'::text[])) x where exists (select 1 from public.candidatos c where c.id = x)), '{}'::text[]));
  return json_build_object('ok', true, 'id', p_id);
end $function$;
revoke all on function public.criar_candidato(text, text, text, text, text[]) from public, anon;
grant execute on function public.criar_candidato(text, text, text, text, text[]) to authenticated;

create or replace function public.candidatos_comunidades_nomes()
 returns json language sql stable security definer set search_path to ''
as $function$
  select coalesce(json_agg(comunidade order by comunidade), '[]'::json) from public.candidatos_comunidades
   where comunidade <> 'Muangaza' and privado.meu_papel() in ('tecnico', 'supervisor', 'gestor')
$function$;
revoke all on function public.candidatos_comunidades_nomes() from public, anon;
grant execute on function public.candidatos_comunidades_nomes() to authenticated;

CREATE OR REPLACE FUNCTION public.candidatos_lista()
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
           (select a.id from public.areas a where a.campanha = 2027 and upper(a.id) like upper(coalesce(c.navuna_ref, c.id)) || '-%' order by a.id limit 1) area_id,
           (select count(*) from public.candidatos_registos r where r.candidato_id = c.id and not r.removido and r.aprovacao = 'por_aprovar') por_aprovar,
           (select json_build_object('id', r.id, 'tipo', r.tipo, 'estado', r.estado, 'feito_em', r.feito_em, 'quem', pr.nome, 'aprovacao', r.aprovacao, 'dist_m', r.dist_m, 'meu', r.feito_por = auth.uid())
              from public.candidatos_registos r left join public.perfis pr on pr.id = r.feito_por
             where r.candidato_id = c.id and not r.removido order by r.feito_em desc limit 1) ultimo,
           c.criado_por is not null na_app, pc.nome criado_por_nome, c.criado_em, c.navuna_ref, c.parecidos,
           case when v_papel in ('tecnico', 'supervisor', 'gestor') then c.foto_bi end foto_bi
      from public.candidatos c
      left join public.candidatos_comunidades cc on cc.comunidade = c.comunidade
      left join privado.cand_estado() e on e.candidato_id = c.id
      left join public.perfis pc on pc.id = c.criado_por
     where c.activo
       and (v_papel <> 'activista' or (coalesce(cc.com_activistas, c.comunidade) = v_com and privado.cand_fase1(c.comunidade, c.prioritario)))) x), '[]'::json);
end $function$;
