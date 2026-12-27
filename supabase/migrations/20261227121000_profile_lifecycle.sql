begin;
set local lock_timeout='3s';
-- Runs after the existing signup and email sync triggers. Never trust user metadata.
create function pl_internal.sync_member_state() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.deleted_at is not null then
  if tg_op='UPDATE' and old.deleted_at is null then
   if exists(select from public.admin_users where user_id=new.id)
      or lower(old.email)='placelocal@proton.me' then raise insufficient_privilege; end if;
   update public.listings set status='removed',phone=null,hide_phone=true
     where seller_id=new.id and status<>'removed';
   update public.profiles set first_name=null,last_name=null,display_name='Compte supprimé',
     email=null,phone=null,phone_hidden=true,siret=null,city=null,postal_code=null,department=null,
     approval_status='rejected',email_verified=false,updated_at=now() where id=new.id;
   update pl_internal.member_options set handle=null,mail=false,agreed_at=null,onsite=false where member=new.id;
   update pl_internal.reminders set first_at=null,back_at=null where member=new.id;
   update pl_internal.saved_filters set enabled=false,mail_at=null where member=new.id;
   delete from pl_internal.push_devices where member=new.id;
   delete from pl_internal.shop where seller=new.id;
   delete from public.pl_photo_review where user_id=new.id;
   delete from public.pl_avatars where user_id=new.id;
  end if;
  return new;
 end if;
 if new.is_anonymous is true or nullif(new.email,'') is null or new.banned_until>now() then return new; end if;
 if tg_op='UPDATE' and old.email_confirmed_at is not distinct from new.email_confirmed_at
    and old.email is not distinct from new.email then return new; end if;
 update public.profiles set approval_status=case when new.email_confirmed_at is null then 'pending' else 'approved' end,
   updated_at=now()
 where id=new.id and approval_status=case when new.email_confirmed_at is null then 'approved' else 'pending' end
   and email_verified=(new.email_confirmed_at is not null) and email=new.email;
 return new;
end $$;
revoke all on function pl_internal.sync_member_state() from public,anon,authenticated;
create trigger zz_pl_member_state after insert or update of email,email_confirmed_at,deleted_at on auth.users
 for each row execute function pl_internal.sync_member_state();
update public.profiles p set approval_status=case when u.email_confirmed_at is null then 'pending' else 'approved' end,
 updated_at=now() from auth.users u
 where p.id=u.id and u.deleted_at is null and u.is_anonymous is not true and nullif(u.email,'') is not null
 and p.email=u.email and p.email_verified=(u.email_confirmed_at is not null)
 and (u.banned_until is null or u.banned_until<=now())
 and not exists(select from public.admin_users a where a.user_id=p.id)
 and p.approval_status=case when u.email_confirmed_at is null then 'approved' else 'pending' end;
commit;
