-- v374 (11/12/2026, Valdo): «Todos os campos que há sobreposição com o campo do mesmo produtor ou com o campo de outro produtor,
-- deves marcar e enviar uma mensagem ao técnico a chamá-lo atenção, e produz uma lista também para sair nos reports.»
-- Campos activos com limite (sem os que não existem). Sobreposição = parte comum dos dois limites, estimada com uma grelha de
-- 12 × 12 pontos na caixa comum. Profundidade = parte comum ÷ lado do campo mais pequeno (raiz da área). Fica guardada com 10 m ou mais
-- para dentro do campo (Valdo, 11/12/2026: abaixo disso pode ser erro do GPS, ±3–5 m).
-- Recalcula-se com: set statement_timeout = '600s'; select privado.calc_sobreposicoes();

create table if not exists public.sobreposicoes (
  area_id text not null,
  outra_id text not null,
  m2 numeric not null,
  pct numeric not null,            -- % do campo area_id que fica dentro do outro
  pct_outra numeric not null,      -- % do outro campo que fica dentro de area_id
  mesmo_produtor boolean not null,
  prof_m numeric,                  -- profundidade estimada (m): parte comum ÷ lado do campo mais pequeno
  calculado_em timestamptz not null default now(),
  desde date not null default (now() at time zone 'Africa/Maputo')::date,   -- dia em que a sobreposição apareceu pela 1.ª vez
  primary key (area_id, outra_id)
);
alter table public.sobreposicoes enable row level security;
revoke all on public.sobreposicoes from anon, authenticated;

create or replace function privado.calc_sobreposicoes()
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare n int;
begin
  create temp table _sob on commit drop as
  with bb as (
    select a.id, a.poligono p, coalesce(nullif(a.area_m2, 0), privado.area_poligono_m2(a.poligono)) am2,
           (select min((v->>0)::float8) from jsonb_array_elements(a.poligono) v) x0, (select max((v->>0)::float8) from jsonb_array_elements(a.poligono) v) x1,
           (select min((v->>1)::float8) from jsonb_array_elements(a.poligono) v) y0, (select max((v->>1)::float8) from jsonb_array_elements(a.poligono) v) y1
      from public.areas a
     where a.activa and a.poligono is not null and jsonb_array_length(a.poligono) >= 3 and not coalesce(a.nao_existe, false)),
  pares as (
    select a.id ida, b.id idb, a.am2 aa, b.am2 ab, greatest(a.x0, b.x0) ix0, least(a.x1, b.x1) ix1, greatest(a.y0, b.y0) iy0, least(a.y1, b.y1) iy1, a.p pa, b.p pb
      from bb a join bb b on a.id < b.id and a.x0 < b.x1 and b.x0 < a.x1 and a.y0 < b.y1 and b.y0 < a.y1)
  select ida, idb, aa, ab,
         (select count(*) from generate_series(0, 11) i, generate_series(0, 11) j
           where privado.ponto_no_poligono_arr(ix0 + (ix1 - ix0) * (i + 0.5) / 12, iy0 + (iy1 - iy0) * (j + 0.5) / 12, pa)
             and privado.ponto_no_poligono_arr(ix0 + (ix1 - ix0) * (i + 0.5) / 12, iy0 + (iy1 - iy0) * (j + 0.5) / 12, pb)) / 144.0
         * (ix1 - ix0) * 111320 * cos(radians(iy0)) * (iy1 - iy0) * 110574 m2
    from pares;
  create temp table _ant on commit drop as select area_id, outra_id, desde from public.sobreposicoes;
  delete from public.sobreposicoes;
  insert into public.sobreposicoes (area_id, outra_id, m2, pct, pct_outra, mesmo_produtor, prof_m, desde)
  select x.a, x.b, round(s.m2::numeric), round(100 * s.m2::numeric / nullif(x.am, 0), 1), round(100 * s.m2::numeric / nullif(x.bm, 0), 1),
         upper(split_part(x.a, '-', 1)) = upper(split_part(x.b, '-', 1))
         or privado.nome_norm(pa.produtor) = privado.nome_norm(pb.produtor),
         round((s.m2 / sqrt(least(s.aa, s.ab)))::numeric, 1),
         coalesce((select o.desde from _ant o where o.area_id = x.a and o.outra_id = x.b), (now() at time zone 'Africa/Maputo')::date)
    from _sob s
    cross join lateral (values (s.ida, s.idb, s.aa, s.ab), (s.idb, s.ida, s.ab, s.aa)) x(a, b, am, bm)
    join public.areas pa on pa.id = x.a
    join public.areas pb on pb.id = x.b
   where s.m2 > 0 and least(s.aa, s.ab) > 0 and s.m2 / sqrt(least(s.aa, s.ab)) >= 10;
  get diagnostics n = row_count;
  return n / 2;
