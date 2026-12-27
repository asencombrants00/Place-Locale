create or replace function pl_internal.approve_confirmed_member()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='UPDATE' and old.email_confirmed_at is not null and old.email is not distinct from new.email then
    return new;
  end if;
  update public.profiles set approval_status='approved',email_verified=true,updated_at=now()
    where id=new.id and approval_status='pending';
  return new;
end;
$$;
revoke all on function pl_internal.approve_confirmed_member() from public,anon,authenticated;
-- Runs after on_auth_user_created and on_auth_user_email_updated.
create trigger pl_approve_confirmed_member after insert or update of email_confirmed_at,email on auth.users
for each row when (new.email_confirmed_at is not null and new.email is not null and new.deleted_at is null and (new.banned_until is null or new.banned_until<=now()))
execute function pl_internal.approve_confirmed_member();

update public.profiles p set approval_status='approved',email_verified=true,updated_at=now()
from auth.users u where u.id=p.id and p.approval_status='pending' and u.email_confirmed_at is not null
and u.email is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now());

create function public.pl_delete_member(target uuid, expected_email text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare photos jsonb;
begin
  perform pl_internal.require_owner();
  perform 1 from auth.users u join public.profiles p on p.id=u.id
    where u.id=target and u.id<>auth.uid() and u.email=expected_email
    and lower(u.email)<>'placelocal@proton.me' and u.deleted_at is null and u.is_anonymous is not true
    for update of u,p;
  if not found or exists(select from public.admin_users a where a.user_id=target) then raise insufficient_privilege; end if;
  select coalesce(jsonb_agg(name),'[]'::jsonb) into photos from storage.objects
    where bucket_id='listing-photos' and owner_id=target::text and split_part(name,'/',1)=target::text;
  delete from auth.users where id=target;
  if not found then raise exception 'Compte introuvable'; end if;
  return photos;
end;
$$;
revoke all on function public.pl_delete_member(uuid,text) from public,anon;
grant execute on function public.pl_delete_member(uuid,text) to authenticated;