-- v353 (07/12/2026, Valdo: «Sim» a pedir os 4 critérios também no «Validado»): quando a app manda «criterios» (v353 manda sempre),
-- o validado também tem de responder a água, limpeza, queimada e corte de árvores. As versões em cache (sem «criterios» no validado)
-- continuam a gravar como antes.
do $do$
declare d text := pg_get_functiondef('public.gravar_candidato_registo(jsonb)'::regprocedure);
        a text := 'if v_novo and v_est in (''nao_validado'', ''condicional'') then';
begin
  if strpos(d, a) = 0 then raise exception 'gravar_candidato_registo: texto não encontrado'; end if;
  if strpos(d, 'v353') > 0 then return; end if;
  execute replace(d, a, '-- v353: o validado também responde aos quatro critérios
  if v_novo and v_est = ''validado'' and (v_crit is null or not (v_crit ?& array[''agua'', ''limpo'', ''queimada'', ''corte''])) then
    raise exception ''Responda aos quatro critérios''; end if;
  ' || a);
end $do$;
