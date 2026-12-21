create table pl_internal.identity_checks(
 member uuid primary key references auth.users(id) on delete cascade, request_id uuid not null default gen_random_uuid(), requested timestamptz not null default now(), checked timestamptz, reviewer uuid
);
alter table pl_internal.identity_checks enable row level security;
revoke all on pl_internal.identity_checks from public,anon,authenticated;
create function public.pl_request_check(p_request boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.pl_active() then raise insufficient_privilege;end if;
 if not p_request then delete from pl_internal.identity_checks where member=auth.uid() and checked is null;return found;end if;
 if not exists(select from public.profiles p join auth.users u on u.id=p.id where p.id=auth.uid() and p.account_type='particulier' and p.approval_status='approved' and u.email_confirmed_at is not null and length(trim(p.display_name))>1 and not exists(select from public.admin_users a where a.user_id=p.id)) then return false;end if;
 insert into pl_internal.identity_checks(member) values(auth.uid()) on conflict do nothing;
 return true;
end $$;
create function public.pl_admin_checks() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform pl_internal.require_owner();
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'request',c.request_id,'checked',c.checked) order by c.checked nulls first,c.requested) from pl_internal.identity_checks c join public.profiles p on p.id=c.member where p.account_type='particulier'),'[]'::jsonb);
end $$;
create function public.pl_review_identity(p_member uuid,p_request uuid,p_approved boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform pl_internal.require_owner();
 if auth.uid()=p_member or exists(select from public.admin_users a where a.user_id=p_member) then raise insufficient_privilege;end if;
 if p_approved then
  update pl_internal.identity_checks c set checked=now(),reviewer=auth.uid()
  where member=p_member and request_id=p_request and checked is null
  and exists(select from public.profiles p join auth.users u on u.id=p.id where p.id=p_member and p.account_type='particulier' and p.approval_status='approved' and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()));
 else delete from pl_internal.identity_checks where member=p_member and request_id=p_request;
 end if;
 return found;
end $$;
revoke all on function public.pl_request_check(boolean),public.pl_admin_checks(),public.pl_review_identity(uuid,uuid,boolean) from public,anon;
grant execute on function public.pl_request_check(boolean),public.pl_admin_checks(),public.pl_review_identity(uuid,uuid,boolean) to authenticated;
create function pl_internal.invalidate_id_check() returns trigger language plpgsql security definer set search_path='' as $$
begin delete from pl_internal.identity_checks where member=new.id;return new;end $$;
revoke all on function pl_internal.invalidate_id_check() from public,anon,authenticated;
create trigger pl_identity_changed after update of display_name,first_name,last_name,account_type on public.profiles for each row when(old.display_name is distinct from new.display_name or old.first_name is distinct from new.first_name or old.last_name is distinct from new.last_name or old.account_type is distinct from new.account_type) execute function pl_internal.invalidate_id_check();
create trigger pl_identity_email_changed after update of email on auth.users for each row when(old.email is distinct from new.email) execute function pl_internal.invalidate_id_check();
create or replace function public.pl_badges(p_ids uuid[]) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(p.id,case
 when p.account_type='professionnel' and (p.is_ambassador or p.professional_paid_at is not null) then 'pro'
 when p.account_type<>'particulier' or exists(select from public.admin_users a where a.user_id=p.id) then 'none'
 when c.checked is not null and exists(select from public.payments pay where pay.user_id=p.id and pay.payment_type='member_badge' and pay.amount_cents=199 and pay.currency='eur' and pay.status='paid') then 'verified'
 when p.id=auth.uid() and c.checked is not null then 'eligible'
 when p.id=auth.uid() and c.request_id is not null then 'waiting'
 when p.id=auth.uid() then 'request' else 'none' end),'{}'::jsonb)
 from public.profiles p join auth.users u on u.id=p.id left join pl_internal.identity_checks c on c.member=p.id
 where p.id=any(p_ids) and p.approval_status='approved' and u.deleted_at is null and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
 and (p.id=auth.uid() or exists(select from public.listings l where l.seller_id=p.id and l.status='published'))
$$;
