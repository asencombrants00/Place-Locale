alter table pl_internal.reminders add column first_at timestamptz, add column back_at timestamptz, add column first_done boolean not null default false, add column last_key uuid;
alter table pl_internal.reminders enable row level security;
revoke all on pl_internal.reminders from public,anon,authenticated;
-- Les anciennes pages peuvent signaler une visite mais ne peuvent pas inscrire au nouveau délai.
create or replace function public.pl_reminder(p_enabled boolean default null) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.pl_active() then raise insufficient_privilege;end if;
 if p_enabled=false then update pl_internal.reminders set back_at=null where member=auth.uid();end if;
 update pl_internal.reminders set seen=now() where member=auth.uid() and back_at is not null;
 return found;
end $$;
create function public.pl_mail_choices(p_first boolean default null,p_back boolean default null,p_signup uuid default null)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare m uuid:=auth.uid(); r pl_internal.reminders;
begin
 if p_signup is not null then
  if auth.role() is distinct from 'service_role' or not exists(select from auth.users where id=p_signup and created_at>now()-interval '5 minutes') then raise insufficient_privilege;end if;
  m:=p_signup;
 elsif not public.pl_active() then raise insufficient_privilege;end if;
 if p_first or p_back then
  insert into pl_internal.reminders(member) values(m) on conflict do nothing;
 end if;
 update pl_internal.reminders set
 first_at=case when p_first is false then null when p_first and not first_done then coalesce(first_at,now()) else first_at end,
 back_at=case when p_back is false then null when p_back then coalesce(back_at,now()) else back_at end,
 seen=case when coalesce(p_back,back_at is not null) then now() else seen end
 where member=m returning * into r;
 return jsonb_build_object('first',r.first_at is not null,'back',r.back_at is not null,'done',coalesce(r.first_done,false) or exists(select from public.listings where seller_id=m) or exists(select from auth.users where id=m and email_confirmed_at<=now()-interval '7 days'));
end $$;
revoke all on function public.pl_mail_choices(boolean,boolean,uuid) from public,anon;
grant execute on function public.pl_mail_choices(boolean,boolean,uuid) to authenticated,service_role;
create function pl_internal.stop_first_mail() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update pl_internal.reminders set first_done=true,first_at=null where member=new.seller_id and not first_done;
 return new;
end $$;
create trigger pl_stop_first after insert on public.listings for each row execute function pl_internal.stop_first_mail();
create function pl_internal.clear_mail() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update pl_internal.reminders set first_at=null,back_at=null where member=new.id;
 return new;
end $$;
create trigger pl_email_changed after update of email on auth.users for each row when(old.email is distinct from new.email) execute function pl_internal.clear_mail();
revoke all on function pl_internal.clear_mail(),pl_internal.stop_first_mail() from public,anon,authenticated;
create view pl_internal.mail_due as
select r.member,u.email,
 case when r.first_at is not null and not r.first_done and u.email_confirmed_at<=now()-interval '72 hours'
 and u.email_confirmed_at>now()-interval '7 days' and not exists(select from public.listings where seller_id=r.member)
 then 'placelocal.first_listing_reminder_due'
 when r.back_at is not null and r.seen<=now()-interval '720 hours' and r.seen>coalesce(r.last_sent,'-infinity') and u.email_confirmed_at<=now()-interval '720 hours'
 then 'placelocal.return_reminder_due' end as event,
 case when p.first_name ~ '^[[:alpha:]À-ÿ-]{2,24}$' then 'Bonjour '||p.first_name||',' else 'Bonjour,' end as salutation
 from pl_internal.reminders r join auth.users u on u.id=r.member join public.profiles p on p.id=u.id
 where u.email_confirmed_at is not null and u.deleted_at is null and u.email is not null and (u.banned_until is null or u.banned_until<=now())
 and p.approval_status='approved' and not exists(select from public.admin_users a where a.user_id=u.id)
 and (p.account_type='particulier' or p.professional_paid_at is not null or p.is_ambassador)
 and (r.last_sent is null or r.last_sent<now()-interval '720 hours');
revoke all on pl_internal.mail_due from public,anon,authenticated;
create function pl_internal.reserve_mail() returns table(recipient text,event_name text,greeting text,delivery_key uuid)
 language sql volatile set search_path='' as $$
 with candidate as (
 select d.* from pl_internal.mail_due d join pl_internal.reminders r using(member)
 where d.event is not null order by r.opted_at limit 1 for update of r skip locked
 )
 update pl_internal.reminders r set last_sent=now(),last_key=gen_random_uuid(),
 first_done=true,first_at=null from candidate c where c.member=r.member
 returning c.email::text,c.event,c.salutation,r.last_key;
$$;
revoke all on function pl_internal.reserve_mail() from public,anon,authenticated;
