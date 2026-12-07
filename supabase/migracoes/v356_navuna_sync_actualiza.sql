-- v356 (07/12/2026): o registo «Validado no NAVUNA» acompanha as novas medições e os campos novos do mesmo produtor
-- (antes só se criava uma vez; o 2.º campo de um produtor e a nova medição do Pr228761 não mudavam a área nem a data).
do $do$ declare d text := pg_get_functiondef('privado.cand_navuna_sync(text)'::regprocedure);
begin
  if strpos(d, 'v356') > 0 then return; end if;
  d := replace(d, '     and not exists (select 1 from public.candidatos_registos r where r.candidato_id = x.cid and r.tipo = ''navuna'')
  on conflict (id) do nothing;', '  on conflict (id) do update set area_m2 = excluded.area_m2, observacao = excluded.observacao, feito_em = excluded.feito_em, feito_por = excluded.feito_por
    where public.candidatos_registos.tipo = ''navuna'' and not public.candidatos_registos.removido
      and (public.candidatos_registos.area_m2, public.candidatos_registos.observacao) is distinct from (excluded.area_m2, excluded.observacao);   -- v356: re-medições e campos novos do mesmo produtor');
  if strpos(d, 'v356') = 0 then raise exception 'texto não encontrado'; end if;
  execute d;
end $do$;
select privado.cand_navuna_sync();
