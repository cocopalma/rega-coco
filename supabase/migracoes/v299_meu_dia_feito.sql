-- v299 (30/11/2026, Valdo: «Avança»): «O meu dia» mostra os inventários de plantas mórbidas e os acompanhamentos que a própria pessoa fez nesse dia
create or replace function public.meu_dia_feito(p_data date default null)
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_uid uuid := auth.uid(); v_dia date := coalesce(p_data, (now() at time zone 'Africa/Maputo')::date);
begin
  if v_uid is null or privado.meu_papel() is null then return null; end if;
  return json_build_object('data', v_dia,
    'morbidas', coalesce((select json_agg(json_build_object('id', i.id, 'area_id', i.area_id, 'produtor', a.produtor, 'comunidade', a.comunidade,
        'amostra', i.amostra, 'morbidas', i.morbidas, 'metodo', i.metodo, 'feito_em', i.feito_em) order by i.feito_em)
      from public.inventarios_morbidas i left join public.areas a on a.id = i.area_id
      where i.perfil_id = v_uid and i.data = v_dia and not coalesce(i.removido, false)), '[]'::json),
    'acompanhamentos', coalesce((select json_agg(json_build_object('id', c.id, 'area_id', c.area_id, 'produtor', a.produtor, 'comunidade', a.comunidade,
        'equipa', ac.nome, 'actividade', c.actividade, 'actividade_outra', c.actividade_outra, 'teste', coalesce(c.teste, false), 'feito_em', c.feito_em) order by c.feito_em)
      from public.acompanhamentos c left join public.areas a on a.id = c.area_id left join public.activistas ac on ac.id = c.activista_id
      where c.perfil_id = v_uid and c.data = v_dia and not coalesce(c.removido, false)), '[]'::json));
end $function$;
revoke all on function public.meu_dia_feito(date) from public, anon;
grant execute on function public.meu_dia_feito(date) to authenticated;
