-- One award per invited tester; legacy gifted balances are preserved.
alter table pl_internal.member_plus
  drop constraint member_plus_remaining_check,
  add constraint member_plus_remaining_check check (remaining between 0 and 6);

create table pl_internal.tester_rewards (
  member uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now()
);
alter table pl_internal.tester_rewards enable row level security;
revoke all on table pl_internal.tester_rewards from public, anon, authenticated;

create function public.pl_admin_tester_reward(p_member uuid, p_grant boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed boolean;
  awarded boolean;
  balance integer;
begin
  perform pl_internal.require_owner();
  -- Match the existing protected-account rules and badge eligibility.
  select exists (
    select 1 from public.profiles p
    join auth.users u on u.id=p.id
    where p.id=p_member and p.approval_status='approved'
      and u.id<>auth.uid() and u.email is not null
      and lower(u.email)<>'placelocal@proton.me'
      and pl_internal.eligible(p.id)
      and not exists(select 1 from public.admin_users a where a.user_id=p.id)
  ) into allowed;
  if not allowed then
    return jsonb_build_object('eligible',false,'awarded',false,'remaining',0);
  end if;
  if p_grant is true then
    insert into pl_internal.tester_rewards(member) values(p_member)
    on conflict(member) do nothing;
    if found then
      insert into pl_internal.member_plus as g(member,remaining) values(p_member,4)
      on conflict(member) do update set remaining=g.remaining+4;
    end if;
  end if;
  select exists(select 1 from pl_internal.tester_rewards where member=p_member) into awarded;
  select remaining into balance from pl_internal.member_plus where member=p_member;
  return jsonb_build_object('eligible',true,'awarded',awarded,'remaining',coalesce(balance,0));
end;
$$;
revoke all on function public.pl_admin_tester_reward(uuid,boolean) from public, anon, authenticated;
grant execute on function public.pl_admin_tester_reward(uuid,boolean) to authenticated;

-- Keep the existing atomic gift consumption and exact seven-day duration;
-- require an approved profile at redemption as well as an eligible account.
create or replace function public.pl_plus_gift(p_ad uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare m uuid:=auth.uid(); balance integer;
begin
  if m is null or not pl_internal.eligible(m) then raise insufficient_privilege; end if;
  if p_ad is null then
    return (select remaining from pl_internal.member_plus where member=m);
  end if;
  if not exists(select 1 from public.profiles where id=m and approval_status='approved') then
    raise insufficient_privilege;
  end if;
  update pl_internal.member_plus set remaining=remaining-1
    where member=m and remaining>0 returning remaining into balance;
  if not found then raise exception 'Aucun boost cadeau disponible'; end if;
  update public.listings set boosted_until=now()+interval '168 hours'
    where id=p_ad and seller_id=m and status='published' and coalesce(boosted_until,'-infinity')<=now();
  if not found then raise exception 'Annonce indisponible ou déjà boostée'; end if;
  return balance;
end;
$$;

-- Only the site's accent changes, not its other appearance settings.
update public.pl_site_appearance set accent='#ff4200' where id=1 and lower(accent)='#ff7300';
