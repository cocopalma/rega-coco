-- v350 (07/12/2026, Valdo): ligações aos produtores (call center, Janisse Passar).
-- Lista A (limpeza): campos candidatos 2027 com validação condicional ou com «só o ponto»; o produtor diz se já limpou (prazo 15/01).
--   Quando diz que já limpou, aparece ao técnico/supervisor no «O meu dia» para confirmar no terreno e validar (visita normal).
-- Lista B (interesse): produtores de 2025/2026 com boa sobrevivência (lista do M&E de 25/11: ≥ 85 % e depois 75–85 %).
--   Quando confirma o interesse, entra na lista dos campos candidatos 2027 (prioritário: activistas, técnicos e supervisores validam).
-- Os telefones dos produtores (lista B) carregam-se à parte, directamente no servidor (nunca no repositório).

alter table public.perfis drop constraint perfis_papel_check;
alter table public.perfis add constraint perfis_papel_check check (papel = any (array['activista','tecnico','supervisor','gestor','cliente','director','me','oficial_me','chefe_manutencao','ligacoes']));
alter table public.pessoas_acesso drop constraint pessoas_acesso_papel_check;
alter table public.pessoas_acesso add constraint pessoas_acesso_papel_check check (papel = any (array['tecnico','supervisor','director','me','cliente','oficial_me','chefe_manutencao','ligacoes']));
insert into public.pessoas_acesso (nome, papel) select 'Janisse Passar', 'ligacoes'
 where not exists (select 1 from public.pessoas_acesso where nome = 'Janisse Passar');

alter table public.candidatos add column if not exists origem text;          -- 'ligacao' = interesse confirmado por ligação
alter table public.candidatos add column if not exists ligacao_id uuid;

create table if not exists public.ligacoes_sobrevivencia (
  id text primary key,                 -- PR em maiúsculas
  pr text not null, nome text not null, comunidade text not null,
  taxa numeric, taxa_2025 numeric, taxa_2026 numeric, vivas integer, campos_por_contar integer,
  fase smallint not null, telefone text, fonte text, ordem integer, activo boolean not null default true,
  importado_em timestamptz not null default now());
alter table public.ligacoes_sobrevivencia enable row level security;
drop trigger if exists guarda_so_teste on public.ligacoes_sobrevivencia;
create trigger guarda_so_teste before insert or update or delete on public.ligacoes_sobrevivencia for each row execute function privado.guarda_so_teste();

create table if not exists public.ligacoes (
  id uuid primary key,
  lista text not null check (lista in ('limpeza', 'interesse')),
  alvo text not null,                  -- limpeza: candidatos.id · interesse: ligacoes_sobrevivencia.id
  feita_em timestamptz not null,
  contacto text not null check (contacto in ('produtor', 'familia', 'numero_errado', 'nao_atendeu', 'sem_rede')),
  respostas jsonb not null default '{}'::jsonb,
  proxima date,
  observacao text,
  feito_por uuid not null, papel text, recebido_em timestamptz not null default now(),
  candidato_criado text,
  removida boolean not null default false, removida_por uuid, removida_em timestamptz);
create index if not exists ligacoes_alvo on public.ligacoes (lista, alvo);
alter table public.ligacoes enable row level security;
drop trigger if exists guarda_so_teste on public.ligacoes;
create trigger guarda_so_teste before insert or update or delete on public.ligacoes for each row execute function privado.guarda_so_teste();

-- Campos da lista A: condicional (ainda dentro do prazo) ou última validação com «só o ponto» que não ficou validada.
create or replace function privado.lig_lista_a()
 returns table(candidato_id text, estado text, motivo text, condicao text, so_ponto boolean, visita_em timestamptz, visita_por text, telefone text)
 language sql stable set search_path to ''
