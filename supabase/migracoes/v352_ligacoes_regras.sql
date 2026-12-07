-- v352 (07/12/2026, Valdo, depois da avaliação do Dalmar às ligações):
-- 1. Número novo dado na ligação fica «por confirmar» até o técnico ou o activista o confirmar no campo com o produtor.
-- 2. Lista A: quem diz que já limpou tem de ser visitado pelo técnico em 3 dias (config ligacoes_dias_tecnico).
--    Depois de 15/01 o condicional já não passa sozinho a não validado: o técnico é obrigado a visitar e decidir (Valdo: «os técnicos são obrigados a fazer validação»).
-- 3. Lista B: «Sim» só é prioritário com a água no campo ou a poucos metros (Valdo); o guião pergunta também a área e se cuida da rega.
--    Produtor que já está na lista A ou já é candidato (não criado por esta lista) não aparece na lista B.
-- 4. 3 tentativas sem resposta, ou número errado → o produtor vai para o activista visitar e actualizar o contacto.
-- 5. Painel: mudas confirmadas = área dos campos validados × 140 plantas/ha, contra a meta de 150 000 (Valdo).

insert into public.config (chave, valor) values
  ('ligacoes_tentativas', '3'::jsonb), ('ligacoes_dias_tecnico', '3'::jsonb),
  ('candidatos_meta_mudas', '150000'::jsonb), ('candidatos_plantas_ha', '140'::jsonb)
on conflict (chave) do update set valor = excluded.valor, alterado_em = now();

-- números novos dos produtores (dados na ligação: por confirmar; registados na visita do activista ou do técnico: confirmados)
create table if not exists public.ligacoes_telefones (
  id uuid primary key,
  lista text not null check (lista in ('limpeza', 'interesse')), alvo text not null,
  telefone text not null,
  origem text not null check (origem in ('ligacao', 'visita')), ligacao_id uuid,
  estado text not null check (estado in ('por_confirmar', 'confirmado', 'errado')),
  criado_por uuid not null, criado_em timestamptz not null, recebido_em timestamptz not null default now(),
  decidido_por uuid, decidido_em timestamptz, nota text);
create index if not exists ligacoes_telefones_alvo on public.ligacoes_telefones (lista, alvo);
alter table public.ligacoes_telefones enable row level security;
drop trigger if exists guarda_so_teste on public.ligacoes_telefones;
create trigger guarda_so_teste before insert or update or delete on public.ligacoes_telefones for each row execute function privado.guarda_so_teste();

-- visitas para actualizar o contacto (depois de 3 tentativas sem resposta ou de número errado)
create table if not exists public.ligacoes_visitas (
  id uuid primary key,
  lista text not null check (lista in ('limpeza', 'interesse')), alvo text not null,
  resultado text not null check (resultado in ('telefone_novo', 'numero_certo', 'sem_telefone', 'nao_encontrado')),
  nota text, lat double precision, lon double precision,
  feito_por uuid not null, papel text, feito_em timestamptz not null, recebido_em timestamptz not null default now(),
  removida boolean not null default false);
create index if not exists ligacoes_visitas_alvo on public.ligacoes_visitas (lista, alvo);
alter table public.ligacoes_visitas enable row level security;
drop trigger if exists guarda_so_teste on public.ligacoes_visitas;
create trigger guarda_so_teste before insert or update or delete on public.ligacoes_visitas for each row execute function privado.guarda_so_teste();

-- condicional depois do prazo continua condicional (com o aviso), até o técnico visitar e decidir
create or replace function privado.cand_estado()
 returns table(candidato_id text, estado text, motivo text, registo uuid, feito_em timestamptz, condicional_vencido boolean)
 language sql stable set search_path to ''
