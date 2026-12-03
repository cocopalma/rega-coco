-- v317 (03/12/2026, Valdo: "Colocamos todas as comunidades aí"): manutenção (cava-roda e mulching) por comunidade em todas as comunidades.
-- Quiwia e Farol: último total da manutenção e «Feito» (como painel_manutencao). Outras comunidades: soma da cava-roda e do mulching
-- registados em actividades_campo e campo concluído (conclusoes_campo). Só leitura; a painel_manutencao antiga fica para versões em cache.
create or replace function public.painel_manutencao2(p_de date default null, p_ate date default null)
returns json language plpgsql stable security definer set search_path to '' as $$
begin
  if coalesce(privado.meu_papel(), '') not in ('gestor','director','me','tecnico','supervisor','cliente') then return null; end if;
  return (
  with mc as (select comunidade from public.manutencao_comunidades),
  a as materialized (
    select a.id, a.comunidade, (mc.comunidade is not null) qf,
           case when mc.comunidade is not null then (case when a.manut_sem_plantas is not null then 0 else coalesce(nullif(a.vivas, 0), a.instaladas, 0) end) else greatest(coalesce(a.vivas, 0), 0) end pl,
           (mc.comunidade is not null and a.manut_sem_plantas is not null) sem_man
    from public.areas a left join mc on mc.comunidade = a.comunidade
    where not coalesce(a.nao_existe, false) and a.comunidade is not null),
  man as (select distinct on (r.area_id) r.area_id, r.cavaroda c, r.mulching m from public.manutencao_registos r
          where not r.removido and privado.manut_conta(r.feito_em) order by r.area_id, r.feito_em desc),
  act as (select x.area_id, sum(x.cavaroda) c, sum(x.mulching) m from public.actividades_campo x where not x.removido group by 1),
  fei as (select f.area_id from public.manutencao_feitos f where f.feito and privado.manut_conta(f.marcado_em)),
  con as (select distinct k.area_id from public.conclusoes_campo k where not k.removido),
  c as (select a.*, case when a.qf then man.c else act.c end cr, case when a.qf then man.m else act.m end mu,
               (case when a.qf then fei.area_id is not null else con.area_id is not null end) feito,
               (a.sem_man or (not a.qf and a.pl = 0)) semp
        from a left join man on man.area_id = a.id left join act on act.area_id = a.id
        left join fei on fei.area_id = a.id left join con on con.area_id = a.id),
  dq as (select d.data, d.area_id, greatest(d.cavaroda - d.ant_c, 0) c, greatest(d.mulching - d.ant_m, 0) m, d.pessoas
         from (select r.area_id, r.data, r.cavaroda, r.mulching, r.pessoas,
                      coalesce(lag(r.cavaroda) over w, 0) ant_c, coalesce(lag(r.mulching) over w, 0) ant_m
               from public.manutencao_registos r where not r.removido and privado.manut_conta(r.feito_em)
               window w as (partition by r.area_id order by r.feito_em)) d),
  dn as (select x.data, x.area_id, x.cavaroda c, x.mulching m, x.pessoas
         from public.actividades_campo x join a on a.id = x.area_id and not a.qf where not x.removido),
  dd as (select * from dq union all select * from dn)
  select json_build_object(
    'por_comunidade', (select coalesce(json_agg(x order by x.comunidade), '[]') from (
      select comunidade, bool_or(qf) qf, count(*)::int campos, sum(pl)::int plantas,
        sum(case when feito then pl else least(coalesce(cr, 0), pl) end)::int cavaroda,
        sum(case when feito then pl else least(coalesce(mu, 0), pl) end)::int mulching,
        count(*) filter (where feito)::int feitos,
        count(*) filter (where not feito and pl > 0 and cr >= pl and mu >= pl)::int completos,
        count(*) filter (where not feito and not semp and coalesce(cr, 0) + coalesce(mu, 0) > 0 and not (coalesce(cr, 0) >= pl and coalesce(mu, 0) >= pl and pl > 0))::int em_curso,
        count(*) filter (where not feito and not semp and coalesce(cr, 0) + coalesce(mu, 0) = 0)::int por_fazer,
        count(*) filter (where not feito and semp)::int sem_plantas
      from c group by comunidade) x),
    'por_dia', (select coalesce(json_agg(x order by x.data), '[]') from (
      select data, count(distinct area_id)::int campos, sum(c)::int cavaroda, sum(m)::int mulching, sum(pessoas)::int pessoas
      from dd where (p_de is null or data >= p_de) and (p_ate is null or data <= p_ate) group by data) x)));
end $$;
revoke all on function public.painel_manutencao2(date, date) from public, anon;
grant execute on function public.painel_manutencao2(date, date) to authenticated;
