-- v315 (02/12/2026, Valdo: «Para a linha A, concordo»): «O meu dia» mostra, por equipa, a última vez que o telefone do activista
-- falou com o servidor e quantos registos tem por enviar, para o técnico e o supervisor não escreverem um motivo quando o trabalho
-- ainda está no telefone (caso do Imo a 01/12: cava-roda registada às 14:55 que só chegou às 16:34). Só leitura.
create or replace function public.telefones_equipas()
returns table(activista_id uuid, versao text, por_enviar int, recusados int, ultima_sync timestamptz, actualizado_em timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.activista_id, t.versao, coalesce(t.por_enviar, 0), coalesce(t.recusados, 0), t.ultima_sync, t.actualizado_em
  from public.telefones_estado t
  join public.perfis p on p.id = auth.uid()
  where t.activista_id is not null
    and p.papel in ('tecnico', 'supervisor', 'gestor')
    and (p.papel = 'gestor' or t.activista_id = any (privado.ids_visiveis()));
$$;
revoke all on function public.telefones_equipas() from public, anon;
grant execute on function public.telefones_equipas() to authenticated;
