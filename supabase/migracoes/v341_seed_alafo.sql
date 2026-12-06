-- v341: acompanhamento do Alafo Arlindo Jose (Quiwia; técnico Guidion, supervisor Raul), pedido pelo Valdo a 06/12/2026.
-- O Raul define as metas na app até 09/12 (email «Metas de trabalho do activista Alafo José»); fim a 23/12/2026.
insert into public.planos_individuais (activista_id, de, ate, prazo_metas, motivo, criado_por)
select '56a593e6-887c-4948-b518-90b94925ca39', '2026-12-07', '2026-12-23', '2026-12-09',
       'Plano de melhoria: metas até 23/12/2026, definidas pelo supervisor e assinadas pelo activista; ponto de situação às sextas (email do Valdo ao Raul, 06/12/2026).',
       '8a1b9364-5b17-464a-b30b-f52136036c2f'
where not exists (select 1 from public.planos_individuais where activista_id = '56a593e6-887c-4948-b518-90b94925ca39' and not removido);
