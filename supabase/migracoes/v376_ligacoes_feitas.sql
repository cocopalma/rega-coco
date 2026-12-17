-- v376 (17/12/2026, sugestão da Janisse pelo 💡: «Quero ver as chamadas efectuadas»): todas as ligações registadas, uma a uma.
-- Só leitura; mesma regra de acesso da ligacoes_lista (privado.lig_ve: ligações, gestor, director, M&E); sem telefones.
create or replace function public.ligacoes_feitas()
returns json language plpgsql stable security definer set search_path to '' as $$
begin
  if not privado.lig_ve() then return null; end if;
  return (select coalesce(json_agg(json_build_object('id', l.id, 'lista', l.lista, 'alvo', l.alvo, 'feita_em', l.feita_em, 'contacto', l.contacto,
            'respostas', l.respostas, 'proxima', l.proxima, 'observacao', l.observacao, 'quem', pu.nome,
            'nome', coalesce(o.nome, c.nome), 'comunidade', coalesce(o.comunidade, c.comunidade)) order by l.feita_em desc), '[]'::json)
    from public.ligacoes l
    left join public.perfis pu on pu.id = l.feito_por
    left join public.ligacoes_sobrevivencia o on l.lista = 'interesse' and o.id = l.alvo
    left join public.candidatos c on l.lista = 'limpeza' and c.id = l.alvo
   where not l.removida);
end $$;
revoke all on function public.ligacoes_feitas() from public, anon;
grant execute on function public.ligacoes_feitas() to authenticated;
