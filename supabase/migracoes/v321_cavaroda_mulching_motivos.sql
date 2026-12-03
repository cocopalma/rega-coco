-- v321 (03/12/2026, Valdo): dois números por dia (cava-roda e mulching); se forem diferentes a equipa diz porquê (na app).
-- Ao concluir o campo, todas as plantas com cava-roda devem ter mulching; senão o motivo é obrigatório (concluir_cavaroda2).
alter table public.actividades_campo add column if not exists dif_motivo text, add column if not exists dif_texto text;
alter table public.conclusoes_campo add column if not exists motivo_mulching text, add column if not exists motivo_mulching_texto text;
do $m$ declare d text; n text;
begin
  d := pg_get_functiondef('public.gravar_actividade(jsonb)'::regprocedure);
  n := replace(d, $a$  if coalesce((p->>'falta_mulching')::boolean, false) then update public.actividades_campo set falta_mulching = true where id = v_id; end if;$a$,
    $a$  if coalesce((p->>'falta_mulching')::boolean, false) or nullif(p->>'dif_motivo', '') is not null then
    update public.actividades_campo set falta_mulching = coalesce((p->>'falta_mulching')::boolean, false) or p->>'dif_motivo' = 'material',
      dif_motivo = nullif(p->>'dif_motivo', ''), dif_texto = nullif(trim(coalesce(p->>'dif_texto', '')), '') where id = v_id;
  end if;$a$);
  if n = d then raise exception 'gravar_actividade: âncora não encontrada'; end if; execute n;
  d := pg_get_functiondef('public.actividades_campo_lista(text)'::regprocedure);
  n := replace(d, $a$'falta_mulching', x.falta_mulching,$a$, $a$'falta_mulching', x.falta_mulching, 'dif_motivo', x.dif_motivo, 'dif_texto', x.dif_texto,$a$);
  if n = d then raise exception 'actividades_campo_lista: âncora não encontrada'; end if; execute n;
  d := pg_get_functiondef('public.painel_actividades(date, date)'::regprocedure);
  n := replace(d, $a$'falta_mulching', x.falta_mulching,$a$, $a$'falta_mulching', x.falta_mulching, 'dif_motivo', x.dif_motivo, 'dif_texto', x.dif_texto,$a$);
  if n = d then raise exception 'painel_actividades: âncora não encontrada'; end if; execute n;
  d := pg_get_functiondef('public.conclusao_campo(text)'::regprocedure);
  n := replace(d, $a$'recontagem', c.recontagem_id is not null,$a$, $a$'motivo_mulching', c.motivo_mulching, 'motivo_mulching_texto', c.motivo_mulching_texto, 'recontagem', c.recontagem_id is not null,$a$);
  if n = d then raise exception 'conclusao_campo: âncora não encontrada'; end if; execute n;
end $m$;

create or replace function public.concluir_cavaroda2(p_area text, p_em timestamptz default null, p_mot_mulching text default null, p_mot_texto text default null)
returns json language plpgsql security definer set search_path to '' as $$
declare t record; v_inst int; r json; v_mot text := nullif(p_mot_mulching, ''); v_txt text := nullif(trim(coalesce(p_mot_texto, '')), '');
begin
  if not privado.pode_concluir(p_area) then raise exception 'Só o técnico, o supervisor ou o gestor do campo concluem a cava-roda e o mulching'; end if;
  if exists (select 1 from public.conclusoes_campo k where k.area_id = p_area and not k.removido) then return public.concluir_cavaroda(p_area, p_em); end if;
  select coalesce(ar.instaladas, 0) into v_inst from public.areas ar where ar.id = p_area;
  select * into t from privado.cavaroda_campo(p_area);
  if least(coalesce(t.mulching, 0), v_inst) < least(coalesce(t.cavaroda, 0), v_inst) then
    if v_mot is null or v_mot <> all (array['material', 'outro']) then raise exception 'Há plantas com cava-roda sem mulching: diga porque faltam'; end if;
    if v_mot = 'outro' and (v_txt is null or length(v_txt) < 3) then raise exception 'Explique porque faltam plantas com mulching'; end if;
  else v_mot := null; v_txt := null; end if;
  r := public.concluir_cavaroda(p_area, p_em);
  if v_mot is not null then
    update public.conclusoes_campo set motivo_mulching = v_mot, motivo_mulching_texto = v_txt where area_id = p_area and not removido;
  end if;
  return r;
end $$;
revoke all on function public.concluir_cavaroda2(text, timestamptz, text, text) from public, anon;
grant execute on function public.concluir_cavaroda2(text, timestamptz, text, text) to authenticated, service_role;
