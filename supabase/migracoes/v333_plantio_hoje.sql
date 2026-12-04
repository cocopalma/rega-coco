-- v333 (04/12/2026, Valdo: «Aprovo o desenho. O relatório deve permitir visualizar os dados por comunidade e por equipa, também»;
-- «Ainda não há plantio, pode é se testar o plantio»): o plantio de hoje para o Hoje (técnico, supervisor, gestor e activista).
-- Uma linha por registo de hoje (hora de Maputo). Real: as equipas que a pessoa vê (ids_visiveis); sem equipa, o que a própria pessoa
-- registou (gestor, director e M&E vêem todos). Teste (p_teste): os registos de teste nos campos da lista própria (ve_area) e os seus.
-- metas = config plantio_metas ({demarcacao, abertura, preparacao, plantio} por pessoa por dia); enquanto não houver, null.
create or replace function public.plantio_hoje(p_teste boolean default false)
returns json language plpgsql stable security definer set search_path to '' as $$
declare v_papel text := privado.meu_papel(); v_d date := (now() at time zone 'Africa/Maputo')::date;
        v_ids uuid[] := privado.ids_visiveis(); v_t boolean := coalesce(p_teste, false);
begin
  if v_papel is null or v_papel not in ('activista','tecnico','supervisor','gestor','director','me') then return null; end if;
  if v_t and v_papel = 'activista' then return json_build_object('data', v_d, 'teste', true, 'metas', null, 'registos', '[]'::json); end if;
  return json_build_object('data', v_d, 'teste', v_t,
    'metas', (select c.valor from public.config c where c.chave = 'plantio_metas'),
    'registos', (select coalesce(json_agg(json_build_object('id', r.id, 'activista_id', r.activista_id, 'equipa', ac.nome, 'quem', pf.nome,
        'eu', r.user_id = auth.uid(), 'area_id', r.area_id, 'produtor', ar.produtor, 'pr', ar.pr, 'area_n', ar.area_n,
        'comunidade', ar.comunidade, 'zona', ar.zona, 'etapa', r.etapa, 'quantidade', r.quantidade, 'pessoas', r.pessoas,
        'entrada_em', r.entrada_em, 'saida_em', r.saida_em) order by r.entrada_em), '[]')
      from public.plantio_registos r join public.areas ar on ar.id = r.area_id
      left join public.activistas ac on ac.id = r.activista_id left join public.perfis pf on pf.id = r.user_id
      where not r.removido and r.data = v_d and r.teste = v_t
        and case when v_t then r.user_id = auth.uid() or v_papel in ('gestor','director','me')
                               or (v_papel in ('tecnico','supervisor') and privado.ve_area(ar.activista_id, ar.comunidade))
                 else r.activista_id = any(v_ids) or (r.activista_id is null and (r.user_id = auth.uid() or v_papel in ('gestor','director','me'))) end));
end $$;
revoke all on function public.plantio_hoje(boolean) from public, anon;
grant execute on function public.plantio_hoje(boolean) to authenticated;
