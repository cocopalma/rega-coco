-- v281 (29/11/2026, Valdo: «O painel deve mostrar o progresso das actividades também em percentagem»): estado de hoje das
-- actividades da Agrotecnia nos campos activos, para as percentagens dos cartões do painel. Só leitura.
-- Cava-roda e mulching: por campo, o feito até às plantas vivas da base; campo concluído conta como feito (as vivas que faltam
-- morreram e vão a recontagem). Em Quiwia e Farol conta o último total da manutenção (como cavaroda_por_campo).
create or replace function public.painel_agro_progresso()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if coalesce(privado.meu_papel(), '') not in ('gestor','director','me','tecnico','supervisor','cliente') then return null; end if;
  return (
    with a as materialized (select id, comunidade, greatest(coalesce(vivas, 0), 0) vivas, poligono, poligono_proposto from public.areas where activa),
    mc as (select comunidade from public.manutencao_comunidades),
    act as (select x.area_id, sum(x.cavaroda) c, sum(x.mulching) m from public.actividades_campo x join a on a.id = x.area_id where not x.removido group by 1),
    man as (select distinct on (r.area_id) r.area_id, r.cavaroda c, r.mulching m from public.manutencao_registos r join a on a.id = r.area_id
            where not r.removido and privado.manut_conta(r.feito_em) order by r.area_id, r.feito_em desc),
    con as (select distinct k.area_id from public.conclusoes_campo k join a on a.id = k.area_id where not k.removido),
    fei as (select f.area_id from public.manutencao_feitos f join a on a.id = f.area_id where f.feito and privado.manut_conta(f.marcado_em)),
    inv as (select distinct i.area_id from public.inventarios_morbidas i join a on a.id = i.area_id where not i.removido),
    c as (select a.*, coalesce(case when mc.comunidade is not null then man.c else act.c end, 0) cr,
                 coalesce(case when mc.comunidade is not null then man.m else act.m end, 0) mu,
                 (con.area_id is not null or (mc.comunidade is not null and fei.area_id is not null)) conc,
                 inv.area_id is not null tem_inv
          from a left join mc on mc.comunidade = a.comunidade left join act on act.area_id = a.id left join man on man.area_id = a.id
          left join con on con.area_id = a.id left join fei on fei.area_id = a.id left join inv on inv.area_id = a.id)
    select jsonb_build_object(
      'campos', count(*),
      'vivas', coalesce(sum(vivas), 0),
      'cavaroda', coalesce(sum(case when conc then vivas else least(cr, vivas) end), 0),
      'mulching', coalesce(sum(case when conc then vivas else least(mu, vivas) end), 0),
      'campos_cavaroda', count(*) filter (where cr > 0 or conc),
      'concluidos', count(*) filter (where conc),
      'com_inventario', count(*) filter (where tem_inv),
      'com_limite', count(*) filter (where poligono is not null),
      'por_aprovar', count(*) filter (where poligono_proposto is not null))
    from c);
end $$;
revoke all on function public.painel_agro_progresso() from public, anon;
grant execute on function public.painel_agro_progresso() to authenticated;
