-- v288 (29/11/2026, Valdo: «Devem aparecer todos os campos, pois já não estamos a falar de rega» → «Todos activos para trabalhar»):
-- os campos de 2025 e 2026 desligados passam a activos (menos os que não existem). areas.na_rega guarda quais estavam na rega
-- a 29/11 (para voltar a ligar a rega com a mesma lista). Histórico em alteracoes_areas (campo 'activa').
alter table public.areas add column if not exists na_rega boolean;
update public.areas set na_rega = activa where na_rega is null;
insert into public.alteracoes_areas(area_id, campo, valor_antigo, valor_novo, user_id, em, motivo)
  select id, 'activa', 'false', 'true',
         '8a1b9364-5b17-464a-b30b-f52136036c2f'::uuid,   -- Valdo
         now(), 'Agrotecnia: todos os campos de 2025 e 2026 activos (Valdo, 29/11/2026)'
  from public.areas where not activa and not coalesce(nao_existe, false);
update public.areas set activa = true where not activa and not coalesce(nao_existe, false);
