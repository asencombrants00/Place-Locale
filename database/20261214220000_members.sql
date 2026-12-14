create schema if not exists pl_internal;
revoke all on schema pl_internal from public,anon,authenticated;
create table pl_internal.audience(day date, visitor uuid, views int not null default 1, seen timestamptz not null default now(),primary key(day,visitor));
create table pl_internal.reminders(member uuid primary key references auth.users on delete cascade, opted_at timestamptz not null default now(),seen timestamptz not null default now(),last_sent timestamptz, token uuid not null default gen_random_uuid() unique);
alter table pl_internal.audience enable row level security;
alter table pl_internal.reminders enable row level security;
create function pl_internal.today() returns date language sql stable set search_path='' as $$
 select ((now() at time zone 'Europe/Paris') + interval '1 minute')::date
$$;
create function public.pl_visit(p_visitor uuid,p_view boolean) returns void language plpgsql security definer set search_path='' as $$
declare d date:=pl_internal.today();
begin
 if p_visitor is null then return; end if;
 delete from pl_internal.audience where day<d;
 insert into pl_internal.audience as a(day,visitor) values(d,p_visitor)
 on conflict(day,visitor) do update set seen=now(), views=a.views+case when p_view then 1 else 0 end;
end $$;
revoke all on function public.pl_visit(uuid,boolean) from public;
grant execute on function public.pl_visit(uuid,boolean) to authenticated,anon;

create function public.pl_active() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from auth.users u where u.id=auth.uid() and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()))
$$;
revoke all on function public.pl_active() from public,anon;
grant execute on function public.pl_active() to authenticated;
do $$
declare t text; f record;
begin
 foreach t in array array['profiles','listings','listing_photos','conversations','conversation_participants','messages','favorites','payments','reports','user_blocks','pl_conversations','pl_messages','pl_offers','pl_blocks','pl_notifications'] loop
 execute format('create policy pl_active_member on public.%I as restrictive for all to authenticated using ((select public.pl_active())) with check ((select public.pl_active()))',t);
 end loop;
 for f in select p.oid,p.prosrc from pg_proc p where pronamespace='public'::regnamespace and prosecdef and proname in ('pl_send_message','pl_send_offer','pl_start_conversation','pl_manage_conversation','pl_report_conversation','pl_report_listing','pl_mark_conversation_read','pl_mark_notification_read','pl_delete_notification') loop
 if f.prosrc !~* '\mbegin\M' then raise exception 'Unexpected function'; end if;
 execute replace(pg_get_functiondef(f.oid),f.prosrc,regexp_replace(f.prosrc,'\mbegin\M','begin IF NOT public.pl_active() THEN RAISE EXCEPTION ''Compte suspendu'' USING ERRCODE=''42501''; END IF;','i'));
 end loop;
end $$;
create function public.pl_reminder(p_enabled boolean default null) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.pl_active() then raise insufficient_privilege; end if;
 if p_enabled=false then delete from pl_internal.reminders where member=auth.uid();
 elsif p_enabled then insert into pl_internal.reminders(member) values(auth.uid()) on conflict do nothing;
 end if;
 update pl_internal.reminders set seen=now() where member=auth.uid();
 return found;
end $$;
revoke all on function public.pl_reminder(boolean) from public,anon;
grant execute on function public.pl_reminder(boolean) to authenticated;

create function pl_internal.require_owner() returns void language plpgsql stable security definer set search_path='' as $$
begin
 if public.is_admin() is not true or not public.pl_active() or not exists(select from auth.sessions where user_id=auth.uid() and id::text=auth.jwt()->>'session_id') then raise insufficient_privilege; end if;
