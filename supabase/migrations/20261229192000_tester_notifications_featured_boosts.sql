-- Place Local: public handles only, verified featured duration, and tester rewards.
-- These changes do not activate any reward emails until the owner approves the preview.
create function public.pl_listing_handles(p_ids uuid[])
returns jsonb language sql stable security definer set search_path=''
as $$
  select coalesce(jsonb_object_agg(o.member::text,o.handle),'{}'::jsonb)
  from pl_internal.member_options o
  where o.member=any(p_ids[1:100]) and nullif(btrim(o.handle),'') is not null
    and pl_internal.eligible(o.member)
    and exists(select 1 from public.listings l where l.seller_id=o.member and l.status='published');
$$;
revoke all on function public.pl_listing_handles(uuid[]) from public, anon, authenticated;
grant execute on function public.pl_listing_handles(uuid[]) to anon, authenticated;

-- Only the signed, confirmed 30-day package can extend the featured period.
alter table public.listings add column featured_until timestamptz;
alter table public.listings add constraint listings_featured_within_boost
  check (featured_until is null or (boosted_until is not null and featured_until<=boosted_until));
create or replace function public.pl_guard_listing_boost()
returns trigger language plpgsql set search_path=''
as $$
begin
  if current_user not in ('service_role','postgres','supabase_admin') then
    if (tg_op='INSERT' and (new.boosted_until is not null or new.featured_until is not null))
       or (tg_op='UPDATE' and (new.boosted_until is distinct from old.boosted_until or new.featured_until is distinct from old.featured_until)) then
      raise exception 'La durée du boost est gérée par le service de paiement.' using errcode='42501';
    end if;
  end if;
  return new;
end;
$$;

create function public.pl_paid_listing_boost(p_ref text,p_listing uuid,p_owner uuid,p_option uuid,p_days integer,p_amount integer)
returns boolean language plpgsql security invoker set search_path=''
as $$
declare p public.payments; l public.listings; opt public.boost_options; stamp timestamptz:=now();
begin
  if p_days not in (7,30) or p_ref is null then raise invalid_parameter_value; end if;
  select * into p from public.payments where provider_reference=p_ref for update;
  if not found or p.payment_type<>'boost' or p.user_id is distinct from p_owner
      or p.listing_id is distinct from p_listing or p.currency<>'eur' or p.amount_cents is distinct from p_amount then
    raise exception 'Référence de paiement incompatible';
  end if;
  if p.status='paid' then return false; end if;
  if p.status<>'pending' then raise exception 'Paiement indisponible'; end if;
  select * into opt from public.boost_options where id=p_option;
  if not found or opt.active is not true or opt.duration_days is distinct from p_days or opt.price_cents is distinct from p_amount then
    raise exception 'Offre de boost invalide';
  end if;
  select * into l from public.listings where id=p_listing and seller_id=p_owner and status='published' for update;
  if not found then raise exception 'Annonce indisponible'; end if;
  update public.listings
     set boosted_until=greatest(stamp,coalesce(l.boosted_until,stamp))+make_interval(hours=>24*p_days),
         featured_until=case when p_days=30 then greatest(stamp,coalesce(l.featured_until,stamp))+interval '720 hours' else l.featured_until end
   where id=l.id;
  update public.payments set status='paid' where id=p.id;
  return true;
