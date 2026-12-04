-- v330 (04/12/2026, Valdo): a área de expansão pode não ter dono, o dono pode não se conhecer, ou pode ter vários produtores dentro.
alter table public.expansao_registos drop constraint expansao_registos_dono_situacao_check,
  add constraint expansao_registos_dono_situacao_check check (dono_situacao = any (array['engajado','interessado','por_contactar','nao_interessado','sem_dono','varios']));