as $function$
  select c.id, e.estado, r.motivo, r.condicao, coalesce(r.so_ponto, false), r.feito_em, pr.nome,
         coalesce(r.telefone_produtor,
                  (select r2.telefone_produtor from public.candidatos_registos r2 where r2.candidato_id = c.id and not r2.removido and r2.telefone_produtor is not null order by r2.feito_em desc limit 1),
                  (select pc.telefone from public.produtores_contacto pc where pc.pr = upper(coalesce(c.navuna_ref, c.id))))
    from public.candidatos c
    join privado.cand_estado() e on e.candidato_id = c.id
    join public.candidatos_registos r on r.id = e.registo
    left join public.perfis pr on pr.id = r.feito_por
   where c.activo and (e.estado = 'condicional' or (coalesce(r.so_ponto, false) and e.estado <> 'validado'))
$function$;

create or replace function privado.lig_ve() returns boolean language sql stable set search_path to ''
as $$ select coalesce(privado.meu_papel() in ('ligacoes', 'gestor', 'director', 'me'), false) $$;
create or replace function privado.lig_ve_tel() returns boolean language sql stable set search_path to ''
as $$ select coalesce(privado.meu_papel() in ('ligacoes', 'gestor', 'me'), false) $$;

-- Lista de ligações: {hoje, limpeza: [...], interesse: [...]}. Telefones só à Janisse, ao gestor e ao M&E.
create or replace function public.ligacoes_lista()
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_tel boolean := privado.lig_ve_tel(); v_hoje date := (now() at time zone 'Africa/Maputo')::date;
begin
  if not privado.lig_ve() then return null; end if;
  return json_build_object('hoje', v_hoje,
   'limpeza', coalesce((select json_agg(x order by x.ordem_por, x.comunidade, x.nome) from (
      select a.candidato_id alvo, c.nome, c.comunidade, a.estado, a.motivo, a.condicao, a.so_ponto, a.visita_em, a.visita_por,
             case when v_tel then a.telefone end telefone, a.telefone is not null tem_telefone,
             s.n, s.atendidas, s.ultima, s.proxima,
             case when s.n = 0 or s.proxima <= v_hoje then 0 else 1 end ordem_por
        from privado.lig_lista_a() a join public.candidatos c on c.id = a.candidato_id
        cross join lateral (
          select count(*) n, count(*) filter (where l.contacto in ('produtor', 'familia')) atendidas,
                 (select json_build_object('id', u.id, 'feita_em', u.feita_em, 'contacto', u.contacto, 'respostas', u.respostas, 'quem', pu.nome)
                    from public.ligacoes u left join public.perfis pu on pu.id = u.feito_por
                   where u.lista = 'limpeza' and u.alvo = a.candidato_id and not u.removida order by u.feita_em desc limit 1) ultima,
                 (select u.proxima from public.ligacoes u where u.lista = 'limpeza' and u.alvo = a.candidato_id and not u.removida order by u.feita_em desc limit 1) proxima
            from public.ligacoes l where l.lista = 'limpeza' and l.alvo = a.candidato_id and not l.removida) s) x), '[]'::json),
   'interesse', coalesce((select json_agg(x order by x.ordem_por, x.ordem) from (
      select o.id alvo, o.pr, o.nome, o.comunidade, o.taxa, o.taxa_2025, o.taxa_2026, o.vivas, o.campos_por_contar, o.fase, o.ordem,
             case when v_tel then o.telefone end telefone, o.telefone is not null tem_telefone,
             s.n, s.atendidas, s.ultima, s.proxima, s.candidato,
             case when s.n = 0 or s.proxima <= v_hoje then 0 else 1 end ordem_por
        from public.ligacoes_sobrevivencia o
        cross join lateral (
          select count(*) n, count(*) filter (where l.contacto in ('produtor', 'familia')) atendidas,
                 (select json_build_object('id', u.id, 'feita_em', u.feita_em, 'contacto', u.contacto, 'respostas', u.respostas, 'quem', pu.nome)
                    from public.ligacoes u left join public.perfis pu on pu.id = u.feito_por
                   where u.lista = 'interesse' and u.alvo = o.id and not u.removida order by u.feita_em desc limit 1) ultima,
                 (select u.proxima from public.ligacoes u where u.lista = 'interesse' and u.alvo = o.id and not u.removida order by u.feita_em desc limit 1) proxima,
                 (select max(u.candidato_criado) from public.ligacoes u where u.lista = 'interesse' and u.alvo = o.id and not u.removida) candidato
            from public.ligacoes l where l.lista = 'interesse' and l.alvo = o.id and not l.removida) s
       where o.activo) x), '[]'::json));
