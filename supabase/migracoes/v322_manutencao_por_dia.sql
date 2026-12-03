-- v322 (03/12/2026, Valdo: "posso ver totais, posso ver por comunidade, posso ver por equipa"): cava-roda e mulching por dia,
-- com a comunidade e a equipa. Mesma conta da tabela «Trabalho por dia» (painel_manutencao2.por_dia): em Quiwia e Farol o que o
-- último total da manutenção acrescentou; nas outras comunidades o que as equipas registaram. Equipa = quem fez (registo da equipa);
-- nos registos da manutenção feitos sem equipa, «Sem equipa». Só leitura.
create or replace function public.painel_manutencao_dia(p_de date default null, p_ate date default null)
returns json language plpgsql stable security definer set search_path to '' as $$
begin
  if coalesce(privado.meu_papel(), '') not in ('gestor','director','me','tecnico','supervisor','cliente') then return null; end if;
  return (
  with mc as (select comunidade from public.manutencao_comunidades),
  dq as (select d.data, d.area_id, d.act, greatest(d.cavaroda - d.ant_c, 0) c, greatest(d.mulching - d.ant_m, 0) m
         from (select r.area_id, r.data, r.cavaroda, r.mulching, x.activista_id act,
                      coalesce(lag(r.cavaroda) over w, 0) ant_c, coalesce(lag(r.mulching) over w, 0) ant_m
               from public.manutencao_registos r left join public.actividades_campo x on x.manut_registo_id = r.id and not x.removido
               where not r.removido and privado.manut_conta(r.feito_em)
               window w as (partition by r.area_id order by r.feito_em)) d),
  dn as (select x.data, x.area_id, x.activista_id act, x.cavaroda c, x.mulching m
         from public.actividades_campo x join public.areas a on a.id = x.area_id
         where not x.removido and not exists (select 1 from mc where mc.comunidade = a.comunidade)),
  dd as (select * from dq union all select * from dn)
  select coalesce(json_agg(json_build_object('data', g.data, 'comunidade', g.comunidade, 'equipa', g.equipa, 'campos', g.campos,
           'cavaroda', g.cavaroda, 'mulching', g.mulching) order by g.data, g.comunidade, g.equipa), '[]')
  from (select dd.data, coalesce(a.comunidade, '—') comunidade, coalesce(ac.nome, 'Sem equipa') equipa,
               count(distinct dd.area_id)::int campos, sum(dd.c)::int cavaroda, sum(dd.m)::int mulching
        from dd join public.areas a on a.id = dd.area_id left join public.activistas ac on ac.id = dd.act
        where (p_de is null or dd.data >= p_de) and (p_ate is null or dd.data <= p_ate)
        group by 1, 2, 3 having sum(dd.c) + sum(dd.m) > 0) g);
end $$;
revoke all on function public.painel_manutencao_dia(date, date) from public, anon;
grant execute on function public.painel_manutencao_dia(date, date) to authenticated;
