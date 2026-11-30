-- v296 (30/11/2026, Valdo): com a rega desligada todos os campos estão activos; a ficha da área de expansão
-- separa os campos pelos que estavam na rega (areas.na_rega, guardado a 29/11) e os que não estavam.
CREATE OR REPLACE FUNCTION public.areas_expansao_lista()
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_papel text := privado.meu_papel();
begin
  if v_papel is null or v_papel = 'activista' then return '[]'::json; end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', e.id, 'nome', e.nome, 'ano', e.ano, 'comunidade', e.comunidade, 'area_m2', e.area_m2, 'nota', e.nota, 'poligono', e.poligono,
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
    cross join lateral (select min((q->>0)::float8) x0, max((q->>0)::float8) x1, min((q->>1)::float8) y0, max((q->>1)::float8) y1 from jsonb_array_elements(e.poligono) q) bb), '[]'::json);
end $function$;