as $function$
  with u as (
    select distinct on (r.candidato_id) r.candidato_id, r.estado, r.motivo, r.id, r.feito_em
      from public.candidatos_registos r
     where not r.removido and (r.tipo in ('tecnico', 'navuna') or r.aprovacao = 'aprovado')
     order by r.candidato_id, coalesce(r.aprovado_em, r.feito_em) desc
  ), pz as (select coalesce((select valor #>> '{}' from public.config where chave = 'candidatos_prazo_condicional'), '2027-01-15')::date d)
  select u.candidato_id, u.estado, u.motivo, u.id, u.feito_em,
         u.estado = 'condicional' and (now() at time zone 'Africa/Maputo')::date > pz.d
    from u cross join pz
$function$;

-- telefone em uso: o número novo mais recente que não foi dado como errado; senão o da lista
create or replace function privado.lig_tel(p_lista text, p_alvo text, p_original text)
 returns table(telefone text, por_confirmar boolean)
 language sql stable set search_path to ''
as $$
  select coalesce(t.telefone, p_original), coalesce(t.estado = 'por_confirmar', false)
    from (select 1) x
    left join lateral (select t.telefone, t.estado from public.ligacoes_telefones t
                        where t.lista = p_lista and t.alvo = p_alvo and t.estado <> 'errado' order by t.criado_em desc limit 1) t on true
$$;

-- situação das tentativas: chamadas sem resposta seguidas desde a última ligação atendida, número novo ou visita que actualizou o contacto
create or replace function privado.lig_situacao(p_lista text, p_alvo text)
 returns table(n_sr integer, errado boolean, visita boolean, desde timestamptz, sem_telefone boolean, ult_visita json)
 language sql stable set search_path to ''
as $$
  with cfg as (select coalesce((select (valor #>> '{}')::int from public.config where chave = 'ligacoes_tentativas'), 3) n),
  r as (select greatest(
          coalesce((select max(l.feita_em) from public.ligacoes l where l.lista = p_lista and l.alvo = p_alvo and not l.removida and l.contacto in ('produtor', 'familia')), '-infinity'),
          coalesce((select max(t.criado_em) from public.ligacoes_telefones t where t.lista = p_lista and t.alvo = p_alvo and t.estado <> 'errado'), '-infinity'),
          coalesce((select max(v.feito_em) from public.ligacoes_visitas v where v.lista = p_lista and v.alvo = p_alvo and not v.removida and v.resultado in ('telefone_novo', 'numero_certo')), '-infinity')) t),
  c as (select count(*) filter (where l.contacto in ('nao_atendeu', 'sem_rede'))::int n_sr,
               coalesce(bool_or(l.contacto = 'numero_errado'), false) errado,
               min(l.feita_em) filter (where l.contacto = 'numero_errado') t_err,
               (array_agg(l.feita_em order by l.feita_em) filter (where l.contacto in ('nao_atendeu', 'sem_rede')))[(select n from cfg)] t_n
          from public.ligacoes l, r where l.lista = p_lista and l.alvo = p_alvo and not l.removida and l.feita_em > r.t),
  v as (select v.* from public.ligacoes_visitas v where v.lista = p_lista and v.alvo = p_alvo and not v.removida order by v.feito_em desc limit 1),
  st as (select exists (select 1 from v where v.resultado = 'sem_telefone'
                          and not exists (select 1 from public.ligacoes_telefones t where t.lista = p_lista and t.alvo = p_alvo and t.estado <> 'errado' and t.criado_em > v.feito_em)) s)
  select c.n_sr, c.errado, not st.s and (c.errado or c.n_sr >= (select n from cfg)),
         case when not st.s and (c.errado or c.n_sr >= (select n from cfg)) then least(c.t_err, c.t_n) end,
         st.s,
         (select json_build_object('resultado', v.resultado, 'nota', v.nota, 'feito_em', v.feito_em, 'quem', (select nome from public.perfis where id = v.feito_por))
            from v, r where v.resultado in ('nao_encontrado', 'sem_telefone') and v.feito_em > r.t)
    from c, st
$$;

-- produtores da lista B que não se ligam: já estão na lista A, ou já são candidatos que não vieram desta lista
create or replace function privado.lig_b_fora()
 returns table(pr text) language sql stable set search_path to ''
as $$
  with a as (select candidato_id from privado.lig_lista_a())
  select distinct upper(v.x) from public.candidatos c cross join lateral (values (c.id), (coalesce(c.navuna_ref, c.id))) v(x)
   where coalesce(c.origem, '') <> 'ligacao' or c.id in (select candidato_id from a)
$$;

create or replace function public.ligacoes_lista()
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_tel boolean := privado.lig_ve_tel(); v_hoje date := (now() at time zone 'Africa/Maputo')::date;
        v_n int := coalesce((select (valor #>> '{}')::int from public.config where chave = 'ligacoes_tentativas'), 3);
begin
  if not privado.lig_ve() then return null; end if;
  return json_build_object('hoje', v_hoje, 'tentativas', v_n,
   'limpeza', coalesce((select json_agg(x order by x.ordem_por, x.comunidade, x.nome) from (
      select a.candidato_id alvo, c.nome, c.comunidade, a.estado, a.motivo, a.condicao, a.so_ponto, a.visita_em, a.visita_por,
             case when v_tel then tt.telefone end telefone, tt.telefone is not null tem_telefone, tt.por_confirmar tel_por_confirmar,
             s.n, s.atendidas, s.ultima, s.proxima,
             si.n_sr, si.visita, si.desde visita_desde, si.errado visita_errado, si.sem_telefone, si.ult_visita,
             case when si.visita or si.sem_telefone then 2 when s.n = 0 or s.proxima <= v_hoje then 0 else 1 end ordem_por
        from privado.lig_lista_a() a join public.candidatos c on c.id = a.candidato_id
        cross join lateral privado.lig_tel('limpeza', a.candidato_id, a.telefone) tt
        cross join lateral privado.lig_situacao('limpeza', a.candidato_id) si
        cross join lateral (
          select count(*) n, count(*) filter (where l.contacto in ('produtor', 'familia')) atendidas,
                 (select json_build_object('id', u.id, 'feita_em', u.feita_em, 'contacto', u.contacto, 'respostas', u.respostas, 'quem', pu.nome)
                    from public.ligacoes u left join public.perfis pu on pu.id = u.feito_por
                   where u.lista = 'limpeza' and u.alvo = a.candidato_id and not u.removida order by u.feita_em desc limit 1) ultima,
                 (select u.proxima from public.ligacoes u where u.lista = 'limpeza' and u.alvo = a.candidato_id and not u.removida order by u.feita_em desc limit 1) proxima
            from public.ligacoes l where l.lista = 'limpeza' and l.alvo = a.candidato_id and not l.removida) s) x), '[]'::json),
   'interesse', coalesce((select json_agg(x order by x.ordem_por, x.ordem) from (
      select o.id alvo, o.pr, o.nome, o.comunidade, o.taxa, o.taxa_2025, o.taxa_2026, o.vivas, o.campos_por_contar, o.fase, o.ordem,
             case when v_tel then tt.telefone end telefone, tt.telefone is not null tem_telefone, tt.por_confirmar tel_por_confirmar,
             s.n, s.atendidas, s.ultima, s.proxima, s.candidato,
             si.n_sr, si.visita, si.desde visita_desde, si.errado visita_errado, si.sem_telefone, si.ult_visita,
             case when si.visita or si.sem_telefone then 2 when s.n = 0 or s.proxima <= v_hoje then 0 else 1 end ordem_por
        from public.ligacoes_sobrevivencia o
        cross join lateral privado.lig_tel('interesse', o.id, o.telefone) tt
        cross join lateral privado.lig_situacao('interesse', o.id) si
        cross join lateral (
          select count(*) n, count(*) filter (where l.contacto in ('produtor', 'familia')) atendidas,
                 (select json_build_object('id', u.id, 'feita_em', u.feita_em, 'contacto', u.contacto, 'respostas', u.respostas, 'quem', pu.nome)
                    from public.ligacoes u left join public.perfis pu on pu.id = u.feito_por
                   where u.lista = 'interesse' and u.alvo = o.id and not u.removida order by u.feita_em desc limit 1) ultima,
                 (select u.proxima from public.ligacoes u where u.lista = 'interesse' and u.alvo = o.id and not u.removida order by u.feita_em desc limit 1) proxima,
                 (select max(u.candidato_criado) from public.ligacoes u where u.lista = 'interesse' and u.alvo = o.id and not u.removida) candidato
            from public.ligacoes l where l.lista = 'interesse' and l.alvo = o.id and not l.removida) s
       where o.activo and upper(o.pr) not in (select f.pr from privado.lig_b_fora() f)) x), '[]'::json));
end $function$;
revoke all on function public.ligacoes_lista() from public, anon;
grant execute on function public.ligacoes_lista() to authenticated;

create or replace function public.gravar_ligacao(p jsonb)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel(); v_id uuid; v_lista text := p->>'lista'; v_alvo text := p->>'alvo';
        v_cont text := p->>'contacto'; v_r jsonb := coalesce(p->'respostas', '{}'::jsonb); v_em timestamptz;
        v_hoje date := (now() at time zone 'Africa/Maputo')::date; v_prox date; v_cand text; o record; v_quem text;
        v_atendeu boolean; v_prio boolean := false; v_tel text := regexp_replace(coalesce(p->>'telefone_novo', ''), '\D', '', 'g'); v_com text;
begin
  if v_papel is null or v_papel not in ('ligacoes', 'gestor') or privado.so_teste() then raise exception 'Só quem faz as ligações regista ligações'; end if;
  begin v_id := (p->>'id')::uuid; exception when others then raise exception 'Identificador inválido'; end;
  if exists (select 1 from public.ligacoes where id = v_id) then
    return json_build_object('ja', true, 'id', v_id, 'candidato', (select candidato_criado from public.ligacoes where id = v_id));
  end if;
  if v_lista not in ('limpeza', 'interesse') then raise exception 'Lista inválida'; end if;
  if v_cont is null or v_cont not in ('produtor', 'familia', 'numero_errado', 'nao_atendeu', 'sem_rede') then raise exception 'Escolha quem atendeu'; end if;
  if v_tel <> '' and length(v_tel) not between 9 and 12 then raise exception 'O número novo deve ter 9 a 12 algarismos'; end if;
  v_em := coalesce((p->>'feita_em')::timestamptz, now());
  if v_em > now() + interval '10 minutes' or v_em < now() - interval '14 days' then raise exception 'Data da ligação inválida'; end if;
  if v_lista = 'limpeza' then
    if not exists (select 1 from public.candidatos where id = v_alvo) then raise exception 'Produtor não encontrado'; end if;
  else
    select * into o from public.ligacoes_sobrevivencia where id = v_alvo;
    if not found then raise exception 'Produtor não encontrado'; end if;
  end if;
  v_atendeu := v_cont in ('produtor', 'familia');
  if v_atendeu then
    if v_lista = 'limpeza' then
      if coalesce(v_r->>'limpou', '') not in ('sim', 'parte', 'nao', 'nao_vai') then raise exception 'Responda se já limpou'; end if;
      if coalesce(v_r->>'interesse', '') not in ('sim', 'nao', 'nao_sabe') then raise exception 'Responda se continua interessado'; end if;
      if v_r->>'interesse' = 'nao' and length(trim(coalesce(v_r->>'porque', ''))) < 3 then raise exception 'Escreva porque não continua interessado'; end if;
    else
      if coalesce(v_r->>'quer', '') not in ('sim', 'nao', 'pensar') then raise exception 'Responda se quer plantar mais coco'; end if;
      if v_r->>'quer' = 'nao' and coalesce(v_r->>'porque', '') not in ('terreno', 'tempo', 'agua', 'outro') then raise exception 'Escolha porque não quer'; end if;
      if v_r->>'quer' = 'nao' and v_r->>'porque' = 'outro' and length(trim(coalesce(v_r->>'porque_texto', ''))) < 3 then raise exception 'Escreva porque não quer'; end if;
      if v_r->>'quer' = 'sim' then
        if coalesce(v_r->>'terreno', '') not in ('limpo', 'por_limpar', 'nao') then raise exception 'Responda se tem terreno novo'; end if;
        -- v352: onde fica a água (campo, perto, longe, nao); as versões antigas mandam sim/nao/nao_sabe
        if coalesce(v_r->>'agua', '') not in ('campo', 'perto', 'longe', 'nao', 'sim', 'nao_sabe') then raise exception 'Responda onde fica a água'; end if;
        if v_r->>'agua' in ('campo', 'perto', 'longe') or (v_r->>'agua' = 'nao' and v_r ? 'cuida') then
          if coalesce(v_r->>'cuida', '') not in ('sim', 'nao') then raise exception 'Responda se vai cuidar da rega'; end if;
          if coalesce(v_r->>'area_ha', '') <> 'nao_sabe' and coalesce(nullif(v_r->>'area_ha', '')::numeric, 0) <= 0 then raise exception 'Escreva a área em hectares (ou «Não sabe»)'; end if;
        end if;
        v_prio := v_r->>'agua' in ('campo', 'perto', 'sim');   -- Valdo: «Água próximo. É no campo ou a poucos metros.»
      end if;
    end if;
  end if;
  begin v_prox := nullif(p->>'proxima', '')::date; exception when others then v_prox := null; end;
  if v_prox is null then
    if v_cont in ('nao_atendeu', 'sem_rede') then v_prox := privado.dia_verif(v_hoje);
    elsif v_lista = 'limpeza' and v_r->>'limpou' in ('parte', 'nao') then begin v_prox := nullif(v_r->>'ate', '')::date; exception when others then v_prox := null; end;
    elsif v_lista = 'interesse' and v_r->>'quer' = 'pensar' then begin v_prox := nullif(v_r->>'voltar', '')::date; exception when others then v_prox := null; end;
    end if;
  end if;
  -- número novo dado na ligação: pode ligar-se logo, no mesmo dia (Valdo: «Ou no mesmo dia»)
  if v_tel <> '' and v_prox is null and not v_atendeu then v_prox := v_hoje; end if;
  if v_prox is not null and v_prox < v_hoje then v_prox := v_hoje; end if;
  if v_lista = 'interesse' and v_atendeu and v_r->>'quer' = 'sim' then
    select id into v_cand from public.candidatos where upper(id) = upper(o.pr) or upper(coalesce(navuna_ref, '')) = upper(o.pr) order by activo desc limit 1;
    select nome into v_quem from public.perfis where id = auth.uid();
    if v_cand is null then
      v_cand := o.pr;
      insert into public.candidatos (id, nome, comunidade, data_registo, prioritario, fonte, activo, origem, ligacao_id)
      values (v_cand, o.nome, o.comunidade, null, v_prio,
              'Agrotecnia: interesse confirmado por ligação (' || coalesce(v_quem, '?') || ', ' || to_char(v_hoje, 'DD/MM/YYYY') || '); sobrevivência '
                || coalesce(round(o.taxa * 100)::text || ' %', '?') || ' (lista do M&E, fase ' || o.fase || ')'
                || case when v_prio then '' else '; não prioritário: a água não fica no campo nem a poucos metros' end,
              privado.cand_fase1(o.comunidade, v_prio), 'ligacao', v_id);
    else
      select comunidade into v_com from public.candidatos where id = v_cand;
      update public.candidatos set prioritario = prioritario or v_prio, activo = activo or privado.cand_fase1(v_com, prioritario or v_prio),
             origem = coalesce(origem, 'ligacao'), ligacao_id = coalesce(ligacao_id, v_id) where id = v_cand;
    end if;
  end if;
  insert into public.ligacoes (id, lista, alvo, feita_em, contacto, respostas, proxima, observacao, feito_por, papel, candidato_criado)
  values (v_id, v_lista, v_alvo, v_em, v_cont, case when v_atendeu then v_r else '{}'::jsonb end, v_prox,
          nullif(trim(coalesce(p->>'observacao', '')), ''), auth.uid(), v_papel, v_cand);
  if v_tel <> '' then
    insert into public.ligacoes_telefones (id, lista, alvo, telefone, origem, ligacao_id, estado, criado_por, criado_em)
    values (md5(v_id::text || '-tel')::uuid, v_lista, v_alvo, v_tel, 'ligacao', v_id, 'por_confirmar', auth.uid(), v_em);
  end if;
  return json_build_object('ok', true, 'id', v_id, 'proxima', v_prox, 'candidato', v_cand, 'prioritario', v_prio,
                           'situacao', (select row_to_json(s) from privado.lig_situacao(v_lista, v_alvo) s));
end $function$;
revoke all on function public.gravar_ligacao(jsonb) from public, anon;
grant execute on function public.gravar_ligacao(jsonb) to authenticated;

-- lista A: quem diz que já limpou; o técnico tem 3 dias (a contar do dia da ligação, ou do dia em que o produtor pode estar no campo)
create or replace function public.ligacoes_limpos()
 returns json language sql stable security definer set search_path to ''
as $function$
  with cfg as (select coalesce((select (valor #>> '{}')::int from public.config where chave = 'ligacoes_dias_tecnico'), 3) d)
  select coalesce(json_agg(x order by x.prazo, x.feita_em), '[]'::json) from (
    select y.*, y.base + (select d from cfg) prazo, y.base + (select d from cfg) < (now() at time zone 'Africa/Maputo')::date atrasado from (
      select distinct on (l.alvo) l.alvo candidato_id, c.nome, c.comunidade, l.feita_em, l.respostas->>'limpou' limpou,
             l.respostas->>'dia_tecnico' dia_tecnico, pu.nome quem,
             greatest((l.feita_em at time zone 'Africa/Maputo')::date,
                      case when l.respostas->>'dia_tecnico' ~ '^\d{4}-\d{2}-\d{2}$' then (l.respostas->>'dia_tecnico')::date end) base
        from public.ligacoes l join public.candidatos c on c.id = l.alvo and c.activo
        left join public.perfis pu on pu.id = l.feito_por
       where l.lista = 'limpeza' and not l.removida and l.contacto in ('produtor', 'familia')
         and privado.meu_papel() in ('tecnico', 'supervisor', 'gestor', 'director', 'me')
       order by l.alvo, l.feita_em desc) y
     where y.limpou = 'sim'
       and not exists (select 1 from public.candidatos_registos r where r.candidato_id = y.candidato_id and not r.removido and r.tipo = 'tecnico' and r.feito_em > y.feita_em)) x
$function$;
revoke all on function public.ligacoes_limpos() from public, anon;
grant execute on function public.ligacoes_limpos() to authenticated;

-- produtor ligado a um activista: lista B pelos campos do PR; lista A pela comunidade do activista (como nos candidatos)
create or replace function privado.lig_do_activista(p_lista text, p_alvo text, p_pr text, p_com text)
 returns boolean language sql stable set search_path to ''
as $$
  select case when p_lista = 'interesse' then exists (select 1 from public.areas a where upper(a.pr) = upper(p_pr) and a.activa and a.activista_id = privado.meu_activista())
              else exists (select 1 from public.candidatos c left join public.candidatos_comunidades cc on cc.comunidade = c.comunidade
                            where c.id = p_alvo and coalesce(cc.com_activistas, c.comunidade) = privado.cand_com_activista()) end
$$;

-- para o activista, o técnico e o supervisor: visitas para actualizar o contacto e números novos por confirmar no campo
create or replace function public.ligacoes_campo()
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel();
begin
  if v_papel is null or v_papel not in ('activista', 'tecnico', 'supervisor', 'gestor') then return null; end if;
  return (with t as (
      select 'limpeza'::text lista, a.candidato_id alvo, c.nome, c.comunidade, coalesce(c.navuna_ref, c.id) pr
        from privado.lig_lista_a() a join public.candidatos c on c.id = a.candidato_id
      union all
      select 'interesse', o.id, o.nome, o.comunidade, o.pr from public.ligacoes_sobrevivencia o
       where o.activo and upper(o.pr) not in (select f.pr from privado.lig_b_fora() f)),
    tv as (select t.*, (select string_agg(distinct ac.nome, ', ') from public.areas a join public.activistas ac on ac.id = a.activista_id
                         where t.lista = 'interesse' and upper(a.pr) = upper(t.pr) and a.activa) activistas
             from t where v_papel <> 'activista' or privado.lig_do_activista(t.lista, t.alvo, t.pr, t.comunidade))
    select json_build_object(
      'visitas', coalesce((select json_agg(json_build_object('lista', tv.lista, 'alvo', tv.alvo, 'nome', tv.nome, 'comunidade', tv.comunidade, 'pr', tv.pr,
                                   'activistas', tv.activistas, 'motivo', case when s.errado then 'numero_errado' else 'tentativas' end, 'n_sr', s.n_sr,
                                   'desde', s.desde, 'ult_visita', s.ult_visita) order by s.desde)
                             from tv cross join lateral privado.lig_situacao(tv.lista, tv.alvo) s where s.visita), '[]'::json),
      'telefones', coalesce((select json_agg(json_build_object('id', x.id, 'lista', x.lista, 'alvo', x.alvo, 'nome', tv.nome, 'comunidade', tv.comunidade, 'pr', tv.pr,
                                   'activistas', tv.activistas, 'telefone', x.telefone, 'criado_em', x.criado_em, 'quem', (select nome from public.perfis where id = x.criado_por)) order by x.criado_em)
                             from public.ligacoes_telefones x join tv on tv.lista = x.lista and tv.alvo = x.alvo
                            where x.estado = 'por_confirmar'), '[]'::json)));
end $function$;
revoke all on function public.ligacoes_campo() from public, anon;
grant execute on function public.ligacoes_campo() to authenticated;

-- visita para actualizar o contacto (activista do produtor, técnico, supervisor, gestor)
create or replace function public.gravar_visita_ligacao(p jsonb)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel(); v_id uuid; v_lista text := p->>'lista'; v_alvo text := p->>'alvo'; v_res text := p->>'resultado';
        v_tel text := regexp_replace(coalesce(p->>'telefone', ''), '\D', '', 'g'); v_em timestamptz; v_pr text; v_com text;
begin
  if v_papel is null or v_papel not in ('activista', 'tecnico', 'supervisor', 'gestor') or privado.so_teste() then raise exception 'Só activistas, técnicos e supervisores registam esta visita'; end if;
  begin v_id := (p->>'id')::uuid; exception when others then raise exception 'Identificador inválido'; end;
  if exists (select 1 from public.ligacoes_visitas where id = v_id) then return json_build_object('ja', true, 'id', v_id); end if;
  if v_lista = 'limpeza' then select coalesce(navuna_ref, id), comunidade into v_pr, v_com from public.candidatos where id = v_alvo;
  elsif v_lista = 'interesse' then select pr, comunidade into v_pr, v_com from public.ligacoes_sobrevivencia where id = v_alvo;
  else raise exception 'Lista inválida'; end if;
  if v_pr is null then raise exception 'Produtor não encontrado'; end if;
  if v_papel = 'activista' and not privado.lig_do_activista(v_lista, v_alvo, v_pr, v_com) then raise exception 'Este produtor não é da sua equipa'; end if;
  if v_res is null or v_res not in ('telefone_novo', 'numero_certo', 'sem_telefone', 'nao_encontrado') then raise exception 'Escolha o resultado da visita'; end if;
  if v_res = 'telefone_novo' and length(v_tel) not between 9 and 12 then raise exception 'O número deve ter 9 a 12 algarismos'; end if;
  if v_res = 'nao_encontrado' and length(trim(coalesce(p->>'nota', ''))) < 3 then raise exception 'Escreva o que aconteceu'; end if;
  v_em := coalesce((p->>'feito_em')::timestamptz, now());
  if v_em > now() + interval '10 minutes' or v_em < now() - interval '14 days' then raise exception 'Data inválida'; end if;
  insert into public.ligacoes_visitas (id, lista, alvo, resultado, nota, lat, lon, feito_por, papel, feito_em)
  values (v_id, v_lista, v_alvo, v_res, nullif(trim(coalesce(p->>'nota', '')), ''), nullif(p->>'lat', '')::double precision, nullif(p->>'lon', '')::double precision, auth.uid(), v_papel, v_em);
  if v_res = 'telefone_novo' then
    insert into public.ligacoes_telefones (id, lista, alvo, telefone, origem, estado, criado_por, criado_em, decidido_por, decidido_em)
    values (md5(v_id::text || '-tel')::uuid, v_lista, v_alvo, v_tel, 'visita', 'confirmado', auth.uid(), v_em, auth.uid(), v_em);
  end if;
  return json_build_object('ok', true, 'id', v_id);
end $function$;
revoke all on function public.gravar_visita_ligacao(jsonb) from public, anon;
grant execute on function public.gravar_visita_ligacao(jsonb) to authenticated;

-- número novo dado na ligação: confirmado ou errado (no campo, com o produtor)
create or replace function public.confirmar_telefone_ligacao(p_id uuid, p_certo boolean, p_nota text default null, p_em timestamptz default null)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel(); x record; v_pr text; v_com text;
begin
  if v_papel is null or v_papel not in ('activista', 'tecnico', 'supervisor', 'gestor') or privado.so_teste() then raise exception 'Só activistas, técnicos e supervisores confirmam o número'; end if;
  select * into x from public.ligacoes_telefones where id = p_id;
  if not found then raise exception 'Número não encontrado'; end if;
  if x.estado <> 'por_confirmar' then return json_build_object('ja', true, 'estado', x.estado); end if;
  if x.lista = 'limpeza' then select coalesce(navuna_ref, id), comunidade into v_pr, v_com from public.candidatos where id = x.alvo;
  else select pr, comunidade into v_pr, v_com from public.ligacoes_sobrevivencia where id = x.alvo; end if;
  if v_papel = 'activista' and not privado.lig_do_activista(x.lista, x.alvo, v_pr, v_com) then raise exception 'Este produtor não é da sua equipa'; end if;
  update public.ligacoes_telefones set estado = case when p_certo then 'confirmado' else 'errado' end, decidido_por = auth.uid(),
         decidido_em = coalesce(p_em, now()), nota = nullif(trim(coalesce(p_nota, '')), '') where id = p_id;
  return json_build_object('ok', true, 'estado', case when p_certo then 'confirmado' else 'errado' end);
end $function$;
revoke all on function public.confirmar_telefone_ligacao(uuid, boolean, text, timestamptz) from public, anon;
grant execute on function public.confirmar_telefone_ligacao(uuid, boolean, text, timestamptz) to authenticated;

-- painel das ligações: + situação (visitas, números por confirmar, sem contacto) e lista B por comunidade
create or replace function public.painel_ligacoes(p_de date default null, p_ate date default null)
 returns json language sql stable security definer set search_path to ''
as $function$
  with l as (
    select l.*, (l.feita_em at time zone 'Africa/Maputo')::date dia,
           case when l.lista = 'limpeza' then c.comunidade else o.comunidade end comunidade,
           case when l.lista = 'limpeza' then c.nome else o.nome end nome
      from public.ligacoes l
      left join public.candidatos c on l.lista = 'limpeza' and c.id = l.alvo
      left join public.ligacoes_sobrevivencia o on l.lista = 'interesse' and o.id = l.alvo
     where not l.removida
       and (p_de is null or (l.feita_em at time zone 'Africa/Maputo')::date >= p_de)
       and (p_ate is null or (l.feita_em at time zone 'Africa/Maputo')::date <= p_ate)),
  b as (select o.*, s.visita, s.sem_telefone,
               (select u.respostas from public.ligacoes u where u.lista = 'interesse' and u.alvo = o.id and not u.removida and u.contacto in ('produtor', 'familia') order by u.feita_em desc limit 1) resp,
               exists (select 1 from public.ligacoes u where u.lista = 'interesse' and u.alvo = o.id and not u.removida) ligado
          from public.ligacoes_sobrevivencia o cross join lateral privado.lig_situacao('interesse', o.id) s
         where o.activo and upper(o.pr) not in (select f.pr from privado.lig_b_fora() f)),
  a as (select a.candidato_id, s.visita, s.sem_telefone from privado.lig_lista_a() a cross join lateral privado.lig_situacao('limpeza', a.candidato_id) s)
  select case when privado.meu_papel() not in ('gestor', 'director', 'me', 'ligacoes', 'tecnico', 'supervisor', 'cliente') then null else json_build_object(
    'total_a', (select count(*) from a),
    'total_b', (select count(*) from b),
    'tentativas', coalesce((select (valor #>> '{}')::int from public.config where chave = 'ligacoes_tentativas'), 3),
    'visitas', (select count(*) filter (where visita) from a) + (select count(*) filter (where visita) from b),
    'sem_telefone', (select count(*) filter (where sem_telefone) from a) + (select count(*) filter (where sem_telefone) from b),
    'tel_por_confirmar', (select count(*) from public.ligacoes_telefones where estado = 'por_confirmar'),
    'por_comunidade', coalesce((select json_agg(z order by z.comunidade) from (
        select comunidade, count(*) lista, count(*) filter (where ligado) ligados, count(*) filter (where resp is not null) atendidos,
               count(*) filter (where resp->>'quer' = 'sim') querem,
               count(*) filter (where resp->>'quer' = 'sim' and resp->>'agua' in ('campo', 'perto', 'sim')) prioritarios,
               count(*) filter (where visita) visitas
          from b group by comunidade) z), '[]'::json),
    'por_dia', coalesce((select json_agg(d order by d.dia, d.lista) from (
        select dia, lista, count(*) ligacoes, count(distinct alvo) produtores,
               count(*) filter (where contacto in ('produtor', 'familia')) atendidas,
               count(*) filter (where contacto in ('nao_atendeu', 'sem_rede')) sem_resposta,
               count(*) filter (where contacto = 'numero_errado') numero_errado,
               count(*) filter (where lista = 'limpeza' and respostas->>'limpou' = 'sim') limpos,
               count(*) filter (where lista = 'interesse' and respostas->>'quer' = 'sim') interessados,
               count(*) filter (where lista = 'interesse' and respostas->>'quer' = 'sim' and respostas->>'agua' in ('campo', 'perto', 'sim')) prioritarios
          from l group by dia, lista) d), '[]'::json),
    'registos', coalesce((select json_agg(json_build_object('feita_em', feita_em, 'lista', lista, 'alvo', alvo, 'nome', nome, 'comunidade', comunidade,
                                                            'contacto', contacto, 'respostas', respostas, 'proxima', proxima, 'candidato', candidato_criado,
                                                            'quem', (select nome from public.perfis where id = l.feito_por)) order by feita_em desc)
                            from (select * from l order by feita_em desc limit 2000) l), '[]'::json)) end
$function$;
revoke all on function public.painel_ligacoes(date, date) from public, anon;
grant execute on function public.painel_ligacoes(date, date) to authenticated;

-- mudas confirmadas (estado de hoje): área dos campos validados × plantas por hectare, contra a meta.
-- Área: a dos campos de 2027 do mesmo produtor carregados do NAVUNA; senão a medida na visita do técnico.
create or replace function public.painel_candidatos_mudas()
 returns json language sql stable security definer set search_path to ''
as $function$
  with cfg as (select coalesce((select (valor #>> '{}')::numeric from public.config where chave = 'candidatos_meta_mudas'), 150000) meta,
                      coalesce((select (valor #>> '{}')::numeric from public.config where chave = 'candidatos_plantas_ha'), 140) ha),
  v as (select c.id, c.comunidade, pr.nome quem,
               coalesce((select sum(coalesce(nullif(a.area_m2, 0), privado.area_poligono_m2(a.poligono))) from public.areas a
                          where a.campanha = 2027 and upper(a.pr) = upper(coalesce(c.navuna_ref, c.id))), nullif(r.area_m2, 0)) m2
          from public.candidatos c join privado.cand_estado() e on e.candidato_id = c.id
          join public.candidatos_registos r on r.id = e.registo left join public.perfis pr on pr.id = r.feito_por
         where c.activo and e.estado = 'validado')
  select case when privado.meu_papel() not in ('gestor', 'director', 'me', 'tecnico', 'supervisor', 'cliente') then null else json_build_object(
    'meta', (select meta from cfg), 'plantas_ha', (select ha from cfg),
    'validados', (select count(*) from v), 'com_area', (select count(*) from v where m2 > 0),
    'area_m2', (select coalesce(sum(m2), 0) from v),
    'mudas', (select round(coalesce(sum(m2), 0) / 10000 * (select ha from cfg)) from v),
    'por_comunidade', coalesce((select json_agg(z order by z.comunidade) from (
        select comunidade, count(*) validados, count(*) filter (where m2 > 0) com_area, coalesce(sum(m2), 0) area_m2,
               round(coalesce(sum(m2), 0) / 10000 * (select ha from cfg)) mudas from v group by comunidade) z), '[]'::json),
    'por_pessoa', coalesce((select json_agg(z order by z.mudas desc) from (
        select coalesce(quem, '—') nome, count(*) validados, count(*) filter (where m2 > 0) com_area, coalesce(sum(m2), 0) area_m2,
               round(coalesce(sum(m2), 0) / 10000 * (select ha from cfg)) mudas from v group by quem) z), '[]'::json)) end
$function$;
revoke all on function public.painel_candidatos_mudas() from public, anon;
grant execute on function public.painel_candidatos_mudas() to authenticated;

-- ============================================================================================
-- Campos medidos no NAVUNA contam como validados (Valdo, 07/12/2026: «O que os técnicos fazem, já é validação dos aspectos
-- agronómicos»; o «Pendente» do NAVUNA é a verificação de sobreposição feita pelo IT). Cada candidato com um campo de 2027
-- carregado do NAVUNA recebe um registo «navuna» (validado), em nome de quem mediu, com a data da medição. Não tem GPS nem
-- fotografias: não conta como visita (plano de melhoria, presença). O técnico continua a preencher a ficha na app (histórico).
-- Um registo do técnico mais recente (condicional, não validado) passa à frente.
alter table public.candidatos_registos drop constraint if exists candidatos_registos_tipo_check;
alter table public.candidatos_registos add constraint candidatos_registos_tipo_check check (tipo in ('tecnico', 'preliminar', 'navuna'));

-- perfil de quem mediu, pelo nome escrito na fonte («Nuro Culete» → «Nuro Antonio Culete»; «Gelson» → «Gelson Manuel …»)
create or replace function privado.perfil_por_nome(p_nome text)
 returns uuid language sql stable set search_path to ''
as $$
  select p.id from public.perfis p
   where trim(p_nome) <> ''
     and lower(split_part(p.nome, ' ', 1)) = lower(split_part(trim(p_nome), ' ', 1))
     and (strpos(trim(p_nome), ' ') = 0 or p.nome ilike '%' || regexp_replace(trim(p_nome), '^.* ', '') || '%')
   order by (p.papel in ('tecnico', 'supervisor', 'gestor')) desc, p.nome limit 1
$$;

create or replace function privado.cand_navuna_sync(p_cand text default null)
 returns int language plpgsql security definer set search_path to ''
as $$
declare n int;
begin
  insert into public.candidatos_registos (id, candidato_id, tipo, estado, area_m2, observacao, feito_por, papel, feito_em)
  select md5('navuna|' || x.cid)::uuid, x.cid, 'navuna', 'validado', x.m2,
         'Validado no NAVUNA: ' || x.campos || ' medido a ' || to_char(x.d, 'DD/MM/YYYY') || ' por ' || x.quem || '.',
         x.pf, coalesce((select papel from public.perfis where id = x.pf), 'tecnico'), (x.d + time '12:00') at time zone 'Africa/Maputo'
    from (
      select c.id cid, min(m.d) d, (array_agg(m.quem order by m.d))[1] quem, privado.perfil_por_nome((array_agg(m.quem order by m.d))[1]) pf,
             string_agg(a.id, ', ' order by a.id) campos, sum(coalesce(nullif(a.area_m2, 0), privado.area_poligono_m2(a.poligono))) m2
        from public.candidatos c
        join public.areas a on a.campanha = 2027 and upper(a.id) like upper(coalesce(c.navuna_ref, c.id)) || '-%' and a.fonte ilike 'NAVUNA%'
        cross join lateral (select to_date(substring(a.fonte from 'medida a ([0-9]{2}/[0-9]{2}/[0-9]{4})'), 'DD/MM/YYYY') d,
                                   trim(substring(a.fonte from 'medida a [0-9/]+ por ([^(;]+)')) quem) m
       where (p_cand is null or c.id = p_cand) and m.d is not null
       group by c.id) x
   where x.pf is not null
     and not exists (select 1 from public.candidatos_registos r where r.candidato_id = x.cid and r.tipo = 'navuna')
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function privado.cand_navuna_sync(text) from public, anon, authenticated;

create or replace function privado.cand_navuna_trg()
 returns trigger language plpgsql security definer set search_path to ''
as $$
declare c record;
begin
  if tg_table_name = 'candidatos' then perform privado.cand_navuna_sync(new.id);
  elsif new.campanha = 2027 then
    for c in select id from public.candidatos where upper(new.id) like upper(coalesce(navuna_ref, id)) || '-%' loop
      perform privado.cand_navuna_sync(c.id);
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists cand_navuna on public.candidatos;
create trigger cand_navuna after insert or update of navuna_ref on public.candidatos for each row execute function privado.cand_navuna_trg();
drop trigger if exists cand_navuna on public.areas;
create trigger cand_navuna after insert or update of campanha, fonte on public.areas for each row when (new.campanha = 2027) execute function privado.cand_navuna_trg();

-- o activista também vê no histórico o registo da medição no NAVUNA
do $do$
declare d text := pg_get_functiondef('public.candidato_registos(text)'::regprocedure);
begin
  if strpos(d, 'or r.tipo = ''tecnico'')') = 0 then raise exception 'candidato_registos: texto não encontrado'; end if;
  execute replace(d, 'or r.tipo = ''tecnico'')', 'or r.tipo in (''tecnico'', ''navuna''))');
end $do$;

select privado.cand_navuna_sync();
