-- Réservé à la fonction Edge login-by-handle. Aucun accès depuis le navigateur.
create function public.pl_auth_by_handle(p_handle text)
returns text
language sql stable security definer
set search_path = ''
as $$
  select case when count(*) = 1 then min(u.email::text) end
  from pl_internal.member_options m
  join auth.users u on u.id = m.member
  where lower(trim(m.handle)) = lower(trim(p_handle))
    and u.deleted_at is null
    and auth.role() = 'service_role'
$$;

revoke all on function public.pl_auth_by_handle(text) from public, anon, authenticated;
grant execute on function public.pl_auth_by_handle(text) to service_role;