end $function$;

-- técnico responsável pelo campo: o do activista; campo sem activista: os técnicos das equipas da comunidade
create or replace function privado.sob_tecnico(p_area text)
 returns text
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select coalesce(
    (select t.tecnico from public.areas a join public.activistas t on t.id = a.activista_id where a.id = p_area and t.tecnico is not null),
    (select string_agg(distinct t.tecnico, ', ') from public.areas a join public.activistas t on t.activo and t.comunidade_principal = a.comunidade
      where a.id = p_area and t.tecnico is not null))
$function$;

create or replace function public.sobreposicoes_lista()
 returns json
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select coalesce(json_agg(json_build_object(
      'area_id', s.area_id, 'produtor', a.produtor, 'comunidade', a.comunidade, 'campanha', a.campanha,
      'activista', ta.nome, 'tecnico', privado.sob_tecnico(s.area_id),
      'outra_id', s.outra_id, 'outro_produtor', b.produtor, 'outra_comunidade', b.comunidade, 'outra_campanha', b.campanha,
      'outro_activista', tb.nome, 'mesmo_produtor', s.mesmo_produtor, 'm2', s.m2, 'pct', s.pct, 'pct_outra', s.pct_outra,
      'prof_m', s.prof_m, 'calculado_em', s.calculado_em, 'desde', s.desde)
      order by a.comunidade, s.area_id, s.pct desc), '[]'::json)
    from public.sobreposicoes s
    join public.areas a on a.id = s.area_id and a.activa
    join public.areas b on b.id = s.outra_id and b.activa
    left join public.activistas ta on ta.id = a.activista_id
    left join public.activistas tb on tb.id = b.activista_id
   where privado.meu_papel() not in ('oficial_me', 'ligacoes')
     and privado.le_area(a.activista_id, a.comunidade)
$function$;
revoke all on function public.sobreposicoes_lista() from public, anon;
grant execute on function public.sobreposicoes_lista() to authenticated;

-- conector só de leitura: tipo «sobreposicoes» em api_painel
do $m$
declare d text;
begin
  d := pg_get_functiondef('public.api_painel(uuid,text,date,date)'::regprocedure);
  if position('''sobreposicoes''' in d) = 0 then
    d := replace(d, $a$if p_tipo = 'cumprimento' then r := public.painel_cumprimento(p_de, p_ate);$a$,
                    $a$if p_tipo = 'sobreposicoes' then r := public.sobreposicoes_lista();
  elsif p_tipo = 'cumprimento' then r := public.painel_cumprimento(p_de, p_ate);$a$);
    if position('''sobreposicoes''' in d) = 0 then raise exception 'api_painel: texto não encontrado'; end if;
    execute d;
  end if;
end $m$;


-- já existia a tabela sem prof_m (1.ª aplicação): 
alter table public.sobreposicoes add column if not exists prof_m numeric;

-- 1.º cálculo
-- set statement_timeout = '600s'; select privado.calc_sobreposicoes();
