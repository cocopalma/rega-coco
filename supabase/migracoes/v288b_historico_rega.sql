-- v288b (29/11/2026, Valdo: «No painel, histórico da rega, deve aparecer a informação sobre os campos que estavam na rega»):
-- com a rega desligada (config.rega_activa = false), as funções do histórico da rega contam os campos que estavam na rega a 29/11
-- (areas.na_rega, guardado pela v288) em vez dos campos activos (desde a v288 são todos os 1 900). Com a rega ligada, tudo como antes.
-- A activação de 29/11 (motivo «Agrotecnia: todos os campos…») não conta como «voltou à rega» nas listas dos retirados.
-- Muda só as condições sobre «activa»; o resto de cada função fica igual (substituição no texto da definição actual).

create or replace function privado.campo_rega(p_activa boolean, p_na_rega boolean)
returns boolean language sql stable set search_path to '' as $$
  select case when coalesce((select (c.valor #>> '{}')::boolean from public.config c where c.chave = 'rega_activa'), true)
              then p_activa else coalesce(p_na_rega, false) end
$$;

do $m$
declare
  f text; d text;
  act constant text := 'Agrotecnia: todos os campos de 2025 e 2026 activos (Valdo, 29/11/2026)';
begin
  foreach f in array array['public.painel_resumo_periodo', 'public.painel_zonas', 'privado.rondas', 'privado.regas_contadas',
                           'public.painel_nunca_agua', 'public.lista_campos_rega'] loop
    d := pg_get_functiondef(f::regproc);
    -- marcadores para colunas com nome (não podem levar a substituição geral)
    d := replace(d, ', a.activa, a.reactivada_em', ', @@AC@@ activa, a.reactivada_em');                -- painel_nunca_agua
    d := replace(d, 'select a.*, t.nome equipa', 'select a.*, @@AC@@ activa_r, t.nome equipa');      -- lista_campos_rega
    d := replace(d, 'b.activa', 'b.activa_r');                                                     -- lista_campos_rega
    d := replace(d, 'from public.areas where activa)', 'from public.areas where privado.campo_rega(activa, na_rega))');
    d := regexp_replace(d, '\m(a|ar)\.activa\M', 'privado.campo_rega(\1.activa, \1.na_rega)', 'g');
    d := replace(d, '@@AC@@', 'privado.campo_rega(a.activa, a.na_rega)');
    d := replace(d, 'where campo = ''activa'' order by', 'where campo = ''activa'' and motivo is distinct from ' || quote_literal(act) || ' order by');
    execute d;
  end loop;
end $m$;