end $$;
create function public.pl_members(q text default '',page_no int default 0, target uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform pl_internal.require_owner();
 return (with people as (
 select u.id,u.email,u.created_at,coalesce(nullif(p.display_name,''),nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),'Sans nom') as name,
 p.city,p.first_name,p.last_name,p.phone,p.postal_code,p.account_type,
 case when u.banned_until>now() then u.banned_until end as banned,
 (p.id is null or u.id=auth.uid() or lower(u.email)='placelocal@proton.me' or exists(select from public.admin_users a where a.user_id=u.id)) as locked
 from auth.users u left join public.profiles p on p.id=u.id
 where u.deleted_at is null and u.is_anonymous is not true and (target is null or u.id=target)
 and strpos(lower(concat_ws(' ',u.email,p.first_name,p.last_name,p.display_name)),lower(trim(left(q,100))))>0
 order by u.created_at desc,u.id limit 21 offset 20*greatest(0,least(page_no,100000)))
 select jsonb_build_object('members',coalesce((select jsonb_agg(people) from people),'[]'),
 'listings',coalesce((select jsonb_agg(l order by created_at desc) from (select id,title,price,city,status,created_at from public.listings where seller_id=target and status::text not in ('removed','deleted')) l),'[]')));
end $$;
create function public.pl_edit_member(target uuid, fields jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 perform pl_internal.require_owner();
 if target=auth.uid() or exists(select from public.admin_users a where a.user_id=target) or not exists(select from auth.users where id=target and lower(email)<>'placelocal@proton.me' and deleted_at is null) then raise insufficient_privilege; end if;
 if coalesce(length(trim(fields->>'name')),0) not between 1 and 80 or length(fields->>'city')>100 or length(fields->>'first_name')>80 or length(fields->>'last_name')>80 or length(fields->>'phone')>24 or coalesce(fields->>'postal_code','') !~ '^([0-9]{5})?$' then raise exception 'Profil invalide'; end if;
 update public.profiles set display_name=trim(fields->>'name'), first_name=trim(fields->>'first_name'),last_name=trim(fields->>'last_name'),phone=trim(fields->>'phone'), city=trim(fields->>'city'),postal_code=fields->>'postal_code',department=case when postal_code=fields->>'postal_code' then department else ('{"01":"Ain","03":"Allier","07":"Ardèche","15":"Cantal","26":"Drôme","38":"Isère","42":"Loire","43":"Haute-Loire","63":"Puy-de-Dôme","69":"Rhône","73":"Savoie","74":"Haute-Savoie"}'::jsonb)->>left(fields->>'postal_code',2) end,updated_at=now() where id=target;
 if not found then raise exception 'Profil absent'; end if;
end $$;
revoke all on function public.pl_members(text,int,uuid),public.pl_edit_member(uuid,jsonb) from public,anon;
grant execute on function public.pl_members(text,int,uuid),public.pl_edit_member(uuid,jsonb) to authenticated;
-- Lecture uniquement, sans publication Realtime des données privées.
create or replace function public.pl_admin_signups() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_admin() then
    raise exception 'Accès réservé à l’administrateur.' using errcode='42501';
  end if;
  return (
    with members as (
      select id,created_at,email_confirmed_at is not null as confirmed
      from auth.users where deleted_at is null and is_anonymous is not true
    ), latest as (
      select m.id,m.created_at,m.confirmed,
        coalesce(nullif(btrim(concat_ws(' ',p.first_name,p.last_name)),''),
          nullif(btrim(p.display_name),''),'Nom non renseigné') as member_name
      from members m left join public.profiles p on p.id=m.id
      order by m.created_at desc,m.id limit 10
    )
    select jsonb_build_object('traffic',(select jsonb_build_object('visitors',count(*),'views',coalesce(sum(views),0),'online',count(*) filter(where seen>now()-interval '5 minutes')) from pl_internal.audience where day=pl_internal.today()),'total',count(*),'confirmed',count(*) filter(where confirmed),
      'recent',coalesce((select jsonb_agg(latest order by created_at desc) from latest),'[]'::jsonb))
    from members
  );
end $$;
revoke all on function public.pl_admin_signups() from public, anon, authenticated;
grant execute on function public.pl_admin_signups() to authenticated;