end;
$$;
revoke all on function public.pl_paid_listing_boost(text,uuid,uuid,uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.pl_paid_listing_boost(text,uuid,uuid,uuid,integer,integer) to service_role;

-- Exactly one private notification and queued service email per actual tester award.
create table pl_internal.tester_reward_delivery (
  member uuid primary key references pl_internal.tester_rewards(member) on delete cascade,
  job_id uuid not null unique default gen_random_uuid(),
  state text not null default 'pending' check(state in ('pending','reserved','sent','skipped','review')),
  created_at timestamptz not null default now(),
  reserved_at timestamptz,
  finished_at timestamptz,
  result_code text
);
alter table pl_internal.tester_reward_delivery enable row level security;
revoke all on table pl_internal.tester_reward_delivery from public,anon,authenticated;

create table pl_internal.tester_mail_control (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  approved_at timestamptz,
  last_result text
);
insert into pl_internal.tester_mail_control(singleton) values(true);
alter table pl_internal.tester_mail_control enable row level security;
revoke all on table pl_internal.tester_mail_control from public,anon,authenticated;

create table pl_internal.tester_mail_runs (
  run_id uuid primary key default gen_random_uuid(),
  ticket_hash bytea unique not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  state text not null default 'queued' check(state in ('queued','running','done','failed'))
);
alter table pl_internal.tester_mail_runs enable row level security;
revoke all on table pl_internal.tester_mail_runs from public,anon,authenticated;

create function pl_internal.tester_reward_enqueue(p_member uuid)
returns void language plpgsql set search_path=''
as $$
begin
  insert into pl_internal.tester_reward_delivery(member) values(p_member) on conflict(member) do nothing;
  if found then
    insert into public.pl_notifications(recipient_id,kind,title,body,link)
    values(p_member,'listing_status','Bravo ! Vous êtes membre Place Local + 🎉',
      'Merci de participer aux tests ! Vous avez gagné le badge Membre Place Local + et 4 boosts gratuits de 7 jours. Retrouvez vos crédits dans Mon compte, puis Mes annonces. Aucun paiement à effectuer.',
      '/mon-compte.html#annonces');
  end if;
end;
$$;
revoke all on function pl_internal.tester_reward_enqueue(uuid) from public,anon,authenticated;

create function pl_internal.tester_reward_on_insert()
returns trigger language plpgsql set search_path=''
as $$
begin
  perform pl_internal.tester_reward_enqueue(new.member);
  return new;
end;
$$;
revoke all on function pl_internal.tester_reward_on_insert() from public,anon,authenticated;
create trigger tester_reward_notification after insert on pl_internal.tester_rewards
for each row execute function pl_internal.tester_reward_on_insert();

-- Backfill only members already explicitly awarded the tester offer.
select pl_internal.tester_reward_enqueue(member) from pl_internal.tester_rewards;

-- The owner approves the sample once; no one else may enable these service emails.
create function public.pl_admin_tester_mail(p_enable boolean default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
begin
  perform pl_internal.require_owner();
  if p_enable is not null then
    update pl_internal.tester_mail_control
      set enabled=p_enable,approved_at=case when p_enable then now() else approved_at end,
          last_result=case when p_enable then 'approved' else 'paused' end
      where singleton;
  end if;
  return (select jsonb_build_object('enabled',c.enabled,'last_result',c.last_result,
   'pending',(select count(*) from pl_internal.tester_reward_delivery where state='pending'),
   'sent',(select count(*) from pl_internal.tester_reward_delivery where state='sent'),
   'skipped',(select count(*) from pl_internal.tester_reward_delivery where state='skipped'),
   'review',(select count(*) from pl_internal.tester_reward_delivery where state='review'))
    from pl_internal.tester_mail_control c where singleton);
end;
$$;
revoke all on function public.pl_admin_tester_mail(boolean) from public,anon,authenticated;
grant execute on function public.pl_admin_tester_mail(boolean) to authenticated;

-- Record any future explicit STOP requests for the tester-reward service too.
create table pl_internal.tester_mail_optout (
  member uuid primary key references auth.users(id) on delete cascade,
  stopped_at timestamptz not null default now()
);
alter table pl_internal.tester_mail_optout enable row level security;
revoke all on table pl_internal.tester_mail_optout from public,anon,authenticated;

create or replace function public.pl_admin_stop_mail(p_member uuid,p_expected_email text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
  perform pl_internal.require_owner();
  if not exists(select from auth.users where id=p_member and email=p_expected_email and deleted_at is null) then return false; end if;
  update pl_internal.reminders set first_at=null,back_at=null where member=p_member;
  update pl_internal.member_options set mail=false,agreed_at=null where member=p_member;
  insert into pl_internal.tester_mail_optout(member) values(p_member) on conflict(member) do nothing;
  update pl_internal.tester_reward_delivery set state='skipped',finished_at=clock_timestamp(),result_code='member_stop'
    where member=p_member and state='pending';
  return true;
end;
$$;

CREATE OR REPLACE FUNCTION public.pl_admin_tester_reward(p_member uuid, p_grant boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  return jsonb_build_object('eligible',true,'awarded',awarded,'remaining',coalesce(balance,0),'mail_state',(select state from pl_internal.tester_reward_delivery where member=p_member));
end;
$function$;

-- A one-time ticket starts the separate private email worker, and only after approval.
create function pl_internal.request_tester_mail_run()
returns bigint language plpgsql set search_path=''
as $$
declare ticket uuid:=gen_random_uuid(); request_id bigint; stale integer;
begin
  perform pg_advisory_xact_lock(213525,90472);
  update pl_internal.tester_reward_delivery set state='review',result_code='worker_interrupted',finished_at=clock_timestamp()
    where state='reserved' and reserved_at<clock_timestamp()-interval '10 minutes';
  get diagnostics stale=row_count;
  if stale>0 then update pl_internal.tester_mail_control set enabled=false,last_result='worker_interrupted' where singleton; end if;
  update pl_internal.tester_mail_runs set state='failed' where state in ('queued','running') and created_at<clock_timestamp()-interval '10 minutes';
  if not exists(select 1 from pl_internal.tester_mail_control where singleton and enabled and approved_at is not null)
    or not exists(select 1 from pl_internal.tester_reward_delivery where state='pending')
    or exists(select 1 from pl_internal.tester_mail_runs where state in ('queued','running')) then return null; end if;
  insert into pl_internal.tester_mail_runs(ticket_hash,expires_at) values(sha256(convert_to(ticket::text,'UTF8')),clock_timestamp()+interval '3 minutes');
  select net.http_post(url:='https://mrxcbtighrkgbcuyyrof.supabase.co/functions/v1/pl-tester-reward-email',
    headers:=jsonb_build_object('Content-Type','application/json'),body:=jsonb_build_object('ticket',ticket),timeout_milliseconds:=100000) into request_id;
  return request_id;
end;
$$;
revoke all on function pl_internal.request_tester_mail_run() from public,anon,authenticated;

-- The task is inert when no template has been approved.
select cron.schedule('pl_tester_reward_mail','*/15 * * * *','select pl_internal.request_tester_mail_run();');
