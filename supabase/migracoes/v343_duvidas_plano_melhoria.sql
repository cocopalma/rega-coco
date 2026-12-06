-- v343 (06/12/2026, Valdo: «Porque não fazes?» aos pontos 1–4 do que faltava; pedido de 06/12 «Pedido de desenvolvimento: app Agrotecnia»)
-- 1) hora limite do trabalho no campo às 14:30 (antes 15:00);
-- 2) dúvidas e orientações: o técnico pergunta ao supervisor; o supervisor responde ou escala à coordenação (motivo obrigatório);
--    a coordenação responde e o supervisor transmite à equipa; o técnico marca esclarecida. As dúvidas do supervisor vão à coordenação;
-- 3) painel semanal do plano de melhoria (até 23/12): uma nota de 0 a 10 por meta e a média (7 ou mais cumpre, de 5 a 7 a melhorar,
--    abaixo de 5 não cumpre; Valdo, 06/12: «Concordo»).

update public.config set valor = '"14:30"'::jsonb where chave = 'hora_limite_inicio';
insert into public.config (chave, valor) values ('plano_melhoria_inicio', '"2026-12-07"'::jsonb), ('plano_melhoria_fim', '"2026-12-23"'::jsonb),
  ('plano_presenca_inicio', '"06:00"'::jsonb), ('plano_presenca_fim', '"14:30"'::jsonb), ('duvidas_resposta_horas', '24'::jsonb)
on conflict (chave) do nothing;

-- ===================== dúvidas e orientações =====================
create table if not exists public.duvidas (
  id uuid primary key,
  autor uuid not null, papel text not null,
  categoria text not null check (categoria in ('rega', 'cavaroda', 'validacao', 'engajamento', 'logistica', 'outro')),
  texto text not null, foto_path text, area_id text,
  para uuid,                                  -- supervisor que responde (null = coordenação)
  estado text not null default 'aberta' check (estado in ('aberta', 'respondida', 'escalada', 'esclarecida')),
  criada_em timestamptz not null, recebida_em timestamptz not null default now(),
  primeira_resposta_em timestamptz,           -- 1.ª acção do supervisor (resposta ou escalada)
  escalada_em timestamptz, escalada_motivo text,
  coord_resposta_em timestamptz, esclarecida_em timestamptz,
  ja_orientado boolean not null default false, ja_orientado_nota text,
  removido boolean not null default false
);
alter table public.duvidas enable row level security;
drop trigger if exists guarda_so_teste on public.duvidas;
create trigger guarda_so_teste before insert or update or delete on public.duvidas for each row execute function privado.guarda_so_teste();

create table if not exists public.duvidas_passos (
  id uuid primary key,
  duvida_id uuid not null references public.duvidas(id),
  autor uuid not null, papel text not null,
  tipo text not null check (tipo in ('resposta', 'escalada', 'resposta_coord', 'transmitida', 'esclarecida', 'reaberta', 'ja_orientado')),
  texto text, em timestamptz not null, recebido_em timestamptz not null default now()
);
alter table public.duvidas_passos enable row level security;
create index if not exists duvidas_passos_d on public.duvidas_passos (duvida_id, em);
drop trigger if exists guarda_so_teste on public.duvidas_passos;
create trigger guarda_so_teste before insert or update or delete on public.duvidas_passos for each row execute function privado.guarda_so_teste();

-- supervisor do técnico: o supervisor das equipas desse técnico (activistas.tecnico / supervisor)
create or replace function privado.sup_do_tecnico(p_perfil uuid)
 returns uuid language sql stable security definer set search_path to ''
as $$
  select s.id from public.perfis s
   where s.papel = 'supervisor' and not coalesce(s.so_teste, false)
     and s.nome = (select mode() within group (order by a.supervisor) from public.activistas a join public.perfis t on t.id = p_perfil
                    where a.activo and a.tecnico = t.nome and a.supervisor is not null)
   limit 1
$$;

create or replace function public.gravar_duvida(p jsonb)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel(); v_id uuid := (p->>'id')::uuid; v_cat text := p->>'categoria'; v_txt text := trim(coalesce(p->>'texto', ''));
  v_foto text := nullif(p->>'foto', ''); v_para uuid;
