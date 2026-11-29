-- v279 (29/11/2026, Valdo: «Sim»): com a rega desligada, a lista e o mapa da app mostram o estado da cava-roda e do mulching de
-- cada campo. Uma linha por campo com trabalho (soma da cava-roda e do mulching; em Quiwia e Farol o último total da
-- manutenção, como privado.cavaroda_campo) e se o campo foi concluído. Só leitura.
create or replace function public.cavaroda_por_campo()
returns jsonb language sql stable security definer set search_path to '' as $$
  with v as materialized (select id from privado.areas_estado()),
  mc as (select comunidade from public.manutencao_comunidades),
  act as (select x.area_id, sum(x.cavaroda) c, sum(x.mulching) m, max(x.data) u
          from public.actividades_campo x join v on v.id = x.area_id where not x.removido group by 1),
  man as (select distinct on (r.area_id) r.area_id, r.cavaroda c, r.mulching m, r.data u
          from public.manutencao_registos r join v on v.id = r.area_id
          where not r.removido and privado.manut_conta(r.feito_em) order by r.area_id, r.feito_em desc),
  con as (select k.area_id, k.concluido_em from public.conclusoes_campo k join v on v.id = k.area_id where not k.removido),
  fei as (select f.area_id from public.manutencao_feitos f join v on v.id = f.area_id where f.feito and privado.manut_conta(f.marcado_em))
  select coalesce(jsonb_agg(jsonb_build_object('area_id', a.id,
           'cavaroda', coalesce(case when mc.comunidade is not null then man.c else act.c end, 0),
           'mulching', coalesce(case when mc.comunidade is not null then man.m else act.m end, 0),
           'ultima', case when mc.comunidade is not null then man.u else act.u end,
           'concluido', con.area_id is not null or (mc.comunidade is not null and fei.area_id is not null))), '[]'::jsonb)
  from public.areas a join v on v.id = a.id
  left join mc on mc.comunidade = a.comunidade
  left join act on act.area_id = a.id left join man on man.area_id = a.id
  left join con on con.area_id = a.id left join fei on fei.area_id = a.id
  where act.area_id is not null or man.area_id is not null or con.area_id is not null or fei.area_id is not null
$$;
revoke all on function public.cavaroda_por_campo() from public, anon;
grant execute on function public.cavaroda_por_campo() to authenticated;
