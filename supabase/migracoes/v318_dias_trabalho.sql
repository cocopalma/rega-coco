-- v318 (03/12/2026, Valdo): cartão «Dias de equipa com trabalho» desde o início da rega (24/10), até ontem.
-- Dia de equipa = activista activo × dia de segunda a sábado, desde o 1.º registo da equipa (rega, cava-roda, plantio, início do dia ou motivo).
-- Com trabalho = rega real, cava-roda e mulching ou plantio real nesse dia; sem trabalho com motivo = motivo válido (privado.motivos_dia); o resto = sem nada registado.
create or replace function public.painel_dias_trabalho()
returns json language plpgsql stable security definer set search_path to '' as $$
declare v_ini date := coalesce((select (valor #>> '{}')::date from public.config where chave = 'activistas_inicio'), date '2026-10-24');
        v_hoje date := (now() at time zone 'Africa/Maputo')::date;
begin
  if coalesce(privado.meu_papel(), '') not in ('gestor','director','me','tecnico','supervisor','cliente') then return null; end if;
  return (
  with trab as (select r.activista_id act, r.data from public.registos_rega r where not r.teste and r.activista_id is not null
      union select x.activista_id, x.data from public.actividades_campo x where not x.removido and x.activista_id is not null
      union select p.activista_id, p.data from public.plantio_registos p where not p.teste and not p.removido and p.activista_id is not null),
  prim as (select act, min(data) d from (select act, data from trab
      union all select d.activista_id, d.data from public.dias_sem_rega d where not d.removido and d.activista_id is not null
      union all select j.activista_id, j.data from public.jornadas j where not j.teste and j.activista_id is not null) x group by 1),
  eq as (select a.id act, a.nome, greatest(v_ini, p.d) desde from public.activistas a join prim p on p.act = a.id where a.activo),
  dias as (select eq.act, eq.nome, g::date dia from eq, generate_series(eq.desde, v_hoje - 1, interval '1 day') g where extract(isodow from g) < 7),
  cl as (select d.*, exists (select 1 from trab t where t.act = d.act and t.data = d.dia) tr,
                exists (select 1 from privado.motivos_dia(d.act, d.dia)) mo from dias d)
  select json_build_object('inicio', v_ini, 'ate', v_hoje - 1,
    'dias', count(*), 'trabalho', count(*) filter (where tr),
    'motivo', count(*) filter (where not tr and mo), 'nada', count(*) filter (where not tr and not mo),
    'equipas', (select coalesce(json_agg(e order by e.nada desc, e.nome), '[]') from (
       select nome, count(*) dias, count(*) filter (where tr) trabalho, count(*) filter (where not tr and mo) motivo, count(*) filter (where not tr and not mo) nada
       from cl group by act, nome) e))
  from cl);
end $$;
revoke all on function public.painel_dias_trabalho() from public, anon;
grant execute on function public.painel_dias_trabalho() to authenticated;