begin
  if v_papel is null or v_papel not in ('tecnico', 'supervisor') then raise exception 'Só o técnico e o supervisor registam dúvidas'; end if;
  if exists (select 1 from public.duvidas where id = v_id) then return json_build_object('ja', true); end if;
  if coalesce(v_cat, '') not in ('rega', 'cavaroda', 'validacao', 'engajamento', 'logistica', 'outro') then raise exception 'Escolha o assunto'; end if;
  if length(v_txt) < 5 then raise exception 'Escreva a dúvida'; end if;
  if v_foto is not null and v_foto not like auth.uid()::text || '/duv-%' then raise exception 'Fotografia inválida'; end if;
  v_para := case when v_papel = 'tecnico' then privado.sup_do_tecnico(auth.uid()) end;
  insert into public.duvidas (id, autor, papel, categoria, texto, foto_path, area_id, para, criada_em)
  values (v_id, auth.uid(), v_papel, v_cat, left(v_txt, 2000), v_foto, nullif(p->>'area_id', ''), v_para, coalesce((p->>'em')::timestamptz, now()));
  return json_build_object('ok', true, 'para', (select nome from public.perfis where id = v_para));
end $function$;

create or replace function public.acao_duvida(p_id uuid, p_duvida uuid, p_tipo text, p_texto text, p_em timestamptz default null)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare d public.duvidas; v_papel text := privado.meu_papel(); v_em timestamptz := coalesce(p_em, now()); v_txt text := nullif(trim(coalesce(p_texto, '')), '');
  v_coord boolean := privado.gestor_principal();
begin
  if exists (select 1 from public.duvidas_passos where id = p_id) then return json_build_object('ja', true); end if;
  select * into d from public.duvidas where id = p_duvida and not removido for update;
  if d.id is null then raise exception 'Dúvida não encontrada'; end if;
  if p_tipo in ('resposta', 'escalada', 'resposta_coord', 'reaberta', 'ja_orientado') and length(coalesce(v_txt, '')) < 3 then raise exception 'Escreva o texto'; end if;
  if p_tipo = 'resposta' then
    if d.para is distinct from auth.uid() then raise exception 'Só o supervisor desta dúvida responde'; end if;
    if d.estado <> 'aberta' then return json_build_object('ja', true); end if;
    update public.duvidas set estado = 'respondida', primeira_resposta_em = coalesce(primeira_resposta_em, v_em) where id = d.id;
  elsif p_tipo = 'escalada' then
    if d.para is distinct from auth.uid() then raise exception 'Só o supervisor desta dúvida a passa à coordenação'; end if;
    if d.estado not in ('aberta', 'respondida') then return json_build_object('ja', true); end if;
    update public.duvidas set estado = 'escalada', escalada_em = v_em, escalada_motivo = v_txt, primeira_resposta_em = coalesce(primeira_resposta_em, v_em) where id = d.id;
  elsif p_tipo = 'resposta_coord' then
    if not v_coord then raise exception 'Só a coordenação responde a esta dúvida'; end if;
    if not (d.estado = 'escalada' or (d.para is null and d.estado = 'aberta')) then return json_build_object('ja', true); end if;
    update public.duvidas set coord_resposta_em = v_em, primeira_resposta_em = case when d.para is null then coalesce(primeira_resposta_em, v_em) else primeira_resposta_em end,
           estado = case when d.para is null then 'respondida' else 'escalada' end where id = d.id;
  elsif p_tipo = 'transmitida' then
    if d.para is distinct from auth.uid() then raise exception 'Só o supervisor desta dúvida transmite a resposta'; end if;
    if d.estado <> 'escalada' or d.coord_resposta_em is null then return json_build_object('ja', true); end if;
    update public.duvidas set estado = 'respondida' where id = d.id;
  elsif p_tipo in ('esclarecida', 'reaberta') then
    if d.autor <> auth.uid() then raise exception 'Só quem fez a pergunta a marca como esclarecida'; end if;
    if d.estado <> 'respondida' then return json_build_object('ja', true); end if;
    update public.duvidas set estado = case when p_tipo = 'esclarecida' then 'esclarecida' else 'aberta' end,
           esclarecida_em = case when p_tipo = 'esclarecida' then v_em end,
           escalada_em = case when p_tipo = 'reaberta' and d.para is null then null else escalada_em end where id = d.id;
  elsif p_tipo = 'ja_orientado' then
    if not v_coord then raise exception 'Só a coordenação marca «já orientado»'; end if;
    update public.duvidas set ja_orientado = true, ja_orientado_nota = v_txt where id = d.id;
  else raise exception 'Acção desconhecida';
  end if;
  insert into public.duvidas_passos (id, duvida_id, autor, papel, tipo, texto, em) values (p_id, d.id, auth.uid(), v_papel, p_tipo, v_txt, v_em);
  return json_build_object('ok', true);
end $function$;

