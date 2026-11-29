-- v288 (29/11/2026, Valdo: «uma única manutenção… a diferença é o que vai se registar de manutenção nesses campos»; «Sim»):
-- a cava-roda e o mulching (manutenção) registam-se em qualquer campo activo, também nos campos sem activista
-- (146 dos 152 campos de Quiwia e Farol que passam a activos não têm activista). Num campo sem activista quem regista é o técnico,
-- o supervisor ou o gestor: o registo fica sem equipa (activista_id null), sem início do dia nem horas extras (a hora limite vale).
-- Precisa de v288_todos_os_campos.sql. Só muda: actividades_campo.activista_id aceita null; gravar_actividade; as duas listas.

alter table public.actividades_campo alter column activista_id drop not null;

create or replace function public.gravar_actividade(p jsonb)
 returns json language plpgsql security definer set search_path to '' as $function$
declare
  v_id uuid := (p->>'id')::uuid; v_area text := p->>'area_id'; v_act uuid := nullif(p->>'activista_id', '')::uuid;
  v_ent timestamptz := (p->>'entrada_em')::timestamptz; v_sai timestamptz := (p->>'saida_em')::timestamptz;
  v_cav int := coalesce((p->>'cavaroda')::int, 0); v_mul int := coalesce((p->>'mulching')::int, 0);
  v_mot text := p->>'motivo'; v_mtx text := nullif(trim(coalesce(p->>'motivo_texto', '')), '');
  v_mtec text := nullif(trim(coalesce(p->>'motivo_tecnico', '')), ''); v_apoio uuid := nullif(p->>'apoio_id', '')::uuid;
  v_papel text := privado.meu_papel(); v_meu uuid; v_d date; v_hoje date := (now() at time zone 'Africa/Maputo')::date;
  a record; n int; uc int; um int; nc int; nm int; v_man uuid; v_pess int := nullif(p->>'pessoas', '')::int;
