-- v339 (06/12/2026, Valdo: «Temos mais campos que isso» → «sim»): conta também os campos com parte do limite dentro da área de expansão
-- (ponto do campo fora, mas um vértice do limite dentro). Os campos sem coordenada nem limite continuam de fora (não se sabe onde ficam).
create or replace function public.campos_em_expansao()
returns json language plpgsql stable security definer set search_path to '' as $$
begin
  if privado.meu_papel() is null then return '[]'::json; end if;
  return coalesce((
    select json_agg(distinct jsonb_build_object('id', a.id, 'exp', e.id))
    from public.areas_expansao e
    cross join lateral (select min((q->>0)::float8) x0, max((q->>0)::float8) x1, min((q->>1)::float8) y0, max((q->>1)::float8) y1 from jsonb_array_elements(e.poligono) q) bb
    join public.areas a on (
         (a.latitude is not null and a.longitude is not null
          and a.latitude between bb.y0 and bb.y1 and a.longitude between bb.x0 and bb.x1
          and privado.ponto_no_poligono_arr(a.longitude, a.latitude, e.poligono))
      or (jsonb_typeof(a.poligono) = 'array' and exists (
            select 1 from jsonb_array_elements(a.poligono) v
            where (v->>0)::float8 between bb.x0 and bb.x1 and (v->>1)::float8 between bb.y0 and bb.y1
              and privado.ponto_no_poligono_arr((v->>0)::float8, (v->>1)::float8, e.poligono))))
    where not e.removida and privado.le_area(a.activista_id, a.comunidade)), '[]'::json);
end $$;
revoke all on function public.campos_em_expansao() from public, anon;
grant execute on function public.campos_em_expansao() to authenticated;