-- lista: as minhas, as que me cabem responder; coordenação (gestor principal): as escaladas e as dos supervisores;
-- gestor, director e M&E: todas (só leitura). Últimos 60 dias e as que ainda não estão esclarecidas.
create or replace function public.duvidas_lista()
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel(); v_coord boolean := privado.gestor_principal();
begin
  if v_papel is null or v_papel not in ('tecnico', 'supervisor', 'gestor', 'director', 'me') then return '[]'::json; end if;
  return coalesce((select json_agg(x order by x.criada_em desc) from (
    select d.id, d.autor, pa.nome autor_nome, d.papel, d.categoria, d.texto, d.foto_path, d.area_id, a.produtor, a.comunidade,
           d.para, ps.nome para_nome, d.estado, d.criada_em, d.primeira_resposta_em, d.escalada_em, d.escalada_motivo, d.coord_resposta_em,
           d.esclarecida_em, d.ja_orientado, d.ja_orientado_nota,
           d.autor = auth.uid() minha, d.para = auth.uid() para_mim, v_coord coord,
           (select coalesce(json_agg(json_build_object('id', s.id, 'tipo', s.tipo, 'texto', s.texto, 'em', s.em, 'quem', q.nome, 'papel', s.papel) order by s.em), '[]'::json)
              from public.duvidas_passos s left join public.perfis q on q.id = s.autor where s.duvida_id = d.id) passos
      from public.duvidas d left join public.perfis pa on pa.id = d.autor left join public.perfis ps on ps.id = d.para
      left join public.areas a on a.id = d.area_id
     where not d.removido
       and (d.estado <> 'esclarecida' or d.criada_em > now() - interval '60 days')
       and (d.autor = auth.uid() or d.para = auth.uid() or v_papel in ('gestor', 'director', 'me'))) x), '[]'::json);
end $function$;

-- ===================== painel semanal do plano de melhoria =====================
-- Notas (0 a 10) por pessoa e por semana (segunda a sábado, desde plano_melhoria_inicio até ao fim ou hoje):
--  presença: parte do horário 06:00–14:30 coberta entre o 1.º e o último registo com GPS feito pela pessoa (média dos dias);
--  fecho do dia: dias fechados até às 18:00 ÷ dias de trabalho;
--  campos visitados: visitas de validação dos campos 2027 (campo + dia) ÷ (5 × dias), no máximo 10;
--  dúvidas (só supervisores): respondidas em 24 h ÷ recebidas e resolvidas sem escalar ÷ recebidas;
--  alertas tratados no próprio dia (equipas da pessoa): motivos por confirmar, medições da área por aprovar e registos preliminares;
--  sem casos na semana (dúvidas, alertas) = sem nota, não entra na média.
create or replace function privado.pm_registos(p_perfil uuid)
 returns table (em timestamptz) language sql stable security definer set search_path to ''
as $$
  select feito_em from public.acompanhamentos where perfil_id = p_perfil and not removido and lat is not null
  union all select feito_em from public.inventarios_morbidas where perfil_id = p_perfil and not removido and lat is not null
  union all select feito_em from public.expansao_registos where perfil_id = p_perfil and not removido and lat is not null
  union all select feito_em from public.expansao_evidencias where perfil_id = p_perfil and not removido and lat is not null
  union all select feito_em from public.candidatos_registos where feito_por = p_perfil and not removido and lat is not null
  union all select entrada_em from public.actividades_campo where user_id = p_perfil and not removido and entrada_lat is not null
  union all select saida_em from public.actividades_campo where user_id = p_perfil and not removido and saida_lat is not null
  union all select entrada_em from public.plantio_registos where user_id = p_perfil and not removido and entrada_lat is not null
  union all select saida_em from public.plantio_registos where user_id = p_perfil and not removido and saida_lat is not null
  union all select entrada_em from public.registos_rega where user_id = p_perfil and entrada_lat is not null
  union all select saida_em from public.registos_rega where user_id = p_perfil and saida_lat is not null
  union all select to_timestamp((q->>2)::double precision) from public.trilhos_nav t cross join lateral jsonb_array_elements(case when jsonb_typeof(t.pontos) = 'array' then t.pontos else '[]'::jsonb end) q
   where t.user_id = p_perfil and not coalesce(t.removido, false) and (case when jsonb_typeof(q) = 'array' then jsonb_array_length(q) else 0 end) >= 3
     and t.actualizado_em > now() - interval '60 days'
$$;

create or replace function public.painel_plano_melhoria(p_de date default null, p_ate date default null)
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel(); v_ini date; v_fim date; v_hoje date := (now() at time zone 'Africa/Maputo')::date;
  v_pi time; v_pf time; v_h int;
