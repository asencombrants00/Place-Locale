create table public.pl_ambassador_grants (
 position smallint primary key check(position between 1 and 10),
 profile_id uuid not null unique,
 siret_digest bytea not null unique,
 granted_at timestamptz not null default now()
);
alter table public.pl_ambassador_grants enable row level security;
revoke all on public.pl_ambassador_grants from public,anon,authenticated;
alter table public.profiles add column is_ambassador boolean not null default false;
revoke update(is_ambassador),insert(is_ambassador) on public.profiles from public,anon,authenticated;
do $$ begin
 if has_column_privilege('authenticated','public.profiles','is_ambassador','UPDATE') or
    has_column_privilege('authenticated','public.profiles','is_ambassador','INSERT') then
   raise exception 'Unexpected write privileges';
 end if;
end $$;

create function public.pl_assign_ambassador() returns trigger
language plpgsql security definer set search_path='' as $$
declare n smallint;
begin
 if new.account_type <> 'professionnel' or new.email_verified is not true
    or new.approval_status not in ('pending','approved') or new.professional_paid_at is not null
    or new.is_ambassador or new.siret is null or new.siret !~ '^[0-9]{14}$' then return new; end if;
 if tg_op='UPDATE' and old.email_verified is true then return new; end if;
 if not exists(select 1 from auth.users u where u.id=new.id and u.email_confirmed_at is not null
    and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())) then return new; end if;
 perform pg_catalog.pg_advisory_xact_lock(277015,10);
 insert into public.pl_ambassador_grants(position,profile_id,siret_digest)
   select (count(*)+1)::smallint,new.id,pg_catalog.sha256(pg_catalog.convert_to(new.siret,'UTF8'))
   from public.pl_ambassador_grants having count(*)<10
   on conflict do nothing returning position into n;
 if n is not null then
   new.is_ambassador:=true;
   new.approval_status:='approved';
 end if;
 return new;
end $$;
revoke execute on function public.pl_assign_ambassador() from public,anon,authenticated;
create trigger pl_award_first_ten before insert or update of email_verified on public.profiles
for each row when (new.account_type='professionnel' and new.email_verified is true)
execute function public.pl_assign_ambassador();

create function public.pl_ambassador_info(p_ids uuid[] default '{}'::uuid[]) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('remaining',10-(select count(*) from public.pl_ambassador_grants),
   'verified',coalesce((select jsonb_agg(g.profile_id) from public.pl_ambassador_grants g
     join public.profiles p on p.id=g.profile_id
     join auth.users u on u.id=g.profile_id
     where g.profile_id=any(p_ids) and p.is_ambassador and p.account_type='professionnel'
     and p.email_verified and p.approval_status='approved'
     and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())), '[]'::jsonb))
$$;
revoke execute on function public.pl_ambassador_info(uuid[]) from public;
grant execute on function public.pl_ambassador_info(uuid[]) to anon,authenticated,service_role;

create policy pl_pro_entitlement on public.listings as restrictive for insert to authenticated
with check (exists(select 1 from public.profiles p where p.id=(select auth.uid())
 and (p.account_type <> 'professionnel' or
   (p.email_verified and p.approval_status='approved' and
     (p.professional_paid_at is not null or p.is_ambassador)))));
