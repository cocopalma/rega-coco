-- v366 (10/12/2026, Valdo): a lista da limpeza (Janisse) só com os condicionais;
-- produtor da lista sem telefone vai ao técnico que o visitou; telefone obrigatório no condicional (app v366).

create or replace function privado.lig_lista_a()
 returns table(candidato_id text, estado text, motivo text, condicao text, so_ponto boolean, visita_em timestamp with time zone, visita_por text, telefone text)
 language sql stable set search_path to ''
as $function$
  select c.id, e.estado, r.motivo, r.condicao, coalesce(r.so_ponto, false), r.feito_em, pr.nome,
         coalesce(r.telefone_produtor,
                  (select r2.telefone_produtor from public.candidatos_registos r2 where r2.candidato_id = c.id and not r2.removido and r2.telefone_produtor is not null order by r2.feito_em desc limit 1),
                  (select pc.telefone from public.produtores_contacto pc where pc.pr = upper(coalesce(c.navuna_ref, c.id))))
    from public.candidatos c
    join privado.cand_estado() e on e.candidato_id = c.id
    join public.candidatos_registos r on r.id = e.registo
    left join public.perfis pr on pr.id = r.feito_por
   where c.activo and e.estado = 'condicional'
$function$;

do $$
declare d text := pg_get_functiondef('public.gravar_candidato_registo'::regproc); n text;
begin
  n := replace(d, 'v_crit, v_so, case when v_so then v_tel end);', 'v_crit, v_so, case when v_so or v_est = ''condicional'' then v_tel end);');
  n := replace(n, '  if v_est = ''condicional'' and length(trim(coalesce(p->>''condicao'', ''''))) < 3 then raise exception ''Escreva qual é a condição''; end if;',
    '  if v_est = ''condicional'' and length(trim(coalesce(p->>''condicao'', ''''))) < 3 then raise exception ''Escreva qual é a condição''; end if;
  -- v366: telefone do produtor obrigatório em todo o condicional (app v366 manda tel_obrig)
  if v_est = ''condicional'' and p ? ''tel_obrig'' and (v_tel is null or length(v_tel) not between 9 and 12) then raise exception ''Escreva o telefone do produtor''; end if;');
  if n = d or position('tel_obrig' in n) = 0 or position('v_so or v_est' in n) = 0 then raise exception 'v366: substituição falhou'; end if;
  execute n;
end $$;

create or replace function public.ligacoes_campo()
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel();
begin
  if v_papel is null or v_papel not in ('activista', 'tecnico', 'supervisor', 'gestor') then return null; end if;
  return (with t as (
      select 'limpeza'::text lista, a.candidato_id alvo, c.nome, c.comunidade, coalesce(c.navuna_ref, c.id) pr
        from privado.lig_lista_a() a join public.candidatos c on c.id = a.candidato_id
      union all
      select 'interesse', o.id, o.nome, o.comunidade, o.pr from public.ligacoes_sobrevivencia o
       where o.activo and upper(o.pr) not in (select f.pr from privado.lig_b_fora() f)),
    tv as (select t.*, (select string_agg(distinct ac.nome, ', ') from public.areas a join public.activistas ac on ac.id = a.activista_id
                         where t.lista = 'interesse' and upper(a.pr) = upper(t.pr) and a.activa) activistas
             from t where v_papel <> 'activista' or privado.lig_do_activista(t.lista, t.alvo, t.pr, t.comunidade))
    select json_build_object(
      'visitas', coalesce((select json_agg(json_build_object('lista', tv.lista, 'alvo', tv.alvo, 'nome', tv.nome, 'comunidade', tv.comunidade, 'pr', tv.pr,
                                   'activistas', tv.activistas, 'motivo', case when s.errado then 'numero_errado' else 'tentativas' end, 'n_sr', s.n_sr,
                                   'desde', s.desde, 'ult_visita', s.ult_visita) order by s.desde)
                             from tv cross join lateral privado.lig_situacao(tv.lista, tv.alvo) s where s.visita), '[]'::json),
      'telefones', coalesce((select json_agg(json_build_object('id', x.id, 'lista', x.lista, 'alvo', x.alvo, 'nome', tv.nome, 'comunidade', tv.comunidade, 'pr', tv.pr,
                                   'activistas', tv.activistas, 'telefone', x.telefone, 'criado_em', x.criado_em, 'quem', (select nome from public.perfis where id = x.criado_por)) order by x.criado_em)
                             from public.ligacoes_telefones x join tv on tv.lista = x.lista and tv.alvo = x.alvo
                            where x.estado = 'por_confirmar'), '[]'::json),
      -- v366: condicionais sem telefone; vão ao técnico (ou supervisor) que fez a última visita; o gestor vê todos
      'sem_telefone', coalesce((select json_agg(json_build_object('lista', 'limpeza', 'alvo', a.candidato_id, 'nome', c.nome, 'comunidade', c.comunidade,
                                   'pr', coalesce(c.navuna_ref, c.id), 'visita_em', a.visita_em, 'visita_por', a.visita_por, 'motivo', 'sem_telefone') order by a.visita_em)
                             from privado.lig_lista_a() a join public.candidatos c on c.id = a.candidato_id
                             join privado.cand_estado() e on e.candidato_id = a.candidato_id
                             join public.candidatos_registos r on r.id = e.registo
                             cross join lateral privado.lig_tel('limpeza', a.candidato_id, a.telefone) tt
                             cross join lateral privado.lig_situacao('limpeza', a.candidato_id) si
                            where tt.telefone is null and not si.sem_telefone and v_papel <> 'activista'
                              and (v_papel = 'gestor' or r.feito_por = auth.uid())), '[]'::json)));
end $function$;
