-- v341 (06/12/2026, Valdo: «Podes colocar isto na app, para podermos acompanhar o trabalho do Alafo?»; email ao Raul
-- «Metas de trabalho do activista Alafo José»): acompanhamento individual de um activista até uma data, com metas definidas
-- pelo supervisor (presença e horário em campo, registos preliminares por dia, qualidade = % aprovados pelo técnico, uso dos
-- grupos de trabalho), fotografia das metas assinadas, indicadores calculados pela app e ponto de situação semanal do
-- supervisor (às sextas), que chega ao gestor principal como mensagem. Precisa da v340 (candidatos_registos).

create table if not exists public.planos_individuais (
  id uuid primary key default gen_random_uuid(),
  activista_id uuid not null references public.activistas(id),
  de date not null, ate date not null, prazo_metas date,
  motivo text,
  metas jsonb,             -- {presenca_inicio:'06:00', presenca_fim:'14:30', prelim_dia:5, aprov_pct:80, grupos:'…', outras:'…'}
  metas_por uuid, metas_em timestamptz,
  foto_assinada text, assinada_em timestamptz,
  criado_por uuid not null, criado_em timestamptz not null default now(),
  removido boolean not null default false
);
create unique index if not exists planos_individuais_um on public.planos_individuais (activista_id) where not removido;
alter table public.planos_individuais enable row level security;
drop trigger if exists guarda_so_teste on public.planos_individuais;
create trigger guarda_so_teste before insert or update or delete on public.planos_individuais for each row execute function privado.guarda_so_teste();

create table if not exists public.pontos_situacao (
  id uuid primary key default gen_random_uuid(),
  plano_id uuid not null references public.planos_individuais(id),
  semana date not null,                     -- segunda-feira da semana
  avaliacao jsonb,                          -- {presenca, prelim, qualidade, grupos: 'cumpriu' | 'parte' | 'nao'}
  grupos_nota text,
  texto text not null,
  feito_por uuid not null, feito_em timestamptz not null default now(),
  removido boolean not null default false
);
create unique index if not exists pontos_situacao_um on public.pontos_situacao (plano_id, semana) where not removido;
alter table public.pontos_situacao enable row level security;
drop trigger if exists guarda_so_teste on public.pontos_situacao;
create trigger guarda_so_teste before insert or update or delete on public.pontos_situacao for each row execute function privado.guarda_so_teste();

-- quem vê: o próprio activista, técnico e supervisor da equipa, gestor, director e M&E (não o cliente nem o oficial)
create or replace function privado.pi_ve(p_act uuid)
 returns boolean language sql stable security definer set search_path to ''
as $$ select coalesce(privado.meu_papel() in ('gestor','director','me','tecnico','supervisor','activista') and p_act = any (privado.ids_visiveis()), false) $$;

-- quem escreve as metas e o ponto de situação: o supervisor da equipa (sem ve_tudo) e o gestor; nunca contas de testes
create or replace function privado.pi_escreve(p_act uuid)
 returns boolean language sql stable security definer set search_path to ''
as $$ select coalesce(not privado.so_teste() and (privado.meu_papel() = 'gestor'
      or (privado.meu_papel() = 'supervisor' and not privado.ve_tudo() and privado.equipa_minha(p_act))), false) $$;

-- indicadores por dia de trabalho (segunda a sábado) de p_de a min(p_ate, hoje): 1.º e último registo de trabalho com GPS
-- (entrada e fim das actividades, plantio, rega, registos dos candidatos 2027; o percurso GPS não conta: corre até às 18:00 com a
-- app aberta, mesmo sem trabalho), registos preliminares e a sua aprovação, motivo do dia
create or replace function privado.pi_dias(p_act uuid, p_de date, p_ate date)
 returns table (data date, primeiro timestamptz, ultimo timestamptz, n_reg integer, prelim integer, aprov integer,
                desaprov integer, por_aprovar integer, motivo text)
 language sql stable security definer set search_path to ''
