-- v373 (11/12/2026, Valdo): os activistas passam a validar no NAVUNA e os técnicos aprovam.
-- «Todas as validações dos activistas que venham do NAVUNA, considera-as pendentes até serem aprovadas pelos técnicos.»
-- O registo «Validado através do NAVUNA» de uma medição feita por um activista nasce com aprovacao = 'por_aprovar';
-- só conta como validado depois de o técnico, o supervisor ou o gestor aprovar (aprovar_candidato_registo, sem mudança).

create or replace function privado.cand_navuna_sync(p_cand text default null::text)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare n int;
begin
  insert into public.candidatos_registos (id, candidato_id, tipo, estado, area_m2, observacao, feito_por, papel, feito_em, aprovacao)
  select md5('navuna|' || x.cid)::uuid, x.cid, 'navuna', 'validado', x.m2,
         'Validado no NAVUNA: ' || x.campos || ' medido a ' || to_char(x.d, 'DD/MM/YYYY') || ' por ' || x.quem || '.',
         x.pf, x.papel, (x.d + time '12:00') at time zone 'Africa/Maputo',
         case when x.papel = 'activista' then 'por_aprovar' end          -- v373
    from (
      select y.*, coalesce((select papel from public.perfis where id = y.pf), 'tecnico') papel from (
      select c.id cid, min(m.d) d, (array_agg(m.quem order by m.d))[1] quem, privado.perfil_por_nome((array_agg(m.quem order by m.d))[1]) pf,
             string_agg(a.id, ', ' order by a.id) campos, sum(coalesce(nullif(a.area_m2, 0), privado.area_poligono_m2(a.poligono))) m2
        from public.candidatos c
        join public.areas a on a.campanha = 2027 and upper(a.id) like upper(coalesce(c.navuna_ref, c.id)) || '-%' and a.fonte ilike 'NAVUNA%'
        cross join lateral (select to_date(substring(a.fonte from 'medida a ([0-9]{2}/[0-9]{2}/[0-9]{4})'), 'DD/MM/YYYY') d,
                                   trim(substring(a.fonte from 'medida a [0-9/]+ por ([^(;]+)')) quem) m
       where (p_cand is null or c.id = p_cand) and m.d is not null
       group by c.id) y) x
   where x.pf is not null
  on conflict (id) do update set area_m2 = excluded.area_m2, observacao = excluded.observacao, feito_em = excluded.feito_em, feito_por = excluded.feito_por
    where public.candidatos_registos.tipo = 'navuna' and not public.candidatos_registos.removido
      and (public.candidatos_registos.area_m2, public.candidatos_registos.observacao) is distinct from (excluded.area_m2, excluded.observacao);   -- v356; a aprovação fica como estava
  get diagnostics n = row_count;
  return n;
end $function$;

create or replace function privado.cand_estado()
 returns table(candidato_id text, estado text, motivo text, registo uuid, feito_em timestamp with time zone, condicional_vencido boolean)
 language sql
 stable
 set search_path to ''
as $function$
  with u as (
    select distinct on (r.candidato_id) r.candidato_id, r.estado, r.motivo, r.id, r.feito_em
      from public.candidatos_registos r
     where not r.removido and (r.tipo = 'tecnico' or (r.tipo = 'navuna' and r.aprovacao is null) or r.aprovacao = 'aprovado')   -- v373
     order by r.candidato_id, coalesce(r.aprovado_em, r.feito_em) desc
  ), pz as (select coalesce((select valor #>> '{}' from public.config where chave = 'candidatos_prazo_condicional'), '2027-01-15')::date d)
  select u.candidato_id, u.estado, u.motivo, u.id, u.feito_em,
         u.estado = 'condicional' and (now() at time zone 'Africa/Maputo')::date > pz.d
    from u cross join pz
$function$;

-- candidatos_lista: o objecto «navuna» leva o id do registo, o papel de quem mediu e a aprovação
do $m$
declare d text;
begin
  d := pg_get_functiondef('public.candidatos_lista'::regproc);
  if position('''aprovacao'', r.aprovacao, ''papel''' in d) = 0 then
    d := replace(d, $a$(select json_build_object('por', r.feito_por, 'quem', pr.nome, 'em', r.feito_em)$a$,
                    $a$(select json_build_object('por', r.feito_por, 'quem', pr.nome, 'em', r.feito_em, 'id', r.id, 'aprovacao', r.aprovacao, 'papel', r.papel)$a$);
    if position('''aprovacao'', r.aprovacao, ''papel''' in d) = 0 then raise exception 'candidatos_lista: texto não encontrado'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.painel_candidatos'::regproc);
  if position('where not r.removido and r.tipo = ''preliminar'' and r.aprovacao in (''aprovado'', ''desaprovado'')' in d) > 0 then
    d := replace(d, $a$where not r.removido and r.tipo = 'preliminar' and r.aprovacao in ('aprovado', 'desaprovado')$a$,
                    $a$where not r.removido and r.aprovacao in ('aprovado', 'desaprovado')$a$);
    d := replace(d, $a$count(*) filter (where r.tipo = 'preliminar' and r.aprovacao = 'desaprovado') desaprovados,$a$,
                    $a$count(*) filter (where r.aprovacao = 'desaprovado') desaprovados,$a$);
    d := replace(d, $a$count(*) filter (where r.tipo = 'preliminar' and r.aprovacao in ('aprovado', 'desaprovado')) decididos$a$,
                    $a$count(*) filter (where r.aprovacao in ('aprovado', 'desaprovado')) decididos$a$);
    execute d;
  end if;
end $m$;

-- registos «navuna» já existentes de activistas (a 11/12 não há nenhum)
update public.candidatos_registos set aprovacao = 'por_aprovar'
 where tipo = 'navuna' and papel = 'activista' and aprovacao is null and not removido;