begin
  if v_papel is null or v_papel not in ('gestor', 'director', 'me', 'tecnico', 'supervisor') then return null; end if;
  v_ini := greatest(coalesce(p_de, '2000-01-01'), coalesce((select (valor #>> '{}')::date from public.config where chave = 'plano_melhoria_inicio'), date '2026-12-07'));
  v_fim := least(coalesce(p_ate, '2100-01-01'), coalesce((select (valor #>> '{}')::date from public.config where chave = 'plano_melhoria_fim'), date '2026-12-23'), v_hoje);
  v_pi := coalesce((select valor #>> '{}' from public.config where chave = 'plano_presenca_inicio'), '06:00')::time;
  v_pf := coalesce((select valor #>> '{}' from public.config where chave = 'plano_presenca_fim'), '14:30')::time;
  v_h := coalesce((select (valor #>> '{}')::int from public.config where chave = 'duvidas_resposta_horas'), 24);
  return json_build_object('inicio', v_ini, 'fim', v_fim,
    'plano_fim', (select valor #>> '{}' from public.config where chave = 'plano_melhoria_fim'),
    'presenca', to_char(v_pi, 'HH24:MI') || '–' || to_char(v_pf, 'HH24:MI'), 'meta_campos', 5, 'horas_resposta', v_h,
    'linhas', (select coalesce(json_agg(r order by r.semana, r.papel desc, r.nome), '[]'::json) from (
    with pessoas as (
      select p.id, p.nome, p.papel from public.perfis p where p.id in (select privado.monitores())
        and (v_papel in ('gestor', 'director', 'me') or p.id = auth.uid()
             or (v_papel = 'supervisor' and p.papel = 'tecnico' and privado.sup_do_tecnico(p.id) = auth.uid()))
    ), dias as (
      select d::date data, date_trunc('week', d)::date semana from generate_series(v_ini, v_fim, interval '1 day') d where extract(isodow from d) < 7
    ), reg as (
      select pe.id perfil, (x.em at time zone 'Africa/Maputo')::date data, min((x.em at time zone 'Africa/Maputo')::time) t1, max((x.em at time zone 'Africa/Maputo')::time) t2
        from pessoas pe cross join lateral privado.pm_registos(pe.id) x
       where (x.em at time zone 'Africa/Maputo')::date between v_ini and v_fim group by 1, 2
    ), pd as (
      select pe.id perfil, d.semana, d.data,
             coalesce(greatest(0, extract(epoch from (least(r.t2, v_pf) - greatest(r.t1, v_pi))) / extract(epoch from (v_pf - v_pi))), 0) cob,
             r.t1, r.t2,
             exists (select 1 from public.fechos_dia f where f.perfil_id = pe.id and f.data = d.data
                      and (f.fechado_em at time zone 'Africa/Maputo') <= d.data + time '18:00') fechou,
             (select count(distinct c.candidato_id) from public.candidatos_registos c where c.feito_por = pe.id and not c.removido and c.tipo = 'tecnico'
                and (c.feito_em at time zone 'Africa/Maputo')::date = d.data) campos
        from pessoas pe cross join dias d left join reg r on r.perfil = pe.id and r.data = d.data
    ), eq as (select pe.id perfil, t.id act from pessoas pe cross join lateral privado.equipas_de(pe.id) t(id)
    ), al as (   -- alertas gerados para as equipas da pessoa e se foram tratados no próprio dia
      select e.perfil, date_trunc('week', s.criado_em at time zone 'Africa/Maputo')::date semana,
             (s.confirmado_em is not null and (s.confirmado_em at time zone 'Africa/Maputo')::date = (s.criado_em at time zone 'Africa/Maputo')::date) tratado
        from eq e join public.dias_sem_rega s on s.activista_id = e.act
       where not s.removido and privado.dsr_rank_user(s.user_id) = 0 and (s.criado_em at time zone 'Africa/Maputo')::date between v_ini and v_fim
      union all
      select e.perfil, date_trunc('week', x.em at time zone 'Africa/Maputo')::date,
             exists (select 1 from public.alteracoes_areas y where y.area_id = x.area_id and y.campo = 'poligono' and y.valor_novo in ('aprovada', 'recusada')
                      and y.em > x.em and (y.em at time zone 'Africa/Maputo')::date = (x.em at time zone 'Africa/Maputo')::date)
        from eq e join public.areas a on a.activista_id = e.act join public.alteracoes_areas x on x.area_id = a.id
       where x.campo = 'poligono' and x.valor_novo like 'proposta do activista%' and (x.em at time zone 'Africa/Maputo')::date between v_ini and v_fim
      union all
      select e.perfil, date_trunc('week', c.feito_em at time zone 'Africa/Maputo')::date,
             (c.aprovado_em is not null and (c.aprovado_em at time zone 'Africa/Maputo')::date = (c.feito_em at time zone 'Africa/Maputo')::date)
        from eq e join public.perfis pa on pa.activista_id = e.act join public.candidatos_registos c on c.feito_por = pa.id
       where c.tipo = 'preliminar' and not c.removido and (c.feito_em at time zone 'Africa/Maputo')::date between v_ini and v_fim
    ), du as (
      select d.para perfil, date_trunc('week', d.criada_em at time zone 'Africa/Maputo')::date semana, count(*) recebidas,
             count(*) filter (where d.primeira_resposta_em is not null and d.primeira_resposta_em <= d.criada_em + make_interval(hours => v_h)) em_prazo,
             count(*) filter (where d.escalada_em is null and d.estado in ('respondida', 'esclarecida')) sem_escalar,
             count(*) filter (where d.escalada_em is not null) escaladas,
             count(*) filter (where d.primeira_resposta_em is null and d.criada_em < now() - interval '48 hours') abertas_48h
        from public.duvidas d where not d.removido and d.para is not null and (d.criada_em at time zone 'Africa/Maputo')::date between v_ini and v_fim group by 1, 2
    ), base as (
      select pe.id perfil_id, pe.nome, pe.papel, w.semana,
             count(*) dias, count(*) filter (where pd.t1 is not null) dias_com_registo,
             round((10 * avg(pd.cob))::numeric, 1) n_presenca,
             to_char(time '00:00' + avg(pd.t1 - time '00:00'), 'HH24:MI') inicio_medio, to_char(time '00:00' + avg(pd.t2 - time '00:00'), 'HH24:MI') fim_medio,
             count(*) filter (where pd.fechou) fechou, round((10.0 * count(*) filter (where pd.fechou) / count(*))::numeric, 1) n_fecho,
             sum(pd.campos)::int campos, round(least(10, 10.0 * sum(pd.campos) / (5 * count(*)))::numeric, 1) n_campos
        from pessoas pe join pd on pd.perfil = pe.id join (select distinct semana from dias) w on w.semana = pd.semana
       group by 1, 2, 3, 4
    )
    select b.*,
           (select count(*) from al where al.perfil = b.perfil_id and al.semana = b.semana) alertas,
           (select count(*) filter (where tratado) from al where al.perfil = b.perfil_id and al.semana = b.semana) alertas_tratados,
           (select round((10.0 * count(*) filter (where tratado) / nullif(count(*), 0))::numeric, 1) from al where al.perfil = b.perfil_id and al.semana = b.semana) n_alertas,
           du.recebidas duvidas, du.em_prazo duvidas_em_prazo, du.sem_escalar duvidas_sem_escalar, du.escaladas duvidas_escaladas, du.abertas_48h duvidas_abertas_48h,
           case when b.papel = 'supervisor' and du.recebidas > 0 then round((10.0 * du.em_prazo / du.recebidas)::numeric, 1) end n_resposta,
           case when b.papel = 'supervisor' and du.recebidas > 0 then round((10.0 * du.sem_escalar / du.recebidas)::numeric, 1) end n_sem_escalar,
           (select count(*) from public.duvidas d where d.autor = b.perfil_id and d.ja_orientado and date_trunc('week', d.criada_em at time zone 'Africa/Maputo')::date = b.semana) ja_orientadas
      from base b left join du on du.perfil = b.perfil_id and du.semana = b.semana
    ) r0 cross join lateral (
      select r0.*, round((select avg(v) from unnest(array[r0.n_presenca, r0.n_fecho, r0.n_campos, r0.n_alertas, r0.n_resposta, r0.n_sem_escalar]) v)::numeric, 1) media
    ) r));
end $function$;

revoke all on function public.gravar_duvida(jsonb), public.acao_duvida(uuid, uuid, text, text, timestamptz), public.duvidas_lista(),
  public.painel_plano_melhoria(date, date) from public, anon;
grant execute on function public.gravar_duvida(jsonb), public.acao_duvida(uuid, uuid, text, text, timestamptz), public.duvidas_lista(),
  public.painel_plano_melhoria(date, date) to authenticated;
revoke all on function privado.sup_do_tecnico(uuid), privado.pm_registos(uuid) from public, anon;
