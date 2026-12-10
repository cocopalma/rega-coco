-- v370 (10/12/2026, Valdo: «Aprovo» A + B, sugestão do Gito):
-- A) as validações preliminares registadas pelo próprio activista (candidatos 2027) contam como actividade do dia:
--    «O meu dia», «Fechar o dia», painel «Equipa de campo», cumprimento e dias de trabalho. Não contam como chegada ao 1.º campo.
-- B) motivo novo do «Dia sem actividade»: «Validação de campos com o técnico/supervisor» (validacao).

create or replace function privado.val_activ(p_de date, p_ate date)
returns table (activista_id uuid, data date, e timestamptz)
language sql stable security definer set search_path = '' as $$
  select pf.activista_id, (r.feito_em at time zone 'Africa/Maputo')::date, r.feito_em
  from public.candidatos_registos r join public.perfis pf on pf.id = r.feito_por
  where r.tipo = 'preliminar' and not coalesce(r.removido, false) and pf.activista_id is not null
    and (r.feito_em at time zone 'Africa/Maputo')::date between p_de and p_ate
$$;
revoke all on function privado.val_activ(date, date) from public, anon, authenticated;

alter table public.dias_sem_rega drop constraint dias_sem_rega_motivo_check;
alter table public.dias_sem_rega add constraint dias_sem_rega_motivo_check check (motivo = any (array['tuk_tuk','avaria_tuk_tuk','avaria_camiao','sem_agua','chuva','material','equipa','regou_sem_registo','outro','validacao']));

do $$
declare d text; n text; f regprocedure;
  procedure_troca text[][] := array[
    -- [função, texto antigo, texto novo]
    ['public.meu_dia(date)',
     E'having count(*) > 0),\n        -- v235: a equipa foi buscar água',
     E'having count(*) > 0),\n        -- v370: validações preliminares do activista (candidatos 2027) contam como actividade\n        ''validacao'', nullif((select count(*) from privado.val_activ(v_d, v_d) v where v.activista_id = t.id), 0),\n        -- v235: a equipa foi buscar água'],
    ['public.fechar_dia(date)',
     'and not exists (select 1 from public.plantio_registos z where z.activista_id = t.id and z.data = p_data and not z.removido and not z.teste)',
     E'and not exists (select 1 from public.plantio_registos z where z.activista_id = t.id and z.data = p_data and not z.removido and not z.teste)\n    and not exists (select 1 from privado.val_activ(p_data, p_data) v where v.activista_id = t.id)'],
    ['public.painel_cumprimento(date,date)',
     'or exists (select 1 from public.plantio_registos z where z.activista_id = eq.eid and z.data = dias.d and not z.removido and not z.teste) regou,',
     E'or exists (select 1 from public.plantio_registos z where z.activista_id = eq.eid and z.data = dias.d and not z.removido and not z.teste)\n        or exists (select 1 from privado.val_activ(dias.d, dias.d) v where v.activista_id = eq.eid) regou,'],
    ['public.gestao_equipa_campo(date)',
     'and not exists (select 1 from public.plantio_registos z where z.activista_id = pe.activista_id and z.data = dd.d and not z.removido and not z.teste)',
     E'and not exists (select 1 from public.plantio_registos z where z.activista_id = pe.activista_id and z.data = dd.d and not z.removido and not z.teste)\n           and not exists (select 1 from privado.val_activ(dd.d, dd.d) v where v.activista_id = pe.activista_id)'],
    ['public.painel_dias_trabalho(date,date)',
     'union select p.activista_id, p.data from public.plantio_registos p where not p.teste and not p.removido and p.activista_id is not null),',
     E'union select p.activista_id, p.data from public.plantio_registos p where not p.teste and not p.removido and p.activista_id is not null\n      union select v.activista_id, v.data from privado.val_activ(date ''2026-01-01'', current_date) v),']
  ];
  i int;
begin
  for i in 1 .. array_length(procedure_troca, 1) loop
    f := procedure_troca[i][1]::regprocedure;
    d := pg_get_functiondef(f);
    if (length(d) - length(replace(d, procedure_troca[i][2], ''))) / length(procedure_troca[i][2]) <> 1 then
      raise exception 'v370: texto a trocar não encontrado (ou repetido) em %', f;
    end if;
    n := replace(d, procedure_troca[i][2], procedure_troca[i][3]);
    execute n;
  end loop;
end $$;
