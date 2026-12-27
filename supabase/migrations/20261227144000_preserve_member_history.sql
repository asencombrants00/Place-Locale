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
 return new;
end $$;
revoke all on function pl_internal.sync_member_state() from public,anon,authenticated;
create trigger zz_pl_member_state after update of deleted_at on auth.users
 for each row when (old.deleted_at is null and new.deleted_at is not null)
 execute function pl_internal.sync_member_state();
-- Keep the existing confirmation trigger. Correct only the inverse mismatch.
update public.profiles p set approval_status='pending',updated_at=now() from auth.users u
 where p.id=u.id and u.deleted_at is null and u.is_anonymous is not true and nullif(u.email,'') is not null
 and p.email=u.email and p.email_verified=false and u.email_confirmed_at is null
 and (u.banned_until is null or u.banned_until<=now()) and p.approval_status='approved'
 and p.account_type='particulier' and not exists(select from public.admin_users a where a.user_id=p.id);
revoke all on function public.pl_delete_member(uuid,text) from public,anon,authenticated,service_role;
create function public.pl_member_removal_files(target uuid, expected_email text)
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
  return photos;
end;
$$;
revoke all on function public.pl_member_removal_files(uuid,text) from public,anon;
grant execute on function public.pl_member_removal_files(uuid,text) to authenticated;
commit;
