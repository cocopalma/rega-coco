-- v365 conector (10/12/2026, Valdo: «É importante que no conector vá toda a informação de validação de áreas… e também vão lá os produtores
-- interessados… e os produtores com taxa de sobrevivência acima de 75 %»)
-- api_painel: tipos candidatos (lista de interessados com a situação de hoje), validacoes (cada registo de validação),
-- sobrevivencia75 (produtores com sobrevivência ≥ 75 % e o estado das ligações) e ligacoes (cada ligação do call center).
-- Nunca telefones. sobrevivencia75 e ligacoes só para gestor, director e M&E.
-- api_foto_ok: abre as fotografias das validações.
do $do$
declare d text; novo text;
begin
  d := pg_get_functiondef('public.api_painel'::regproc);
  novo := $n$  elsif p_tipo = 'candidatos' then
    select coalesce(json_agg(to_json(x) order by x.comunidade, x.nome), '[]'::json) into r from (
      select c.id as candidato, c.navuna_ref, c.nome, c.comunidade, c.prioritario, c.activo as na_lista_activa,
             privado.cand_fase1(c.comunidade, c.prioritario) as primeira_fase,
             coalesce(c.origem, case when c.id like 'APP-%' then 'app' else 'navuna' end) as origem,
             c.data_registo, c.data_lista, c.data_engajamento,
             coalesce(e.estado, 'por_visitar') as estado, e.motivo as estado_motivo,
             (e.feito_em at time zone 'Africa/Maputo')::date as estado_em, e.condicional_vencido,
             privado.cand_criterios_ok(c.id) as quatro_criterios,
             (select round(sum(coalesce(nullif(a.area_m2, 0), privado.area_poligono_m2(a.poligono)))::numeric / 10000, 2)
                from public.areas a where a.campanha = 2027 and upper(a.pr) = upper(coalesce(c.navuna_ref, c.id))) as ha_navuna,
             (select count(*) from public.areas a where a.campanha = 2027 and upper(a.pr) = upper(coalesce(c.navuna_ref, c.id))) as campos_navuna,
             (select count(*) from public.candidatos_registos g where g.candidato_id = c.id and not coalesce(g.removido, false)) as registos
        from public.candidatos c left join privado.cand_estado() e on e.candidato_id = c.id) x;
  elsif p_tipo = 'validacoes' then
    select coalesce(json_agg(to_json(x) order by x.feito_em desc), '[]'::json) into r from (
      select g.id as registo, g.candidato_id as candidato, c.navuna_ref, c.nome, c.comunidade, c.prioritario,
             g.tipo, g.estado, g.motivo, g.motivo_texto, g.condicao, g.observacao,
             g.criterios->>'agua' as criterio_agua, g.criterios->>'limpo' as criterio_limpo,
             g.criterios->>'queimada' as criterio_queimada, g.criterios->>'corte' as criterio_corte,
             g.so_ponto, (g.poligono is not null) as mediu_area, round(g.area_m2) as area_m2,
             g.lat, g.lon, g.precisao_m, g.feito_em, pr.nome as quem, g.papel,
             g.aprovacao, pa.nome as aprovado_por, g.aprovado_em, g.aprovacao_motivo, g.fotos
        from public.candidatos_registos g join public.candidatos c on c.id = g.candidato_id
        left join public.perfis pr on pr.id = g.feito_por left join public.perfis pa on pa.id = g.aprovado_por
       where not coalesce(g.removido, false)
         and (p_de is null or (g.feito_em at time zone 'Africa/Maputo')::date >= p_de)
         and (p_ate is null or (g.feito_em at time zone 'Africa/Maputo')::date <= p_ate)) x;
  elsif p_tipo = 'sobrevivencia75' then
    if privado.meu_papel() not in ('gestor', 'director', 'me') then raise exception 'Esta conta não tem acesso a este quadro'; end if;
    select coalesce(json_agg(to_json(x) order by x.ordem), '[]'::json) into r from (
      select s.pr, s.nome, s.comunidade, s.fase, s.taxa, s.taxa_2025, s.taxa_2026, s.vivas, s.campos_por_contar, s.ordem,
             (coalesce(s.telefone, '') <> '') as tem_telefone,
             (select count(*) from public.ligacoes l where l.lista = 'interesse' and l.alvo = s.id and not l.removida) as ligacoes,
             (select count(*) from public.ligacoes l where l.lista = 'interesse' and l.alvo = s.id and not l.removida
                and l.contacto in ('produtor', 'familia')) as atendidas,
             u.feita_em as ultima_ligacao, u.contacto as ultimo_contacto,
             u.respostas->>'quer' as quer_plantar, u.respostas->>'porque' as porque, u.respostas->>'terreno' as terreno, u.respostas->>'area_ha' as area_ha_dita, u.respostas->>'agua' as agua,
             u.respostas->>'cuida' as cuida_da_rega, u.proxima as ligar_de_novo,
             st.n_sr as tentativas_sem_resposta, st.errado as numero_errado, st.visita as com_o_activista, st.sem_telefone as sem_contacto,
             (select cc.id from public.candidatos cc where cc.origem = 'ligacao' and upper(coalesce(cc.navuna_ref, cc.id)) = upper(s.pr) limit 1) as candidato
        from public.ligacoes_sobrevivencia s
        left join lateral (select l.* from public.ligacoes l where l.lista = 'interesse' and l.alvo = s.id and not l.removida
                            order by l.feita_em desc limit 1) u on true
        left join lateral privado.lig_situacao('interesse', s.id) st on true
       where coalesce(s.activo, true)) x;
  elsif p_tipo = 'ligacoes' then
    if privado.meu_papel() not in ('gestor', 'director', 'me') then raise exception 'Esta conta não tem acesso a este quadro'; end if;
    select coalesce(json_agg(to_json(x) order by x.feita_em desc), '[]'::json) into r from (
      select l.lista, l.alvo, coalesce(c.nome, s.nome) as nome, coalesce(c.comunidade, s.comunidade) as comunidade,
             l.feita_em, l.contacto, l.respostas - 'telefone' as respostas, l.proxima as ligar_de_novo, l.observacao,
             pr.nome as quem, l.candidato_criado,
             exists (select 1 from public.ligacoes_telefones t where t.ligacao_id = l.id) as deu_numero_novo
        from public.ligacoes l
        left join public.candidatos c on l.lista = 'limpeza' and c.id = l.alvo
        left join public.ligacoes_sobrevivencia s on l.lista = 'interesse' and s.id = l.alvo
        left join public.perfis pr on pr.id = l.feito_por
       where not l.removida
         and (p_de is null or (l.feita_em at time zone 'Africa/Maputo')::date >= p_de)
         and (p_ate is null or (l.feita_em at time zone 'Africa/Maputo')::date <= p_ate)) x;
  else
    raise exception 'Tipo desconhecido';$n$;
  if position($a$  else
    raise exception 'Tipo desconhecido';$a$ in d) = 0 then raise exception 'api_painel: ponto de inserção não encontrado'; end if;
  d := replace(d, $a$  else
    raise exception 'Tipo desconhecido';$a$, novo);
  execute d;

  d := pg_get_functiondef('public.api_foto_ok'::regproc);
  novo := $n$or exists (select 1 from public.expansao_evidencias v where not v.removido and c = any(v.fotos))
       or exists (select 1 from public.candidatos_registos g where not coalesce(g.removido, false) and c = any(g.fotos));$n$;
  if position($a$or exists (select 1 from public.expansao_evidencias v where not v.removido and c = any(v.fotos));$a$ in d) = 0 then
    raise exception 'api_foto_ok: ponto de inserção não encontrado'; end if;
  d := replace(d, $a$or exists (select 1 from public.expansao_evidencias v where not v.removido and c = any(v.fotos));$a$, novo);
  execute d;
end $do$;