begin
  if v_id is null or v_area is null or v_ent is null or v_sai is null then raise exception 'Dados em falta'; end if;
  if exists (select 1 from public.actividades_campo x where x.id = v_id) then return json_build_object('id', v_id, 'ja', true); end if;
  select ar.id, ar.activista_id, ar.comunidade, ar.activa into a from public.areas ar where ar.id = v_area;
  if a.id is null then raise exception 'Campo não encontrado'; end if;
  if v_act is null then
    -- campo sem equipa: técnico, supervisor ou gestor que vêem o campo (ou que gerem a manutenção dessa comunidade)
    if a.activista_id is not null then raise exception 'Dados em falta'; end if;
    if v_papel not in ('tecnico', 'supervisor', 'gestor') or coalesce(privado.so_teste(), false) then raise exception 'sem acesso'; end if;
    if not (privado.ve_area(null, a.comunidade)
            or (coalesce(privado.manut_acesso(), '') in ('escreve', 'regista')
                and exists (select 1 from public.manutencao_comunidades c where c.comunidade = a.comunidade)))
      then raise exception 'sem acesso'; end if;
  elsif v_papel = 'activista' then
    select pf.activista_id into v_meu from public.perfis pf where pf.id = auth.uid();
    if v_meu is distinct from v_act then raise exception 'sem acesso'; end if;
  elsif v_papel in ('tecnico', 'supervisor', 'gestor') then
    if not (privado.rega_pela_equipa(v_act) or privado.regista_por(v_act)) then raise exception 'sem acesso'; end if;
    if v_mtec is null or length(v_mtec) < 3 then raise exception 'Escreva porque regista pela equipa'; end if;
  else raise exception 'sem acesso'; end if;
  if a.activista_id is distinct from v_act and not exists (
       select 1 from public.apoios ap where ap.id = v_apoio and ap.ajuda_activista_id = v_act and v_area = any (ap.area_ids)
         and (v_ent at time zone 'Africa/Maputo')::date >= ap.inicio
         and (ap.terminado_em is null or (v_ent at time zone 'Africa/Maputo')::date <= (ap.terminado_em at time zone 'Africa/Maputo')::date))
    then raise exception 'Este campo não é da lista da equipa'; end if;
  if v_mot is null or v_mot <> all (array['tuk_tuk','avaria_tuk_tuk','avaria_camiao','sem_agua','chuva','material','outro','rega_desligada']) then raise exception 'Escolha o motivo'; end if;
  if v_mot in ('outro', 'material') and (v_mtx is null or length(v_mtx) < 3) then raise exception 'Escreva o motivo'; end if;
  v_d := (v_ent at time zone 'Africa/Maputo')::date;
  if v_d < v_hoje - 7 or v_d > v_hoje + 1 then raise exception 'Data inválida'; end if;
  if not privado.pode_comecar(v_act, v_ent) then raise exception 'Depois da hora limite só se começa a cava-roda e o mulching com horas extras activadas pelo técnico, pelo supervisor ou pelo gestor'; end if;
  if v_sai < v_ent then raise exception 'A saída é antes da entrada'; end if;
  if coalesce(p->>'foto_entrada', '') = '' or coalesce(p->>'foto_durante', '') = '' or coalesce(p->>'foto_saida', '') = '' then raise exception 'Faltam fotografias'; end if;
  n := privado.manut_plantas(v_area);
  if v_cav < 0 or v_mul < 0 or v_cav > 20000 or v_mul > 20000 then raise exception 'Número inválido'; end if;
  if v_cav + v_mul < 1 then raise exception 'Escreva as plantas com cava-roda ou com mulching'; end if;
  if n > 0 and (v_cav > greatest(n, coalesce((select ar.instaladas from public.areas ar where ar.id = v_area), 0)) or v_mul > greatest(n, coalesce((select ar.instaladas from public.areas ar where ar.id = v_area), 0)))
    then raise exception 'Mais plantas do que as % instaladas no campo', greatest(n, coalesce((select ar.instaladas from public.areas ar where ar.id = v_area), 0)); end if;
  if v_pess is not null and (v_pess < 1 or v_pess > 30) then raise exception 'Número de pessoas inválido'; end if;
  for k in 0..1 loop
    if (p->>(case k when 0 then 'entrada_lat' else 'saida_lat' end)) is not null
       and (((p->>(case k when 0 then 'entrada_lat' else 'saida_lat' end))::double precision not between -12 and -9)
         or ((p->>(case k when 0 then 'entrada_lon' else 'saida_lon' end))::double precision not between 39 and 41.5))
      then raise exception 'Ponto fora da zona'; end if;
  end loop;

  insert into public.actividades_campo (id, area_id, activista_id, data, motivo, motivo_texto, motivo_tecnico, apoio_id,
    entrada_em, entrada_lat, entrada_lon, entrada_precisao_m, entrada_dist_m, saida_em, saida_lat, saida_lon, saida_precisao_m, saida_dist_m,
    pessoas, cavaroda, mulching, plantas_campo, foto_entrada, foto_durante, foto_saida, observacao, user_id, papel)
  values (v_id, v_area, v_act, v_d, v_mot, v_mtx, case when v_papel = 'activista' or v_act is null then null else v_mtec end, v_apoio,
    v_ent, (p->>'entrada_lat')::double precision, (p->>'entrada_lon')::double precision, (p->>'entrada_precisao_m')::int, (p->>'entrada_dist_m')::int,
    v_sai, (p->>'saida_lat')::double precision, (p->>'saida_lon')::double precision, (p->>'saida_precisao_m')::int, (p->>'saida_dist_m')::int,
    v_pess, v_cav, v_mul, n, p->>'foto_entrada', p->>'foto_durante', p->>'foto_saida', nullif(trim(coalesce(p->>'observacao', '')), ''), auth.uid(), v_papel);

  if v_act is not null and v_papel <> 'activista' and not exists (select 1 from public.jornadas j where j.activista_id = v_act and j.data = v_d and not j.teste) then
    insert into public.jornadas (id, activista_id, data, pessoas, inicio_em, teste) values (gen_random_uuid(), v_act, v_d, coalesce(v_pess, 1), v_ent, false);
  end if;

  if n > 0 and exists (select 1 from public.manutencao_comunidades c where c.comunidade = a.comunidade) then
    select r.cavaroda, r.mulching into uc, um from public.manutencao_registos r
      where r.area_id = v_area and not r.removido and privado.manut_conta(r.feito_em) order by r.feito_em desc limit 1;
    nc := least(n, coalesce(uc, 0) + v_cav); nm := least(n, coalesce(um, 0) + v_mul);
    v_man := gen_random_uuid();
    insert into public.manutencao_registos (id, area_id, data, cavaroda, mulching, plantas_campo, pessoas, obs, foto_path, lat, lon, precisao_m, feito_por, feito_em)
    values (v_man, v_area, v_d, nc, nm, n, v_pess,
      'Cava-roda e mulching' || case when v_act is null then ' (sem equipa)' else ' da equipa' end || ': +' || v_cav || ' cava-roda, +' || v_mul || ' mulching',
      'rega-fotos:' || (p->>'foto_saida'), (p->>'saida_lat')::double precision, (p->>'saida_lon')::double precision, (p->>'saida_precisao_m')::int, auth.uid(), v_sai);
    update public.actividades_campo set manut_registo_id = v_man,
      cavaroda_excedente = coalesce(uc, 0) + v_cav - nc, mulching_excedente = coalesce(um, 0) + v_mul - nm where id = v_id;
    if (nc < n or nm < n) then update public.manutencao_feitos set feito = false where area_id = v_area and feito; end if;
  end if;
  return json_build_object('id', v_id, 'manutencao', v_man is not null,
    'excedente', (select json_build_object('cavaroda', x.cavaroda_excedente, 'mulching', x.mulching_excedente) from public.actividades_campo x where x.id = v_id));