end $function$;
revoke all on function public.ligacoes_lista() from public, anon;
grant execute on function public.ligacoes_lista() to authenticated;

-- Grava uma ligação (feita no telefone, pode chegar mais tarde). Repetir o mesmo id não duplica.
create or replace function public.gravar_ligacao(p jsonb)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel(); v_id uuid; v_lista text := p->>'lista'; v_alvo text := p->>'alvo';
        v_cont text := p->>'contacto'; v_r jsonb := coalesce(p->'respostas', '{}'::jsonb); v_em timestamptz;
        v_hoje date := (now() at time zone 'Africa/Maputo')::date; v_prox date; v_cand text; o record; v_quem text; v_ok boolean;
        v_atendeu boolean;
begin
  if v_papel is null or v_papel not in ('ligacoes', 'gestor') or privado.so_teste() then raise exception 'Só quem faz as ligações regista ligações'; end if;
  begin v_id := (p->>'id')::uuid; exception when others then raise exception 'Identificador inválido'; end;
  if exists (select 1 from public.ligacoes where id = v_id) then
    return json_build_object('ja', true, 'id', v_id, 'candidato', (select candidato_criado from public.ligacoes where id = v_id));
  end if;
  if v_lista not in ('limpeza', 'interesse') then raise exception 'Lista inválida'; end if;
  if v_cont is null or v_cont not in ('produtor', 'familia', 'numero_errado', 'nao_atendeu', 'sem_rede') then raise exception 'Escolha quem atendeu'; end if;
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
        if coalesce(v_r->>'agua', '') not in ('sim', 'nao', 'nao_sabe') then raise exception 'Responda se há água perto'; end if;
      end if;
    end if;
  end if;
  -- próxima ligação: a que a Janisse escolheu; senão não atendeu/sem rede → próximo dia de trabalho;
  -- limpeza a meio → o dia em que diz que acaba; «vai pensar» → o dia combinado.
  begin v_prox := nullif(p->>'proxima', '')::date; exception when others then v_prox := null; end;
  if v_prox is null then
    if v_cont in ('nao_atendeu', 'sem_rede') then v_prox := privado.dia_verif(v_hoje);
    elsif v_lista = 'limpeza' and v_r->>'limpou' in ('parte', 'nao') then begin v_prox := nullif(v_r->>'ate', '')::date; exception when others then v_prox := null; end;
    elsif v_lista = 'interesse' and v_r->>'quer' = 'pensar' then begin v_prox := nullif(v_r->>'voltar', '')::date; exception when others then v_prox := null; end;
    end if;
  end if;
  if v_prox is not null and v_prox < v_hoje then v_prox := v_hoje; end if;
  -- interesse confirmado → entra na lista dos campos candidatos 2027
  if v_lista = 'interesse' and v_atendeu and v_r->>'quer' = 'sim' then
    select id into v_cand from public.candidatos where upper(id) = upper(o.pr) or upper(coalesce(navuna_ref, '')) = upper(o.pr) order by activo desc limit 1;
    select nome into v_quem from public.perfis where id = auth.uid();
    if v_cand is null then
      v_cand := o.pr;
      insert into public.candidatos (id, nome, comunidade, data_registo, prioritario, fonte, activo, origem, ligacao_id)
      values (v_cand, o.nome, o.comunidade, null, true,   -- data_registo vazia: não é um registo novo no NAVUNA
              'Agrotecnia: interesse confirmado por ligação (' || coalesce(v_quem, '?') || ', ' || to_char(v_hoje, 'DD/MM/YYYY') || '); sobrevivência '
                || coalesce(round(o.taxa * 100)::text || ' %', '?') || ' (lista do M&E, fase ' || o.fase || ')',
              true, 'ligacao', v_id);
    else
      update public.candidatos set activo = true, prioritario = true, origem = coalesce(origem, 'ligacao'), ligacao_id = coalesce(ligacao_id, v_id) where id = v_cand;
    end if;
  end if;
  insert into public.ligacoes (id, lista, alvo, feita_em, contacto, respostas, proxima, observacao, feito_por, papel, candidato_criado)
  values (v_id, v_lista, v_alvo, v_em, v_cont, case when v_atendeu then v_r else '{}'::jsonb end, v_prox,
          nullif(trim(coalesce(p->>'observacao', '')), ''), auth.uid(), v_papel, v_cand);
  return json_build_object('ok', true, 'id', v_id, 'proxima', v_prox, 'candidato', v_cand);
