-- Relatório do dia da Agrotecnia (29/11/2026, Valdo). Só leitura. Substituir __DIA__ (AAAA-MM-DD) e correr no conector Supabase
-- (execute_sql). Corre as funções do painel com a conta do Valdo (gestor principal), dentro de uma transacção (só leituras).
-- Devolve um só JSON: actividades (cava-roda e mulching), dias sem actividade, equipa de campo (fecho do dia e o que falta, por
-- técnico e supervisor), inventários de plantas mórbidas, medições da área, recontagens do dia e progresso geral.
begin;
select set_config('request.jwt.claims', '{"sub":"8a1b9364-5b17-464a-b30b-f52136036c2f","role":"authenticated"}', true);
select json_build_object(
  'dia', '__DIA__'::date,
  'consulta', to_char(now() at time zone 'Africa/Maputo', 'DD/MM/YYYY HH24:MI'),
  'hora_chegada', (select c.valor #>> '{}' from public.config c where c.chave = 'hora_chegada_equipa'),
  'hora_limite', (select c.valor #>> '{}' from public.config c where c.chave = 'hora_limite_inicio'),
  'actividades', public.painel_actividades('__DIA__'::date, '__DIA__'::date),
  'plantio', public.painel_plantio('__DIA__'::date, '__DIA__'::date, false),   -- v301: plantio (só registos reais)
  'dias_sem_actividade', public.dias_sem_rega_lista('__DIA__'::date, '__DIA__'::date),
  'equipa_campo', public.gestao_equipa_campo('__DIA__'::date),
  'morbidas', public.painel_morbidas('__DIA__'::date, '__DIA__'::date),
  'medicoes_area', public.painel_medicoes_area('__DIA__'::date, '__DIA__'::date),
  'recontagens', json_build_object(
     'pedidas', (select count(*) from public.recontagens r where (r.pedido_em at time zone 'Africa/Maputo')::date = '__DIA__'::date),
     'contadas', (select count(*) from public.recontagens r where (r.contada_em at time zone 'Africa/Maputo')::date = '__DIA__'::date),
     'validadas', (select count(*) from public.recontagens r where r.estado = 'validada' and (r.validada_em at time zone 'Africa/Maputo')::date = '__DIA__'::date),
     'por_encaminhar', (select count(*) from public.recontagens r where r.estado = 'por_encaminhar'),
     'por_validar', (select count(*) from public.recontagens r where r.estado = 'enviada')),
  'acompanhamentos', (select coalesce(json_agg(json_build_object('quem', p.nome, 'area_id', a.area_id, 'actividade', a.actividade, 'outra', a.actividade_outra, 'em', to_char(a.feito_em at time zone 'Africa/Maputo', 'HH24:MI'))), '[]')
     from public.acompanhamentos a join public.perfis p on p.id = a.perfil_id where a.data = '__DIA__'::date and not a.removido and not coalesce(a.teste, false)),
  -- v302: telefones com registos recusados pelo servidor há mais de 1 hora (o registo continua no telefone)
  'telefones', (select coalesce(json_agg(json_build_object('nome', pf.nome, 'papel', pf.papel, 'equipa', t.nome, 'tecnico', t.tecnico, 'supervisor', t.supervisor,
     'recusados', te.recusados, 'desde', to_char(te.recusa_desde at time zone 'Africa/Maputo', 'DD/MM HH24:MI'), 'versao', te.versao, 'recusas', te.recusas) order by te.recusa_desde), '[]')
     from public.telefones_estado te join public.perfis pf on pf.id = te.perfil_id left join public.activistas t on t.id = te.activista_id
     where te.recusados > 0 and te.recusa_desde < now() - interval '1 hour'),
  -- v374: campos com limites sobrepostos (estado de hoje; «desde» = dia em que apareceu)
  'sobreposicoes', public.sobreposicoes_lista(),
  'progresso', public.painel_agro_progresso()) dados;
