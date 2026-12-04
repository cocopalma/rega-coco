-- v331 conector (04/12/2026, Valdo: «Coloca no conector as evidências e as avaliações das áreas de expansão»)
-- api_painel: tipos expansao_areas (estado de hoje de cada área) e expansao_registos (avaliações no campo e trabalho registado, no período).
-- api_foto_ok: abre as fotografias das avaliações e do trabalho nas áreas de expansão.
do $do$
declare d text; novo text;
begin
  d := pg_get_functiondef('public.api_painel'::regproc);
  novo := $n$  elsif p_tipo = 'expansao_areas' then
    select coalesce(json_agg(json_build_object(
        'area', e.id, 'nome', e.nome, 'ano', e.ano, 'comunidade', e.comunidade,
        'ha', round(coalesce(e.area_m2, privado.area_poligono_m2(e.poligono))::numeric / 10000, 2),
        'estado', coalesce(e.estado, 'avaliacao'), 'estado_nota', e.estado_condicao, 'estado_em', e.estado_em, 'estado_por', pe.nome,
        'nota', e.nota,
        'avaliacoes', (select count(*) from public.expansao_registos r where r.area_id = e.id and not r.removido),
        'ultima_avaliacao', (select max(r.feito_em) from public.expansao_registos r where r.area_id = e.id and not r.removido),
        'trabalhos_registados', (select count(*) from public.expansao_evidencias v where v.area_id = e.id and not v.removido),
        'ultimo_trabalho', (select max(v.feito_em) from public.expansao_evidencias v where v.area_id = e.id and not v.removido))
        order by e.nome), '[]'::json)
      into r
      from public.areas_expansao e left join public.perfis pe on pe.id = e.estado_por
     where not coalesce(e.removida, false);
  elsif p_tipo = 'expansao_registos' then
    select coalesce(json_agg(to_json(x) order by x.feito_em desc), '[]'::json) into r from (
      select 'avaliacao'::text as registo, g.id, g.area_id, e.nome as area, e.comunidade, g.feito_em, pr.nome as quem,
             g.lat, g.lon, g.precisao_m, coalesce(g.dist_m, privado.dist_poligono_m(g.lat, g.lon, e.poligono)) as dist_m,
             null::text as trabalho, null::text as trabalho_outro, g.notas as observacao,
             g.limpeza, g.limpeza_garantida, g.ha_limpos, g.ha_possiveis, g.area_limpa_m2, g.area_total_m2,
             g.agua, g.agua_quem, g.agua_prazo, g.agua_obs, g.dono, g.dono_situacao, g.falta, g.prazo,
             (g.poligono_limpo is not null) as mediu_parte_limpa, (g.poligono_total is not null) as mediu_area_total, g.fotos
        from public.expansao_registos g join public.areas_expansao e on e.id = g.area_id and not coalesce(e.removida, false)
        left join public.perfis pr on pr.id = g.perfil_id
       where not g.removido
         and (p_de is null or (g.feito_em at time zone 'Africa/Maputo')::date >= p_de)
         and (p_ate is null or (g.feito_em at time zone 'Africa/Maputo')::date <= p_ate)
      union all
      select 'trabalho', v.id, v.area_id, e.nome, e.comunidade, v.feito_em, pr.nome,
             v.lat, v.lon, v.precisao_m, v.dist_m, v.tipo, v.tipo_outro, v.observacao,
             null, null, null::numeric, null::numeric, null::numeric, null::numeric,
             null, null, null::date, null, null, null, null, null::date, null::boolean, null::boolean, v.fotos
        from public.expansao_evidencias v join public.areas_expansao e on e.id = v.area_id and not coalesce(e.removida, false)
        left join public.perfis pr on pr.id = v.perfil_id
       where not v.removido
         and (p_de is null or (v.feito_em at time zone 'Africa/Maputo')::date >= p_de)
         and (p_ate is null or (v.feito_em at time zone 'Africa/Maputo')::date <= p_ate)) x;
  else
    raise exception 'Tipo desconhecido';$n$;
  if position($a$  else
    raise exception 'Tipo desconhecido';$a$ in d) = 0 then raise exception 'api_painel: ponto de inserção não encontrado'; end if;
  d := replace(d, $a$  else
    raise exception 'Tipo desconhecido';$a$, novo);
  execute d;

  d := pg_get_functiondef('public.api_foto_ok'::regproc);
  novo := $n$or exists (select 1 from public.inventarios_morbidas i where not coalesce(i.removido, false) and c in (i.foto_campo, i.foto_equipa))
       or exists (select 1 from public.expansao_registos g where not g.removido and c = any(g.fotos))
       or exists (select 1 from public.expansao_evidencias v where not v.removido and c = any(v.fotos));$n$;
  if position($a$or exists (select 1 from public.inventarios_morbidas i where not coalesce(i.removido, false) and c in (i.foto_campo, i.foto_equipa));$a$ in d) = 0 then
    raise exception 'api_foto_ok: ponto de inserção não encontrado'; end if;
  d := replace(d, $a$or exists (select 1 from public.inventarios_morbidas i where not coalesce(i.removido, false) and c in (i.foto_campo, i.foto_equipa));$a$, novo);
  execute d;
end $do$;
