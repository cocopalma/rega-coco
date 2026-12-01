-- v310 (01/12/2026, Valdo: «coloca um botao para eu retirar as areas de expansao que eu quiser retirar»)
-- Só o gestor principal retira e repõe; a área não se apaga (fica com quem, quando e porquê) e pode voltar.
alter table public.areas_expansao
  add column if not exists removida boolean not null default false,
  add column if not exists removida_em timestamptz,
  add column if not exists removida_por uuid,
  add column if not exists removida_motivo text;

create or replace function public.areas_expansao_lista()
 returns json language plpgsql stable security definer set search_path to ''
as $function$
declare v_papel text := privado.meu_papel();
begin
  if v_papel is null or v_papel = 'activista' then return '[]'::json; end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', e.id, 'nome', e.nome, 'ano', e.ano, 'comunidade', e.comunidade, 'area_m2', e.area_m2, 'nota', e.nota, 'poligono', e.poligono,
      'campos', coalesce((
        select json_agg(json_build_object('id', a.id, 'pr', a.pr, 'area_n', a.area_n, 'produtor', a.produtor, 'comunidade', a.comunidade,
                 'activa', a.activa, 'na_rega', coalesce(a.na_rega, false), 'nao_existe', coalesce(a.nao_existe, false), 'vivas', a.vivas, 'instaladas', a.instaladas,
                 'activista', ac.nome, 'lat', a.latitude, 'lon', a.longitude,
                 'area_m2', round(coalesce(a.area_m2, case when jsonb_typeof(a.poligono) = 'array' and jsonb_array_length(a.poligono) >= 3 then privado.area_poligono_m2(a.poligono) end))) order by coalesce(a.na_rega, false) desc, a.activa desc, a.produtor)
        from public.areas a left join public.activistas ac on ac.id = a.activista_id
        where a.latitude is not null and a.longitude is not null
          and a.latitude between bb.y0 and bb.y1 and a.longitude between bb.x0 and bb.x1
          and privado.ponto_no_poligono_arr(a.longitude, a.latitude, e.poligono)), '[]'::json)) order by e.ano nulls last, e.nome)
    from public.areas_expansao e
    cross join lateral (select min((q->>0)::float8) x0, max((q->>0)::float8) x1, min((q->>1)::float8) y0, max((q->>1)::float8) y1 from jsonb_array_elements(e.poligono) q) bb
    where not e.removida), '[]'::json);
end $function$;

create or replace function public.retirar_areas_expansao(p_ids text[], p_motivo text)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare n int;
begin
  if not privado.gestor_principal() then raise exception 'Só o gestor principal pode retirar áreas de expansão'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva o motivo'; end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then raise exception 'Escolha pelo menos uma área'; end if;
  update public.areas_expansao set removida = true, removida_em = now(), removida_por = auth.uid(), removida_motivo = trim(p_motivo)
   where id = any (p_ids) and not removida;
  get diagnostics n = row_count;
  return json_build_object('retiradas', n);
end $function$;

create or replace function public.repor_area_expansao(p_id text)
 returns json language plpgsql security definer set search_path to ''
as $function$
declare n int;
begin
  if not privado.gestor_principal() then raise exception 'Só o gestor principal pode repor áreas de expansão'; end if;
  update public.areas_expansao set removida = false, removida_em = null, removida_por = null, removida_motivo = null
   where id = p_id and removida;
  get diagnostics n = row_count;
  return json_build_object('repostas', n);
end $function$;

create or replace function public.areas_expansao_retiradas()
 returns json language plpgsql stable security definer set search_path to ''
as $function$
begin
  if not privado.gestor_principal() then return null; end if;
  return coalesce((select json_agg(json_build_object('id', e.id, 'nome', e.nome, 'ano', e.ano, 'comunidade', e.comunidade, 'area_m2', e.area_m2,
            'removida_em', e.removida_em, 'por', p.nome, 'motivo', e.removida_motivo) order by e.removida_em desc)
    from public.areas_expansao e left join public.perfis p on p.id = e.removida_por where e.removida), '[]'::json);
end $function$;

revoke all on function public.retirar_areas_expansao(text[], text), public.repor_area_expansao(text), public.areas_expansao_retiradas() from public, anon;
grant execute on function public.retirar_areas_expansao(text[], text), public.repor_area_expansao(text), public.areas_expansao_retiradas() to authenticated;