end $function$;
revoke all on function public.gravar_ligacao(jsonb) from public, anon;
grant execute on function public.gravar_ligacao(jsonb) to authenticated;

-- Engano: quem registou (até 7 dias) ou o gestor. Não desfaz o candidato criado.
create or replace function public.remover_ligacao(p_id uuid)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare l record;
begin
  select * into l from public.ligacoes where id = p_id and not removida;
  if not found then return json_build_object('ja', true); end if;
  if not (privado.meu_papel() = 'gestor' or (l.feito_por = auth.uid() and l.recebido_em > now() - interval '7 days')) then raise exception 'Só quem registou (até 7 dias) ou o gestor'; end if;
  update public.ligacoes set removida = true, removida_por = auth.uid(), removida_em = now() where id = p_id;
  return json_build_object('ok', true);
end $function$;
revoke all on function public.remover_ligacao(uuid) from public, anon;
grant execute on function public.remover_ligacao(uuid) to authenticated;

-- Para o técnico/supervisor: produtores da lista A que dizem que já limparam e ainda não têm visita do técnico depois da ligação.
create or replace function public.ligacoes_limpos()
 returns json language sql stable security definer set search_path to ''
as $function$
  select coalesce(json_agg(x order by x.feita_em), '[]'::json) from (
    select distinct on (l.alvo) l.alvo candidato_id, c.nome, c.comunidade, l.feita_em, l.respostas->>'limpou' limpou,
           l.respostas->>'dia_tecnico' dia_tecnico, pu.nome quem
      from public.ligacoes l join public.candidatos c on c.id = l.alvo and c.activo
      left join public.perfis pu on pu.id = l.feito_por
     where l.lista = 'limpeza' and not l.removida and l.contacto in ('produtor', 'familia')
       and privado.meu_papel() in ('tecnico', 'supervisor', 'gestor', 'director', 'me')
     order by l.alvo, l.feita_em desc) x
   where x.limpou = 'sim'
     and not exists (select 1 from public.candidatos_registos r where r.candidato_id = x.candidato_id and not r.removido and r.tipo = 'tecnico' and r.feito_em > x.feita_em)
$function$;
revoke all on function public.ligacoes_limpos() from public, anon;
grant execute on function public.ligacoes_limpos() to authenticated;

-- Ligações de um campo candidato (ficha). Sem telefones.
create or replace function public.ligacoes_candidato(p_cand text)
 returns json language sql stable security definer set search_path to ''
as $function$
  select coalesce(json_agg(json_build_object('id', l.id, 'lista', l.lista, 'feita_em', l.feita_em, 'contacto', l.contacto, 'respostas', l.respostas,
                                             'proxima', l.proxima, 'observacao', l.observacao, 'quem', pu.nome) order by l.feita_em desc), '[]'::json)
    from public.ligacoes l left join public.perfis pu on pu.id = l.feito_por
   where not l.removida and privado.meu_papel() not in ('cliente', 'oficial_me')
     and ((l.lista = 'limpeza' and l.alvo = p_cand) or (l.lista = 'interesse' and (l.candidato_criado = p_cand or l.alvo = upper(p_cand))))
$function$;
revoke all on function public.ligacoes_candidato(text) from public, anon;
grant execute on function public.ligacoes_candidato(text) to authenticated;

