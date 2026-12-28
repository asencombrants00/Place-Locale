-- Les accès membres exigent une adresse confirmée par le service d'authentification.
create or replace function public.pl_active() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=auth.uid() and u.deleted_at is null
   and u.email is not null and u.email_confirmed_at is not null
   and (u.banned_until is null or u.banned_until<=now()))
$$;

-- Sans argument, décompter tous les dossiers traités, même hors période affichée.
-- Lors de la validation, ignorer toute ligne rouverte ou reclassée entre-temps.
create function public.pl_admin_clear_reviewed(p_before timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare affected bigint;
begin
 perform pl_internal.require_owner();
 if p_before is null then
   return (select jsonb_build_object('total',count(*),'cutoff',statement_timestamp())
           from pl_internal.issue_totals where reviewed_at is not null);
 end if;
 if p_before>statement_timestamp() then raise exception 'Date invalide'; end if;
 delete from pl_internal.issue_totals where reviewed_at is not null and reviewed_at<=p_before;
 get diagnostics affected=row_count;
 return jsonb_build_object('removed',affected);
end $$;
revoke all on function public.pl_admin_clear_reviewed(timestamptz) from public,anon;
grant execute on function public.pl_admin_clear_reviewed(timestamptz) to authenticated;