as $$
  with dias as (
    select d::date as data from generate_series(p_de, least(p_ate, (now() at time zone 'Africa/Maputo')::date), interval '1 day') d
    where extract(isodow from d) < 7
  ), pf as (select id from public.perfis where activista_id = p_act),
  t as (
    select entrada_em as em from public.actividades_campo where activista_id = p_act and not removido and entrada_lat is not null
    union all select saida_em from public.actividades_campo where activista_id = p_act and not removido and saida_lat is not null
    union all select entrada_em from public.plantio_registos where activista_id = p_act and not removido and not teste and entrada_lat is not null
    union all select saida_em from public.plantio_registos where activista_id = p_act and not removido and not teste and saida_lat is not null
    union all select entrada_em from public.registos_rega where activista_id = p_act and not teste and entrada_lat is not null
    union all select saida_em from public.registos_rega where activista_id = p_act and not teste and saida_lat is not null
    union all select feito_em from public.candidatos_registos where feito_por in (select id from pf) and not removido and lat is not null
  ), td as (
    select (em at time zone 'Africa/Maputo')::date as data, min(em) primeiro, max(em) ultimo, count(*)::int n
    from t where em is not null group by 1
  ), pr as (
    select (feito_em at time zone 'Africa/Maputo')::date as data, count(*)::int prelim,
           count(*) filter (where aprovacao = 'aprovado')::int aprov,
           count(*) filter (where aprovacao = 'desaprovado')::int desaprov,
           count(*) filter (where aprovacao = 'por_aprovar')::int por_aprovar
    from public.candidatos_registos where tipo = 'preliminar' and not removido and feito_por in (select id from pf) group by 1
  )
  select d.data, td.primeiro, td.ultimo, coalesce(td.n, 0), coalesce(pr.prelim, 0), coalesce(pr.aprov, 0), coalesce(pr.desaprov, 0),
         coalesce(pr.por_aprovar, 0),
         (select string_agg(m.motivo, ', ') from privado.motivos_dia(p_act, d.data) m)
  from dias d left join td using (data) left join pr using (data) order by d.data
$$;

create or replace function privado.pi_json(p public.planos_individuais)
 returns jsonb language sql stable security definer set search_path to ''
as $$
  select jsonb_build_object('id', p.id, 'activista_id', p.activista_id, 'nome', a.nome, 'comunidade', a.comunidade_principal,
    'tecnico', a.tecnico, 'supervisor', a.supervisor, 'de', p.de, 'ate', p.ate, 'prazo_metas', p.prazo_metas, 'motivo', p.motivo,
    'metas', p.metas, 'metas_em', p.metas_em, 'metas_por_nome', (select nome from public.perfis where id = p.metas_por),
    'foto_assinada', p.foto_assinada, 'assinada_em', p.assinada_em, 'pode', privado.pi_escreve(p.activista_id),
    'criado_em', p.criado_em)
  from public.activistas a where a.id = p.activista_id
$$;

-- lista com o resumo desta semana (segunda até hoje)
create or replace function public.planos_individuais_lista()
 returns jsonb language sql stable security definer set search_path to ''
as $$
  select coalesce(jsonb_agg(privado.pi_json(p) || jsonb_build_object('semana', (
    select jsonb_build_object('de', min(x.data), 'dias', count(*), 'com_registo', count(*) filter (where x.n_reg > 0),
      'prelim', coalesce(sum(x.prelim), 0), 'aprov', coalesce(sum(x.aprov), 0), 'desaprov', coalesce(sum(x.desaprov), 0),
      'por_aprovar', coalesce(sum(x.por_aprovar), 0))
    from privado.pi_dias(p.activista_id, greatest(p.de, date_trunc('week', (now() at time zone 'Africa/Maputo'))::date), p.ate) x))
    order by p.ate), '[]'::jsonb)
  from public.planos_individuais p where not p.removido and privado.pi_ve(p.activista_id)
$$;

create or replace function public.plano_individual(p_id uuid)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare p public.planos_individuais;
begin
  select * into p from public.planos_individuais where id = p_id and not removido;
  if p.id is null or not privado.pi_ve(p.activista_id) then return null; end if;
  return privado.pi_json(p) || jsonb_build_object(
    'dias', (select coalesce(jsonb_agg(to_jsonb(x) order by x.data), '[]'::jsonb) from privado.pi_dias(p.activista_id, p.de, p.ate) x),
    'pontos', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'semana', s.semana, 'avaliacao', s.avaliacao,
        'grupos_nota', s.grupos_nota, 'texto', s.texto, 'feito_em', s.feito_em,
        'feito_por_nome', (select nome from public.perfis where id = s.feito_por)) order by s.semana desc), '[]'::jsonb)
      from public.pontos_situacao s where s.plano_id = p.id and not s.removido));
end $$;

create or replace function public.criar_plano_individual(p_activista uuid, p_de date, p_ate date, p_prazo date, p_motivo text)
 returns jsonb language plpgsql security definer set search_path to ''
as $$
declare v uuid;
begin
  if not privado.gestor_principal() then raise exception 'Só o gestor principal começa um acompanhamento'; end if;
  if p_ate < p_de then raise exception 'A data do fim é antes do início'; end if;
  if exists (select 1 from public.planos_individuais where activista_id = p_activista and not removido) then
    raise exception 'Este activista já está em acompanhamento'; end if;
  insert into public.planos_individuais (activista_id, de, ate, prazo_metas, motivo, criado_por)
  values (p_activista, p_de, p_ate, p_prazo, nullif(trim(p_motivo), ''), auth.uid()) returning id into v;
  return jsonb_build_object('id', v);
end $$;

