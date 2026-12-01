-- v302 (01/12/2026, Valdo: «Trata disto»): passo C dos registos recusados (decisões do Valdo de 10/11/2026: aviso depois de 1 hora,
-- para o técnico e o supervisor; o activista não descarta nada). Cada telefone diz ao servidor quantos registos tem por enviar e quais o
-- servidor recusou; o «O meu dia» (técnico e supervisor das equipas) e Gestão › Equipa de campo mostram os que estão recusados há mais
-- de 1 hora. Só acrescenta; as funções existentes são alteradas por substituição exacta de texto.

create table if not exists public.telefones_estado (
  perfil_id uuid primary key references public.perfis(id) on delete cascade,
  activista_id uuid, papel text, versao text,
  por_enviar int not null default 0, recusados int not null default 0, recusa_desde timestamptz, recusas jsonb,
  ultima_sync timestamptz, actualizado_em timestamptz not null default now());
alter table public.telefones_estado enable row level security;
revoke all on public.telefones_estado from anon, authenticated;

create or replace function public.gravar_estado_telefone(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := auth.uid(); pf record; v_n int := greatest(0, least(100000, coalesce((p->>'recusados')::int, 0)));
begin
  if v_uid is null then raise exception 'sem acesso'; end if;
  select x.papel, x.activista_id into pf from public.perfis x where x.id = v_uid;
  if not found then raise exception 'sem acesso'; end if;
  insert into public.telefones_estado (perfil_id, activista_id, papel, versao, por_enviar, recusados, recusa_desde, recusas, ultima_sync, actualizado_em)
  values (v_uid, pf.activista_id, pf.papel, left(p->>'versao', 20), greatest(0, least(100000, coalesce((p->>'por_enviar')::int, 0))), v_n,
    case when v_n > 0 then nullif(p->>'recusa_desde', '')::timestamptz end,
    case when v_n > 0 and jsonb_typeof(p->'recusas') = 'array' then (select jsonb_agg(e) from (select e from jsonb_array_elements(p->'recusas') e limit 20) q) end,
    nullif(p->>'ultima_sync', '')::timestamptz, now())
  on conflict (perfil_id) do update set activista_id = excluded.activista_id, papel = excluded.papel, versao = excluded.versao, por_enviar = excluded.por_enviar,
    recusados = excluded.recusados, recusa_desde = excluded.recusa_desde, recusas = excluded.recusas, ultima_sync = excluded.ultima_sync, actualizado_em = now();
end $$;
revoke all on function public.gravar_estado_telefone(jsonb) from public, anon;
grant execute on function public.gravar_estado_telefone(jsonb) to authenticated;

do $do$
declare d text; n text;
begin
  -- O meu dia: telefones dos activistas das equipas com registos recusados há mais de 1 hora
  d := pg_get_functiondef('public.meu_dia(date)'::regprocedure);
  n := replace(d, $a$    'alertas', (select coalesce(json_agg(json_build_object('registo_id'$a$,
    $a$    -- v302: telefones com registos recusados há mais de 1 hora
    'telefones', (select coalesce(json_agg(json_build_object('nome', pf.nome, 'equipa', t.nome, 'recusados', te.recusados, 'por_enviar', te.por_enviar, 'desde', te.recusa_desde,
        'actualizado_em', te.actualizado_em, 'versao', te.versao, 'recusas', te.recusas) order by te.recusa_desde), '[]')
        from public.telefones_estado te join public.perfis pf on pf.id = te.perfil_id join public.activistas t on t.id = te.activista_id
        where te.activista_id = any(v_ids) and te.recusados > 0 and te.recusa_desde < now() - interval '1 hour'),
    'alertas', (select coalesce(json_agg(json_build_object('registo_id'$a$);
  if n = d then raise exception 'v302: meu_dia não mudou'; end if; execute n;
  -- Gestão › Equipa de campo: todos os telefones com registos recusados há mais de 1 hora
  d := pg_get_functiondef('public.gestao_equipa_campo(date)'::regprocedure);
  n := replace(d, $a$    'inicio', (select d from cini),$a$,
    $a$    'inicio', (select d from cini),
    'telefones', (select coalesce(json_agg(json_build_object('nome', pf.nome, 'papel', pf.papel, 'equipa', t.nome, 'tecnico', t.tecnico, 'supervisor', t.supervisor,
        'recusados', te.recusados, 'por_enviar', te.por_enviar, 'desde', te.recusa_desde, 'actualizado_em', te.actualizado_em, 'versao', te.versao, 'recusas', te.recusas) order by te.recusa_desde), '[]')
        from public.telefones_estado te join public.perfis pf on pf.id = te.perfil_id left join public.activistas t on t.id = te.activista_id
        where te.recusados > 0 and te.recusa_desde < now() - interval '1 hour'),$a$);
  if n = d then raise exception 'v302: gestao_equipa_campo não mudou'; end if; execute n;
end $do$;
