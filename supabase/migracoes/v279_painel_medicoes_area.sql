-- v279 (29/11/2026, Valdo: «Sim. E coloca medições de área, inventário de mórbidas por técnico, recontagens» no cartão
-- Agrotecnia do painel): medições da área dos campos no período (a partir do histórico em alteracoes_areas) e as que
-- estão por aprovar. Só acrescenta uma função de leitura.
create or replace function public.painel_medicoes_area(p_de date default null, p_ate date default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_papel text := privado.meu_papel();
begin
  if v_papel is null or v_papel not in ('gestor','director','me','tecnico','supervisor','cliente') then return null; end if;
  return jsonb_build_object(
    'eventos', coalesce((select jsonb_agg(jsonb_build_object(
        'em', x.em, 'data', (x.em at time zone 'Africa/Maputo')::date, 'area_id', x.area_id, 'pr', a.pr, 'area_n', a.area_n,
        'produtor', a.produtor, 'comunidade', a.comunidade, 'zona', a.zona, 'equipa', ac.nome, 'activa', a.activa,
        'tipo', case when x.valor_novo like 'proposta do activista%' then 'proposta'
                     when x.valor_novo = 'aprovada' then 'aprovada'
                     when x.valor_novo = 'recusada' then 'recusada'
                     when x.valor_novo ~ '^[0-9]+ pontos' then 'medida'
                     else 'outra' end,
        'm2', nullif(substring(coalesce(x.valor_novo, '') || ' ' || coalesce(x.valor_antigo, '') from '([0-9]+) m²'), '')::int,
        'motivo', x.motivo, 'quem', p.nome, 'papel', p.papel) order by x.em desc)
      from public.alteracoes_areas x join public.areas a on a.id = x.area_id
      left join public.activistas ac on ac.id = a.activista_id left join public.perfis p on p.id = x.user_id
      where x.campo = 'poligono'
        and (p_de is null or (x.em at time zone 'Africa/Maputo')::date >= p_de)
        and (p_ate is null or (x.em at time zone 'Africa/Maputo')::date <= p_ate)
        and privado.le_area(a.activista_id, a.comunidade)), '[]'::jsonb),
    'por_aprovar', coalesce((select jsonb_agg(jsonb_build_object(
        'area_id', a.id, 'pr', a.pr, 'area_n', a.area_n, 'produtor', a.produtor, 'comunidade', a.comunidade, 'zona', a.zona,
        'equipa', ac.nome, 'm2', round(a.area_m2_proposta), 'em', a.proposta_em, 'quem', p.nome) order by a.proposta_em)
      from public.areas a left join public.activistas ac on ac.id = a.activista_id left join public.perfis p on p.id = a.proposta_por
      where a.activa and a.poligono_proposto is not null and privado.le_area(a.activista_id, a.comunidade)), '[]'::jsonb));
end $$;
revoke all on function public.painel_medicoes_area(date, date) from public, anon;
grant execute on function public.painel_medicoes_area(date, date) to authenticated;