create or replace function public.terminar_plano_individual(p_id uuid)
 returns jsonb language plpgsql security definer set search_path to ''
as $$
begin
  if not privado.gestor_principal() then raise exception 'Só o gestor principal termina um acompanhamento'; end if;
  update public.planos_individuais set removido = true where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.gravar_metas_individuais(p_id uuid, p_metas jsonb, p_foto text)
 returns jsonb language plpgsql security definer set search_path to ''
as $$
declare p public.planos_individuais; v_pd int; v_ap int;
begin
  select * into p from public.planos_individuais where id = p_id and not removido;
  if p.id is null then raise exception 'Acompanhamento não encontrado'; end if;
  if not privado.pi_escreve(p.activista_id) then raise exception 'Só o supervisor da equipa ou o gestor define as metas'; end if;
  if p_metas is not null then
    if coalesce(p_metas->>'presenca_inicio', '') !~ '^\d{2}:\d{2}$' or coalesce(p_metas->>'presenca_fim', '') !~ '^\d{2}:\d{2}$' then
      raise exception 'Escreva a hora do início e do fim (hh:mm)'; end if;
    v_pd := nullif(p_metas->>'prelim_dia', '')::int; v_ap := nullif(p_metas->>'aprov_pct', '')::int;
    if v_pd is null or v_pd < 0 or v_pd > 50 then raise exception 'Registos preliminares por dia: de 0 a 50'; end if;
    if v_ap is not null and (v_ap < 0 or v_ap > 100) then raise exception 'Percentagem aprovada: de 0 a 100'; end if;
    update public.planos_individuais set metas = p_metas, metas_por = auth.uid(), metas_em = now() where id = p_id;
  end if;
  if p_foto is not null then
    if split_part(p_foto, '/', 1) <> auth.uid()::text then raise exception 'Fotografia fora da sua pasta'; end if;
    update public.planos_individuais set foto_assinada = p_foto, assinada_em = now() where id = p_id;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.gravar_ponto_situacao(p_id uuid, p_plano uuid, p_semana date, p_avaliacao jsonb, p_grupos_nota text, p_texto text)
 returns jsonb language plpgsql security definer set search_path to ''
as $$
declare p public.planos_individuais; v_nome text; v_novo boolean; v_seg date := date_trunc('week', p_semana)::date;
begin
  select * into p from public.planos_individuais where id = p_plano and not removido;
  if p.id is null then raise exception 'Acompanhamento não encontrado'; end if;
  if not privado.pi_escreve(p.activista_id) then raise exception 'Só o supervisor da equipa ou o gestor escreve o ponto de situação'; end if;
  if length(trim(coalesce(p_texto, ''))) < 5 then raise exception 'Escreva o ponto de situação'; end if;
  v_novo := not exists (select 1 from public.pontos_situacao where plano_id = p_plano and semana = v_seg and not removido);
  insert into public.pontos_situacao (id, plano_id, semana, avaliacao, grupos_nota, texto, feito_por)
  values (p_id, p_plano, v_seg, p_avaliacao, nullif(trim(p_grupos_nota), ''), trim(p_texto), auth.uid())
  on conflict (plano_id, semana) where not removido do update set avaliacao = excluded.avaliacao, grupos_nota = excluded.grupos_nota,
    texto = excluded.texto, feito_por = excluded.feito_por, feito_em = now();
  select nome into v_nome from public.activistas where id = p.activista_id;
  insert into public.mensagens (para_perfil_id, de_perfil_id, texto)
  select g.id, auth.uid(), left('🎯 Ponto de situação de ' || v_nome || ' (semana de ' || to_char(v_seg, 'DD/MM') || ')'
       || case when v_novo then '' else ', corrigido' end || ': ' || trim(p_texto), 2000)
  from public.perfis g where g.papel = 'gestor' and g.gere_acessos is true and g.so_teste is not true and g.id <> auth.uid();
  return jsonb_build_object('ok', true, 'novo', v_novo);
end $$;

revoke all on function public.planos_individuais_lista(), public.plano_individual(uuid),
  public.criar_plano_individual(uuid, date, date, date, text), public.terminar_plano_individual(uuid),
  public.gravar_metas_individuais(uuid, jsonb, text), public.gravar_ponto_situacao(uuid, uuid, date, jsonb, text, text) from public, anon;
grant execute on function public.planos_individuais_lista(), public.plano_individual(uuid),
  public.criar_plano_individual(uuid, date, date, date, text), public.terminar_plano_individual(uuid),
  public.gravar_metas_individuais(uuid, jsonb, text), public.gravar_ponto_situacao(uuid, uuid, date, jsonb, text, text) to authenticated;
revoke all on function privado.pi_ve(uuid), privado.pi_escreve(uuid), privado.pi_dias(uuid, date, date),
  privado.pi_json(public.planos_individuais) from public, anon;
