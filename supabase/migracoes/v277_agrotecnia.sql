-- v277 (29/11/2026, Valdo: «Sim» à fase 1 da Agrotecnia): interruptor «Rega», limite das 15:00, entrada às 06:00,
-- cava-roda e mulching sem motivo de «não há rega» quando a rega está desligada, «Acompanhei…» com a actividade.
-- Só acrescenta ou ajusta; as versões da app em cache continuam a funcionar.

-- 1. configuração
insert into public.config (chave, valor) values ('rega_activa', 'false'::jsonb)
  on conflict (chave) do update set valor = excluded.valor;
update public.config set valor = '"15:00"'::jsonb where chave = 'hora_limite_inicio';
update public.config set valor = '"06:00"'::jsonb where chave = 'hora_chegada_equipa';

-- 2. interruptor (só o gestor principal)
create or replace function public.definir_rega_activa(p_activa boolean)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if not coalesce(privado.gestor_principal(), false) then raise exception 'Só o gestor principal liga ou desliga a rega.'; end if;
  insert into public.config (chave, valor) values ('rega_activa', to_jsonb(coalesce(p_activa, false)))
    on conflict (chave) do update set valor = excluded.valor;
  return jsonb_build_object('rega_activa', coalesce(p_activa, false));
end $$;
revoke all on function public.definir_rega_activa(boolean) from public, anon;
grant execute on function public.definir_rega_activa(boolean) to authenticated;

-- 3. textos das 15:30 e motivo «rega desligada» na cava-roda e no mulching; chegada também pela cava-roda
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.gravar_actividade(jsonb)'::regprocedure);
  n := replace(d, $q$array['tuk_tuk','avaria_tuk_tuk','avaria_camiao','sem_agua','chuva','material','outro']$q$,
                  $q$array['tuk_tuk','avaria_tuk_tuk','avaria_camiao','sem_agua','chuva','material','outro','rega_desligada']$q$);
  n := replace(n, 'Depois das 15:30 só se começa', 'Depois da hora limite só se começa');
  if n = d or position('rega_desligada' in n) = 0 then raise exception 'gravar_actividade: texto não encontrado'; end if;
  execute n;

  d := pg_get_functiondef('privado.rega_hora_limite()'::regprocedure);
  n := replace(d, 'Depois das 15:30 só se começa', 'Depois da hora limite só se começa');
  if n = d then raise exception 'rega_hora_limite: texto não encontrado'; end if;
  execute n;

  d := pg_get_functiondef('privado.pode_comecar(uuid,timestamptz)'::regprocedure);
  n := replace(d, $q$'15:30')$q$, $q$'15:00')$q$);
  if n = d then raise exception 'pode_comecar: texto não encontrado'; end if;
  execute n;

  d := pg_get_functiondef('public.cancelar_horas_extras(uuid)'::regprocedure);
  n := replace(d, $q$'15:30')$q$, $q$'15:00')$q$);
  if n = d then raise exception 'cancelar_horas_extras: texto não encontrado'; end if;
  execute n;

  d := pg_get_functiondef('public.meu_dia(date)'::regprocedure);
  n := replace(d, $q$'chegada', (select min(r.entrada_em) from public.registos_rega r where r.activista_id = t.id and r.data = v_d and not r.teste),$q$,
                  $q$'chegada', (select min(q.e) from (select r.entrada_em e from public.registos_rega r where r.activista_id = t.id and r.data = v_d and not r.teste
                                 union all select x.entrada_em from public.actividades_campo x where x.activista_id = t.id and x.data = v_d and not x.removido) q),$q$);
  if n = d then raise exception 'meu_dia: texto não encontrado'; end if;
  execute n;
end $do$;

-- 4. «Acompanhei…» com a actividade
alter table public.acompanhamentos add column if not exists actividade text, add column if not exists actividade_outra text;

create or replace function public.gravar_acompanhamento2(p_id uuid, p_area text, p_feito_em timestamptz, p_lat double precision, p_lon double precision,
  p_precisao integer, p_distancia integer, p_foto text, p_obs text, p_actividade text, p_outra text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r jsonb; v_out text := nullif(trim(coalesce(p_outra, '')), '');
begin
  if p_actividade is null or p_actividade <> all (array['rega','cavaroda','medicao','outra']) then raise exception 'Escolha a actividade que acompanhou.'; end if;
  if p_actividade = 'outra' and (v_out is null or length(v_out) < 3) then raise exception 'Escreva a actividade que acompanhou.'; end if;
  r := public.gravar_acompanhamento(p_id, p_area, p_feito_em, p_lat, p_lon, p_precisao, p_distancia, p_foto, p_obs);
  if not coalesce((r->>'repetido')::boolean, false) then
    update public.acompanhamentos set actividade = p_actividade, actividade_outra = case when p_actividade = 'outra' then v_out end where id = p_id;
  end if;
  return r;
end $$;
revoke all on function public.gravar_acompanhamento2(uuid,text,timestamptz,double precision,double precision,integer,integer,text,text,text,text) from public, anon;
grant execute on function public.gravar_acompanhamento2(uuid,text,timestamptz,double precision,double precision,integer,integer,text,text,text,text) to authenticated;

drop function if exists public.acompanhamentos_campo(text);
create function public.acompanhamentos_campo(p_area text)
 returns table(id uuid, data date, feito_em timestamptz, quem text, papel text, foto_path text, observacao text, distancia_m integer, meu boolean, teste boolean, actividade text, actividade_outra text)
 language sql stable security definer set search_path to '' as $$
  select c.id, c.data, c.feito_em, p.nome, c.papel,
         case when privado.meu_papel() = 'activista' and c.foto_path not like auth.uid()::text || '/%' then null else c.foto_path end,
         c.observacao, c.distancia_m, c.perfil_id = auth.uid(), c.teste, c.actividade, c.actividade_outra
  from public.acompanhamentos c join public.areas a on a.id = c.area_id left join public.perfis p on p.id = c.perfil_id
  where c.area_id = p_area and not c.removido and c.data >= (now() at time zone 'Africa/Maputo')::date - 30
    and (privado.le_area(a.activista_id, a.comunidade) or a.id = any(privado.areas_apoio()))
  order by c.feito_em desc limit 20
$$;
revoke all on function public.acompanhamentos_campo(text) from public, anon;
grant execute on function public.acompanhamentos_campo(text) to authenticated;
