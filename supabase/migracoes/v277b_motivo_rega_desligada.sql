-- Correcção da v277 (29/11/2026): a restrição actividades_campo_motivo_check não aceitava 'rega_desligada', o motivo que a app
-- envia na cava-roda e mulching com a rega desligada; os registos seriam recusados (23514). Só alarga a restrição.
alter table public.actividades_campo drop constraint actividades_campo_motivo_check;
alter table public.actividades_campo add constraint actividades_campo_motivo_check
  check (motivo = any (array['tuk_tuk','avaria_tuk_tuk','avaria_camiao','sem_agua','chuva','material','outro','rega_desligada']));
