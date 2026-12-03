-- v320 (03/12/2026, Valdo: «Devia mudar, dependendo do período seleccionado»): painel_dias_trabalho com o período do filtro.
-- Sem período: de 24/10 até ontem. Com período: de max(p_de, 24/10) até p_ate (hoje conta quando o período o inclui).
-- A versão sem argumentos (v318) é substituída; as chamadas sem argumentos continuam a funcionar (valores por defeito).
drop function if exists public.painel_dias_trabalho();
create or replace function public.painel_dias_trabalho(p_de date default null, p_ate date default null)
returns json language plpgsql stable security definer set search_path to '' as $$
declare v_ini date := coalesce((select (valor #>> '{}')::date from public.config where chave = 'activistas_inicio'), date '2026-10-24');
        v_hoje date := (now() at time zone 'Africa/Maputo')::date;
        v_de date; v_ate date;
begin
  if coalesce(privado.meu_papel(), '') not in ('gestor','director','me','tecnico','supervisor','cliente') then return null; end if;
  v_de := greatest(coalesce(p_de, v_ini), v_ini);
  v_ate := least(coalesce(p_ate, v_hoje - 1), v_hoje);   -- sem período: até ontem; com período que inclui hoje: hoje conta (dia ainda a decorrer)
  return (
  with trab as (select r.activista_id act, r.data from public.registos_rega r where not r.teste and r.activista_id is not null
      union select x.activista_id, x.data from public.actividades_campo x where not x.removido and x.activista_id is not null
      union select p.activista_id, p.data from public.plantio_registos p where not p.teste and not p.removido and p.activista_id is not null),
  prim as (select act, min(data) d from (select act, data from trab
      union all select d.activista_id, d.data from public.dias_sem_rega d where not d.removido and d.activista_id is not null
      union all select j.activista_id, j.data from public.jornadas j where not j.teste and j.activista_id is not null) x group by 1),
  eq as (select a.id act, a.nome, greatest(v_de, p.d) desde from public.activistas a join prim p on p.act = a.id where a.activo),
  dias as (select eq.act, eq.nome, g::date dia from eq, generate_series(eq.desde, v_ate, interval '1 day') g where extract(isodow from g) < 7),
  cl as (select d.*, exists (select 1 from trab t where t.act = d.act and t.data = d.dia) tr,
                exists (select 1 from privado.motivos_dia(d.act, d.dia)) mo from dias d)
  select json_build_object('inicio', v_ini, 'de', v_de, 'ate', v_ate, 'hoje', v_ate >= v_hoje,
    'dias', count(*), 'trabalho', count(*) filter (where tr),
    'motivo', count(*) filter (where not tr and mo), 'nada', count(*) filter (where not tr and not mo),
    'equipas', (select coalesce(json_agg(e order by e.nada desc, e.nome), '[]') from (
       select nome, count(*) dias, count(*) filter (where tr) trabalho, count(*) filter (where not tr and mo) motivo, count(*) filter (where not tr and not mo) nada
       from cl group by act, nome) e))
  from cl);
end $$;
revoke all on function public.painel_dias_trabalho(date, date) from public, anon;
grant execute on function public.painel_dias_trabalho(date, date) to authenticated;
