-- v354 (07/12/2026, Valdo: «O Validado vem do NAVUNA. Significa que os tecnicos depois de importarmos para a app agrotecnia devem registar os 4 criterios»)
-- Candidato validado pela medição no NAVUNA: o técnico regista na app os 4 critérios (água, limpeza, queimada, corte de árvores).
-- Só acrescenta: candidatos_lista devolve «navuna» (quem mediu e quando) e «criterios_ok»; painel_candidatos conta os validados sem critérios.

create or replace function privado.cand_criterios_ok(p_cand text)
returns boolean language sql stable set search_path to '' as $$
  select exists (select 1 from public.candidatos_registos r
                  where r.candidato_id = p_cand and not r.removido
                    and (r.tipo = 'tecnico' or (r.tipo = 'preliminar' and r.aprovacao = 'aprovado'))
                    and r.criterios ?& array['agua', 'limpo', 'queimada', 'corte'])
$$;

do $do$
declare d text := pg_get_functiondef('public.candidatos_lista()'::regprocedure);
        a text := 'c.criado_por is not null na_app,';
begin
  if strpos(d, 'v354') > 0 then return; end if;
  if strpos(d, a) = 0 then raise exception 'candidatos_lista: texto não encontrado'; end if;
  execute replace(d, a, '-- v354: validado pela medição no NAVUNA (quem mediu) e se já tem os 4 critérios
           (select json_build_object(''por'', r.feito_por, ''quem'', pr.nome, ''em'', r.feito_em)
              from public.candidatos_registos r left join public.perfis pr on pr.id = r.feito_por
             where r.candidato_id = c.id and not r.removido and r.tipo = ''navuna'' order by r.feito_em desc limit 1) navuna,
           privado.cand_criterios_ok(c.id) criterios_ok,
           ' || a);
end $do$;

do $do$
declare d text := pg_get_functiondef('public.painel_candidatos(date,date)'::regprocedure);
        a1 text := '''validado'', count(*) filter (where e.estado = ''validado''), ';
        a2 text := 'count(*) filter (where e.estado = ''validado'') validado, ';
        a3 text := '''pessoas'', (select json_agg';
begin
  if strpos(d, 'v354') > 0 then return; end if;
  if strpos(d, a1) = 0 or strpos(d, a2) = 0 or strpos(d, a3) = 0 then raise exception 'painel_candidatos: texto não encontrado'; end if;
  d := replace(d, a1, a1 || '''validado_sem_criterios'', count(*) filter (where e.estado = ''validado'' and not privado.cand_criterios_ok(c.id)), ');
  d := replace(d, a2, a2 || 'count(*) filter (where e.estado = ''validado'' and not privado.cand_criterios_ok(c.id)) validado_sem_criterios, ');
  d := replace(d, a3, '-- v354: validados no NAVUNA sem os 4 critérios, por quem mediu
    ''sem_criterios'', (select json_agg(x order by x.n desc, x.nome) from (
             select pr.nome, count(*) n
               from public.candidatos c join privado.cand_estado() e on e.candidato_id = c.id
               join lateral (select r.feito_por from public.candidatos_registos r
                              where r.candidato_id = c.id and not r.removido and r.tipo = ''navuna'' order by r.feito_em desc limit 1) nv on true
               left join public.perfis pr on pr.id = nv.feito_por
              where c.activo and e.estado = ''validado'' and not privado.cand_criterios_ok(c.id) group by 1) x),
    ' || a3);
  execute d;
end $do$;
