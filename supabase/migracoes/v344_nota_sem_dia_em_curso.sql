-- v344 (06/12/2026): a nota semanal do plano de melhoria não conta o dia de hoje antes das 18:00
-- (de manhã a nota da semana aparecia «0 · Não cumpre» porque o dia ainda não tinha acabado).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.painel_plano_melhoria(date,date)'::regprocedure);
  d := replace(d, $a$v_hoje date := (now() at time zone 'Africa/Maputo')::date;$a$,
                  $b$v_hoje date := (now() at time zone 'Africa/Maputo')::date - case when (now() at time zone 'Africa/Maputo')::time < time '18:00' then 1 else 0 end;$b$);
  if position('time ''18:00'' then 1' in d) = 0 then raise exception 'Texto não encontrado'; end if;
  execute d;
end $$;
