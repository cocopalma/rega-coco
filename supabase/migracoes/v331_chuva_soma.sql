-- v331 (04/12/2026, Valdo): «Contam sempre a soma. Sempre que se lê o pluviómetro, despeja-se água.»
-- painel_chuva: num dia com 2 ou mais leituras do mesmo pluviómetro do NAVUNA, soma (antes contava a maior).
CREATE OR REPLACE FUNCTION public.painel_chuva(p_de date DEFAULT NULL::date, p_ate date DEFAULT NULL::date)
 RETURNS json LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if privado.meu_papel() is null or privado.meu_papel() not in ('tecnico','supervisor','gestor','director','me','cliente') then raise exception 'sem acesso'; end if;
  return (select coalesce(json_agg(x order by x.comunidade, x.zona nulls first, x.data), '[]') from (
    select q.data, q.comunidade, q.zona, round(avg(q.mm), 1) as mm, count(*) as registos, sum(q.navuna)::int as navuna,
           json_agg(q.foto) filter (where q.foto is not null) as fotos
    from (
      select c.data, c.comunidade, c.zona, c.mm, 0 as navuna,
             case when c.foto_path is not null then json_build_object('path', c.foto_path, 'mm', c.mm, 'lida_em', c.lida_em, 'activista', t.nome) end as foto
      from public.chuva c left join public.activistas t on t.id = c.activista_id
      where not c.teste and (p_de is null or c.data >= p_de) and (p_ate is null or c.data <= p_ate)
      union all
      select n.data, n.comunidade, n.zona, sum(n.mm), 1, null
      from public.chuva_navuna n
      where (p_de is null or n.data >= p_de) and (p_ate is null or n.data <= p_ate)
      group by n.data, n.comunidade, n.zona, n.ponto) q
    group by q.data, q.comunidade, q.zona) x);
end $function$;
