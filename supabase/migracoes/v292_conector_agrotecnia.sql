-- v292 (29/11/2026, Valdo: «Coloca os dados de agrotecnia no conector»): o conector (função dados-rega v2.5) passa a ler os
-- dados da Agrotecnia com as permissões de quem pede, pelas mesmas funções do painel:
--   cavaroda (registos de cava-roda e mulching: painel_actividades), cavaroda_campos (estado de cada campo activo: cava-roda,
--   mulching, concluído; os campos sem trabalho também), sobrevivencia (painel_sobrevivencia), morbidas (painel_morbidas),
--   medicoes_area (painel_medicoes_area), agro_progresso (painel_agro_progresso).
-- Também: acompanhamentos com a actividade acompanhada (v277); fotografias da cava-roda e dos inventários de mórbidas abrem no
-- ver_foto. Só acrescenta: os tipos e as colunas que já existiam ficam iguais.

do $m$
declare d text; n int;
begin
  -- 1. api_painel: tipos novos antes do «Tipo desconhecido»
  d := pg_get_functiondef('public.api_painel'::regproc);
  n := (length(d) - length(replace(d, '  else' || chr(10) || '    raise exception ''Tipo desconhecido'';', ''))) / length('  else' || chr(10) || '    raise exception ''Tipo desconhecido'';');
  if n <> 1 then raise exception 'api_painel: marcador encontrado % vezes', n; end if;
  d := replace(d, '  else' || chr(10) || '    raise exception ''Tipo desconhecido'';',
$x$  elsif p_tipo = 'cavaroda' then r := public.painel_actividades(p_de, p_ate);
  elsif p_tipo = 'sobrevivencia' then r := public.painel_sobrevivencia(p_de, p_ate);
  elsif p_tipo = 'morbidas' then r := public.painel_morbidas(p_de, p_ate)::json;
  elsif p_tipo = 'medicoes_area' then r := public.painel_medicoes_area(p_de, p_ate)::json;
  elsif p_tipo = 'agro_progresso' then r := public.painel_agro_progresso()::json;
  elsif p_tipo = 'cavaroda_campos' then
    select coalesce(json_agg(json_build_object(
        'campo', a.id, 'produtor', a.produtor, 'comunidade', a.comunidade, 'zona', a.zona, 'equipa', ac.nome,
        'tecnico', ac.tecnico, 'supervisor', ac.supervisor, 'vivas', a.vivas, 'instaladas', a.instaladas,
        'cavaroda', coalesce((x.v->>'cavaroda')::int, 0), 'mulching', coalesce((x.v->>'mulching')::int, 0),
        'concluido', coalesce((x.v->>'concluido')::boolean, false), 'ultimo_registo', x.v->>'ultima',
        'na_rega_ate_29_11', coalesce(a.na_rega, false))
        order by a.comunidade, a.id), '[]'::json)
      into r
      from public.areas a
      left join public.activistas ac on ac.id = a.activista_id
      left join (select v from jsonb_array_elements(coalesce(public.cavaroda_por_campo(), '[]'::jsonb)) v) x on x.v->>'area_id' = a.id
     where a.activa and not coalesce(a.nao_existe, false);
  else
    raise exception 'Tipo desconhecido';$x$);
  execute d;

  -- 2. api_dados: acompanhamentos com a actividade acompanhada
  d := pg_get_functiondef('public.api_dados'::regproc);
  n := (length(d) - length(replace(d, 'privado.hl(o.feito_em) feito_em,' || chr(10) || '        o.distancia_m,', ''))) / length('privado.hl(o.feito_em) feito_em,' || chr(10) || '        o.distancia_m,');
  if n <> 1 then raise exception 'api_dados: marcador encontrado % vezes', n; end if;
  d := replace(d, 'privado.hl(o.feito_em) feito_em,' || chr(10) || '        o.distancia_m,',
                  'privado.hl(o.feito_em) feito_em,' || chr(10) || '        coalesce(o.actividade, ''rega'') actividade, o.actividade_outra, o.distancia_m,');
  execute d;

  -- 3. api_foto_ok: fotografias da cava-roda e dos inventários de plantas mórbidas
  d := pg_get_functiondef('public.api_foto_ok'::regproc);
  n := (length(d) - length(replace(d, 'or exists (select 1 from public.queimadas q where not coalesce(q.removida, false) and q.foto_path = c);', ''))) / length('or exists (select 1 from public.queimadas q where not coalesce(q.removida, false) and q.foto_path = c);');
  if n <> 1 then raise exception 'api_foto_ok: marcador encontrado % vezes', n; end if;
  d := replace(d, 'or exists (select 1 from public.queimadas q where not coalesce(q.removida, false) and q.foto_path = c);',
    'or exists (select 1 from public.queimadas q where not coalesce(q.removida, false) and q.foto_path = c)' || chr(10) ||
    '       or exists (select 1 from public.actividades_campo t where not coalesce(t.removido, false) and c in (t.foto_entrada, t.foto_durante, t.foto_saida))' || chr(10) ||
    '       or exists (select 1 from public.inventarios_morbidas i where not coalesce(i.removido, false) and c in (i.foto_campo, i.foto_equipa));');
  execute d;
end $m$;