-- Painel: ligações por dia e por lista no período, e quantos responderam (sem telefones).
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
       and (p_ate is null or (l.feita_em at time zone 'Africa/Maputo')::date <= p_ate))
  select case when privado.meu_papel() not in ('gestor', 'director', 'me', 'ligacoes', 'tecnico', 'supervisor', 'cliente') then null else json_build_object(
    'total_a', (select count(*) from privado.lig_lista_a()),
    'total_b', (select count(*) from public.ligacoes_sobrevivencia where activo),
    'por_dia', coalesce((select json_agg(d order by d.dia, d.lista) from (
        select dia, lista, count(*) ligacoes, count(distinct alvo) produtores,
               count(*) filter (where contacto in ('produtor', 'familia')) atendidas,
               count(*) filter (where contacto in ('nao_atendeu', 'sem_rede')) sem_resposta,
               count(*) filter (where contacto = 'numero_errado') numero_errado,
               count(*) filter (where lista = 'limpeza' and respostas->>'limpou' = 'sim') limpos,
               count(*) filter (where lista = 'interesse' and respostas->>'quer' = 'sim') interessados
          from l group by dia, lista) d), '[]'::json),
    'registos', coalesce((select json_agg(json_build_object('feita_em', feita_em, 'lista', lista, 'alvo', alvo, 'nome', nome, 'comunidade', comunidade,
                                                            'contacto', contacto, 'respostas', respostas, 'proxima', proxima, 'candidato', candidato_criado,
                                                            'quem', (select nome from public.perfis where id = l.feito_por)) order by feita_em desc)
                            from (select * from l order by feita_em desc limit 2000) l), '[]'::json)) end
$function$;
revoke all on function public.painel_ligacoes(date, date) from public, anon;
grant execute on function public.painel_ligacoes(date, date) to authenticated;

-- candidatos_lista: como na v349, com a origem ('ligacao' = interesse confirmado por ligação).
CREATE OR REPLACE FUNCTION public.candidatos_lista()
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_papel text := privado.meu_papel(); v_com text;
begin
  if v_papel is null or v_papel in ('cliente', 'oficial_me') then return '[]'::json; end if;
  if v_papel = 'activista' then v_com := privado.cand_com_activista(); if v_com is null then return '[]'::json; end if; end if;
  return coalesce((select json_agg(x order by x.prioritario desc, x.comunidade, x.nome) from (
    select c.id, c.nome, c.comunidade, c.data_registo, c.data_lista, c.prioritario,
           coalesce(c.data_engajamento, cc.data_engajamento) data_engajamento, c.data_engajamento is null and cc.data_engajamento is not null engajamento_com,
           privado.cand_fase1(c.comunidade, c.prioritario) fase1,
           cc.prioritaria com_prioritaria, cc.tecnico, cc.supervisor,
           e.estado, e.motivo, e.feito_em estado_em, e.condicional_vencido,
           (select a.id from public.areas a where a.campanha = 2027 and upper(a.id) like upper(coalesce(c.navuna_ref, c.id)) || '-%' order by a.id limit 1) area_id,
           (select count(*) from public.candidatos_registos r where r.candidato_id = c.id and not r.removido and r.aprovacao = 'por_aprovar') por_aprovar,
           (select json_build_object('id', r.id, 'tipo', r.tipo, 'estado', r.estado, 'feito_em', r.feito_em, 'quem', pr.nome, 'aprovacao', r.aprovacao, 'dist_m', r.dist_m, 'meu', r.feito_por = auth.uid())
              from public.candidatos_registos r left join public.perfis pr on pr.id = r.feito_por
             where r.candidato_id = c.id and not r.removido order by r.feito_em desc limit 1) ultimo,
           c.criado_por is not null na_app, pc.nome criado_por_nome, c.criado_em, c.navuna_ref, c.parecidos, c.origem,
           case when v_papel in ('tecnico', 'supervisor', 'gestor') then c.foto_bi end foto_bi
      from public.candidatos c
      left join public.candidatos_comunidades cc on cc.comunidade = c.comunidade
      left join privado.cand_estado() e on e.candidato_id = c.id
      left join public.perfis pc on pc.id = c.criado_por
     where c.activo
       and (v_papel <> 'activista' or (coalesce(cc.com_activistas, c.comunidade) = v_com and privado.cand_fase1(c.comunidade, c.prioritario)))) x), '[]'::json);
end $function$;
