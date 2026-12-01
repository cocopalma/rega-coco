-- v303 (01/12/2026, Valdo: «Enquanto não tiver API exportamos o Excel»): a chuva passa a vir do NAVUNA (módulo Pluviosidade › Exportar).
-- Cada leitura do Excel fica numa linha (id = ponto + data e hora da leitura; importar o mesmo ficheiro de novo não duplica).
-- O painel junta estas leituras às registadas na app (até 30/11/2026). Num dia com 2 ou mais leituras do mesmo ponto conta a maior.
-- Só acrescenta.

create table if not exists public.chuva_navuna (
  id text primary key,
  lida_em timestamptz not null, data date not null,
  ponto text not null, pluviometro_id text references public.pluviometros(id),
  comunidade text not null, zona text, mm numeric not null,
  tecnico text, lat double precision, lon double precision, foto_url text,
  ficheiro text, importado_em timestamptz not null default now());
create index if not exists chuva_navuna_data on public.chuva_navuna (data);
alter table public.chuva_navuna enable row level security;
revoke all on public.chuva_navuna from anon, authenticated;

create or replace function public.painel_chuva(p_de date default null, p_ate date default null) returns json
language plpgsql stable security definer set search_path to '' as $function$
begin
  if privado.meu_papel() is null or privado.meu_papel() not in ('tecnico','supervisor','gestor','director','me','cliente') then raise exception 'sem acesso'; end if;
  return (select coalesce(json_agg(x order by x.comunidade, x.zona nulls first, x.data), '[]') from (
    select q.data, q.comunidade, q.zona, round(avg(q.mm), 1) as mm, count(*) as registos, sum(q.navuna)::int as navuna,
           json_agg(q.foto) filter (where q.foto is not null) as fotos
    from (
      select c.data, c.comunidade, c.zona, c.mm, 0 as navuna,
             case when c.foto_path is not null then json_build_object('path', c.foto_path, 'mm', c.mm, 'lida_em', c.lida_em, 'activista', t.nome) end as foto
      from public.chuva c left join public.activistas t on t.id = c.activista_id
      where not c.teste and (p_de is null or c.data >= p_de) and (p_ate is null or c.data <= p_ate)
      union all
      -- v303: leituras do NAVUNA (a maior do dia em cada ponto)
      select n.data, n.comunidade, n.zona, max(n.mm), 1, null
      from public.chuva_navuna n
      where (p_de is null or n.data >= p_de) and (p_ate is null or n.data <= p_ate)
      group by n.data, n.comunidade, n.zona, n.ponto) q
    group by q.data, q.comunidade, q.zona) x);
end $function$;

-- última leitura de cada pluviómetro (mapa): actualizada depois de cada importação
create or replace function privado.chuva_navuna_ultima() returns void language sql security definer set search_path to '' as $$
  update public.pluviometros p set ultima_leitura_origem = u.d
  from (select n.pluviometro_id, max(n.data) d from public.chuva_navuna n where n.pluviometro_id is not null group by 1) u
  where u.pluviometro_id = p.id and (p.ultima_leitura_origem is null or p.ultima_leitura_origem < u.d)
$$;
revoke all on function privado.chuva_navuna_ultima() from public, anon, authenticated;
