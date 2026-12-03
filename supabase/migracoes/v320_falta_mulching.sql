-- v320 (03/12/2026, Valdo: «quando faltar material de mulching ai sim, eles colocam como constrangimento que faltou material de mulching»)
-- A app passa a pedir um só número (plantas com cava-roda e mulching); com falta de material de mulching, marca-se o constrangimento
-- e escreve-se quantas ficaram com mulching. Coluna actividades_campo.falta_mulching; gravar_actividade guarda-a; a lista da ficha e o painel devolvem-na.
alter table public.actividades_campo add column if not exists falta_mulching boolean not null default false;
do $m$ declare d text; n text;
begin
  d := pg_get_functiondef('public.gravar_actividade(jsonb)'::regprocedure);
  n := replace(d, $a$  if v_act is not null and v_papel <> 'activista' and not exists (select 1 from public.jornadas j$a$,
    $a$  if coalesce((p->>'falta_mulching')::boolean, false) then update public.actividades_campo set falta_mulching = true where id = v_id; end if;
  if v_act is not null and v_papel <> 'activista' and not exists (select 1 from public.jornadas j$a$);
  if n = d then raise exception 'gravar_actividade: âncora não encontrada'; end if; execute n;
  d := pg_get_functiondef('public.actividades_campo_lista(text)'::regprocedure);
  n := replace(d, $a$'observacao', x.observacao,$a$, $a$'observacao', x.observacao, 'falta_mulching', x.falta_mulching,$a$);
  if n = d then raise exception 'actividades_campo_lista: âncora não encontrada'; end if; execute n;
  d := pg_get_functiondef('public.painel_actividades(date, date)'::regprocedure);
  n := replace(d, $a$'plantas_campo', x.plantas_campo,$a$, $a$'plantas_campo', x.plantas_campo, 'falta_mulching', x.falta_mulching,$a$);
  if n = d then raise exception 'painel_actividades: âncora não encontrada'; end if; execute n;
end $m$;