end $function$;

create or replace function public.actividades_campo_lista(p_area text)
 returns json language plpgsql stable security definer set search_path to '' as $function$
declare a record; v_papel text := privado.meu_papel(); v_meu uuid;
begin
  select ar.activista_id, ar.comunidade into a from public.areas ar where ar.id = p_area;
  if not found or not privado.le_area(a.activista_id, a.comunidade) then return json_build_object('lista', '[]'::json, 'cavaroda', 0, 'mulching', 0); end if;
  if v_papel = 'activista' then select pf.activista_id into v_meu from public.perfis pf where pf.id = auth.uid(); end if;
  return json_build_object('lista', coalesce((select json_agg(json_build_object('id', x.id, 'data', x.data, 'motivo', x.motivo, 'motivo_texto', x.motivo_texto,
      'motivo_tecnico', x.motivo_tecnico, 'entrada_em', x.entrada_em, 'saida_em', x.saida_em, 'pessoas', x.pessoas,
      'cavaroda', x.cavaroda, 'mulching', x.mulching, 'excedente', x.cavaroda_excedente + x.mulching_excedente, 'manutencao', x.manut_registo_id is not null,
      'equipa', ac.nome, 'quem', pf.nome, 'observacao', x.observacao,
      'foto_entrada', case when v_papel <> 'activista' or x.user_id = auth.uid() then x.foto_entrada end,
      'foto_durante', case when v_papel <> 'activista' or x.user_id = auth.uid() then x.foto_durante end,
      'foto_saida', case when v_papel <> 'activista' or x.user_id = auth.uid() then x.foto_saida end) order by x.saida_em desc)
    from public.actividades_campo x left join public.activistas ac on ac.id = x.activista_id left join public.perfis pf on pf.id = x.user_id
    where x.area_id = p_area and not x.removido and x.data >= (now() at time zone 'Africa/Maputo')::date - 60), '[]'::json),
    'cavaroda', (select coalesce(sum(x.cavaroda), 0) from public.actividades_campo x where x.area_id = p_area and not x.removido),
    'mulching', (select coalesce(sum(x.mulching), 0) from public.actividades_campo x where x.area_id = p_area and not x.removido));
end $function$;

create or replace function public.painel_actividades(p_de date, p_ate date)
 returns json language plpgsql stable security definer set search_path to '' as $function$
declare v_papel text := privado.meu_papel();
begin
  if v_papel is null or v_papel not in ('gestor', 'director', 'me', 'supervisor', 'tecnico', 'cliente') then return null; end if;
  return coalesce((select json_agg(json_build_object('id', x.id, 'data', x.data, 'area_id', x.area_id, 'produtor', ar.produtor,
      'comunidade', ar.comunidade, 'zona', ar.zona, 'equipa', ac.nome, 'activista_id', x.activista_id, 'tecnico', ac.tecnico, 'supervisor', ac.supervisor,
      'motivo', x.motivo, 'motivo_texto', x.motivo_texto, 'motivo_tecnico', x.motivo_tecnico, 'entrada_em', x.entrada_em, 'saida_em', x.saida_em,
      'pessoas', x.pessoas, 'cavaroda', x.cavaroda, 'mulching', x.mulching, 'plantas_campo', x.plantas_campo,
      'excedente', x.cavaroda_excedente + x.mulching_excedente, 'manutencao', x.manut_registo_id is not null, 'quem', pf.nome,
      'foto_entrada', case when v_papel <> 'cliente' then x.foto_entrada end, 'foto_durante', case when v_papel <> 'cliente' then x.foto_durante end,
      'foto_saida', case when v_papel <> 'cliente' then x.foto_saida end) order by x.data desc, x.saida_em desc)
    from public.actividades_campo x join public.areas ar on ar.id = x.area_id left join public.activistas ac on ac.id = x.activista_id
      left join public.perfis pf on pf.id = x.user_id
    where not x.removido and (p_de is null or x.data >= p_de) and (p_ate is null or x.data <= p_ate)), '[]'::json);
end $function$;
