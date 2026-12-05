-- v335 (05/12/2026, Valdo: «A preparação e plantio devem estar juntos sempre»; «Sim, em princípio é isso» a um só registo)
-- A app regista a preparação das covas e o plantio num só registo (etapa 'preparacao_plantio', uma só quantidade: covas preparadas e plantadas).
-- O servidor guarda duas linhas em plantio_registos, para os totais, o painel e os relatórios continuarem a contar por etapa:
--   preparação (id do telefone, com os insumos) e plantio (id derivado do do telefone, para repetir o envio sem duplicar).
-- As versões em cache continuam a mandar 'preparacao' e 'plantio' em separado.
do $$
declare d text;
begin
  select pg_get_functiondef('public.gravar_plantio(jsonb)'::regprocedure) into d;
  if position('preparacao_plantio' in d) > 0 then return; end if;
  d := replace(d, 'CREATE OR REPLACE FUNCTION public.gravar_plantio(p jsonb)', 'CREATE OR REPLACE FUNCTION privado.gravar_plantio_um(p jsonb)');
  execute d;
end $$;
revoke all on function privado.gravar_plantio_um(jsonb) from public, anon, authenticated;

create or replace function public.gravar_plantio(p jsonb)
returns json language plpgsql security definer set search_path to '' as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_pl uuid; a json; b json;
begin
  if coalesce(p->>'etapa', '') <> 'preparacao_plantio' then return privado.gravar_plantio_um(p); end if;
  if v_id is null then raise exception 'Dados em falta'; end if;
  v_pl := md5(v_id::text || '-plantio')::uuid;
  a := privado.gravar_plantio_um(p || jsonb_build_object('etapa', 'preparacao'));
  b := privado.gravar_plantio_um(p || jsonb_build_object('etapa', 'plantio', 'id', v_pl::text));
  return json_build_object('id', v_id, 'id_plantio', v_pl, 'ja', coalesce((a->>'ja')::boolean, false) and coalesce((b->>'ja')::boolean, false),
    'insumos', a->'insumos', 'teste', coalesce((p->>'teste')::boolean, false));
end $$;
revoke all on function public.gravar_plantio(jsonb) from public, anon;
grant execute on function public.gravar_plantio(jsonb) to authenticated;
