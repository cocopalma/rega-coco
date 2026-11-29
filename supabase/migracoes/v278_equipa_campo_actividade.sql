-- v278 (29/11/2026, Valdo: «Aqui ainda está assim» no painel «Equipa de campo»): as chegadas ao 1.º campo contam também
-- a cava-roda e o mulching (como o «O meu dia» desde a v277). Só muda a função gestao_equipa_campo.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.gestao_equipa_campo(date)'::regprocedure);
  n := replace(d, $q$  jord as (select distinct j.activista_id$q$,
    $q$  entd as (
    select q.activista_id, q.data, min(q.e) as primeira from (
      select r.activista_id, r.data, r.entrada_em e from public.registos_rega r where not r.teste and r.data between v_dia - 7 and v_dia
      union all select x.activista_id, x.data, x.entrada_em from public.actividades_campo x where not x.removido and x.data between v_dia - 7 and v_dia) q
    group by 1, 2
  ),
  jord as (select distinct j.activista_id$q$);
  n := replace(n, $q$(select coalesce(json_agg(json_build_object('nome', a.nome, 'hora', to_char(regd.primeira at time zone 'Africa/Maputo', 'HH24:MI')) order by regd.primeira), '[]')
         from pe join regd on regd.activista_id = pe.activista_id and regd.data = dd.d join public.activistas a on a.id = pe.activista_id, hcheg
         where pe.perfil_id = ps.id and to_char(regd.primeira at time zone 'Africa/Maputo', 'HH24:MI') > hcheg.h) as chegadas$q$,
    $q$(select coalesce(json_agg(json_build_object('nome', a.nome, 'hora', to_char(entd.primeira at time zone 'Africa/Maputo', 'HH24:MI')) order by entd.primeira), '[]')
         from pe join entd on entd.activista_id = pe.activista_id and entd.data = dd.d join public.activistas a on a.id = pe.activista_id, hcheg
         where pe.perfil_id = ps.id and to_char(entd.primeira at time zone 'Africa/Maputo', 'HH24:MI') > hcheg.h) as chegadas$q$);
  if n = d or position('entd.primeira' in n) = 0 or position('entd as (' in n) = 0 then raise exception 'gestao_equipa_campo: texto não encontrado'; end if;
  execute n;
end $do$;
