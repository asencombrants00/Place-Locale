-- Identifiant navigateur uniquement dans le compteur journalier existant.
alter table pl_internal.audience
  add column classified boolean not null default false,
  add column joined boolean not null default false,
  add column posted boolean not null default false;

create table pl_internal.daily_totals (
  day date primary key, visitors bigint not null, views bigint not null,
  returning_pages bigint not null, joined bigint not null, posted bigint not null
);
create table pl_internal.daily_segments (
  day date not null, dimension text not null, label text not null, n bigint not null,
  primary key(day,dimension,label)
);
create table pl_internal.daily_ads (
  day date not null, listing uuid not null, n bigint not null, primary key(day,listing)
);
create table pl_internal.stats_start (singleton boolean primary key check(singleton), started timestamptz not null);
insert into pl_internal.stats_start values(true,now());
alter table pl_internal.daily_totals enable row level security;
alter table pl_internal.daily_segments enable row level security;
alter table pl_internal.daily_ads enable row level security;
alter table pl_internal.stats_start enable row level security;
revoke all on pl_internal.daily_totals,pl_internal.daily_segments,pl_internal.daily_ads,pl_internal.stats_start from public,anon,authenticated;

-- Le nettoyage effectué par pl_visit reste inchangé. Seuls des totaux sont archivés.
create function pl_internal.archive_counts() returns trigger
language plpgsql set search_path='' as $$
declare d date:=pl_internal.today();
begin
 if exists(select from expired where day<d) then
  insert into pl_internal.daily_totals as a
  select day,count(*),sum(views),count(*) filter(where views>1),
    count(*) filter(where joined),count(*) filter(where posted)
  from expired where day<d and day>=d-29 group by day
  on conflict(day) do update set visitors=a.visitors+excluded.visitors,views=a.views+excluded.views,
    returning_pages=a.returning_pages+excluded.returning_pages,joined=a.joined+excluded.joined,posted=a.posted+excluded.posted;
  delete from pl_internal.daily_totals where day<d-29;
  delete from pl_internal.daily_segments where day<d-29;
  delete from pl_internal.daily_ads where day<d-29;
 end if;
 return null;
end $$;
revoke all on function pl_internal.archive_counts() from public,anon,authenticated;
create trigger archive_daily after delete on pl_internal.audience referencing old table as expired
for each statement execute function pl_internal.archive_counts();

create function public.pl_measure_v2(p_visitor uuid,p_event text,p_device text,p_source text,p_listing uuid)
returns void language plpgsql security definer set search_path='' as $$
declare d date:=pl_internal.today(); kind text; origin text; seen_views int;
begin
 if p_visitor is null or p_event is null or p_event not in ('view','signup','publish') then return;end if;
 if p_event<>'view' then
   if p_event='publish' and (auth.uid() is null or not exists(
    select from public.listings where id=p_listing and seller_id=auth.uid() and status='published'
    and created_at>=now()-interval '10 minutes')) then return;end if;
   update pl_internal.audience set joined=joined or p_event='signup',posted=posted or p_event='publish'
    where day=d and visitor=p_visitor and classified;
   return;
 end if;
 perform public.pl_visit(p_visitor,true);
 update pl_internal.audience set classified=true where day=d and visitor=p_visitor and not classified returning views into seen_views;
 if found then
   kind:=case when p_device in ('mobile','desktop','tablet') then p_device else 'unknown' end;
   origin:=case when seen_views>1 then 'unknown' when p_source in ('google','bing','facebook','instagram','tiktok','linkedin','email','qr','direct','other','internal','search') then p_source else 'unknown' end;
   insert into pl_internal.daily_segments as s(day,dimension,label,n)
   values(d,'device',kind,1),(d,'source',origin,1)
   on conflict(day,dimension,label) do update set n=s.n+1;
 end if;
 if p_listing is not null and exists(select from public.listings where id=p_listing and status='published') then
   insert into pl_internal.daily_ads as a values(d,p_listing,1)
   on conflict(day,listing) do update set n=a.n+1;
 end if;
end $$;
revoke all on function public.pl_measure_v2(uuid,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.pl_measure_v2(uuid,text,text,text,uuid) to anon,authenticated;

create function pl_internal.dashboard_counts() returns jsonb language sql stable set search_path='' as $$
 with bounds as (
  select pl_internal.today() as d,started,((started at time zone 'Europe/Paris')+interval '1 minute')::date as first_day from pl_internal.stats_start
 ), days as (
  select d-i as day,first_day from bounds cross join generate_series(0,29) as i
 ), traffic as (
  select day,visitors,views,returning_pages,joined,posted from pl_internal.daily_totals
  union all
  select day,count(*),sum(views),count(*) filter(where views>1),count(*) filter(where joined),count(*) filter(where posted)
  from pl_internal.audience group by day
 ), accounts as (
  select ((created_at at time zone 'Europe/Paris')+interval '1 minute')::date as day,
    count(*) members,count(*) filter(where email_confirmed_at is not null) confirmed
  from auth.users u where not exists(select from public.admin_users a where a.user_id=u.id)
  and deleted_at is null and is_anonymous is not true and created_at>=now()-interval '32 days' group by 1
 ), stock as (
  select ((created_at at time zone 'Europe/Paris')+interval '1 minute')::date as day,
    count(*) filter(where listing_kind='sale') sales,count(*) filter(where listing_kind='wanted') wanted
  from public.listings l where not exists(select from public.admin_users a where a.user_id=l.seller_id)
  and status='published' and created_at>=now()-interval '32 days' group by 1
 ), series as (
  select days.day,day>=first_day as measured,
   case when day>=first_day then coalesce(visitors,0) end visitors,
   case when day>=first_day then coalesce(views,0) end views,
   case when day>=first_day then coalesce(returning_pages,0) end engaged,
   case when day>=first_day then coalesce(joined,0) end joined,
   case when day>=first_day then coalesce(posted,0) end posted,
   coalesce(members,0) members,coalesce(confirmed,0) confirmed,coalesce(sales,0) sales,coalesce(wanted,0) wanted
  from days left join traffic using(day) left join accounts using(day) left join stock using(day)
 ), ads as (
  select l.id,l.title,l.city,l.listing_kind as kind,
   coalesce(sum(a.n) filter(where a.day=d),0) as today,
   coalesce(sum(a.n) filter(where a.day>=d-6),0) as week,coalesce(sum(a.n),0) as month
  from public.listings l cross join bounds left join pl_internal.daily_ads a on a.listing=l.id and a.day between d-29 and d
  where l.status='published' group by l.id,l.title,l.city,l.listing_kind
 )
 select jsonb_build_object('started',started,'day',d,
  'days',(select jsonb_agg(series order by day) from series),
  'segments',coalesce((select jsonb_agg(s) from pl_internal.daily_segments s where s.day between d-29 and d),'[]'::jsonb),
  'ads',coalesce((select jsonb_agg(ads order by month desc) from ads),'[]'::jsonb)) from bounds;
$$;
revoke all on function pl_internal.dashboard_counts() from public,anon,authenticated;
create function public.pl_admin_growth() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if public.is_admin() is not true then
  raise exception 'Accès administrateur vérifié requis.' using errcode='42501';
 end if;
 return pl_internal.dashboard_counts();
end $$;
revoke all on function public.pl_admin_growth() from public,anon,authenticated;
grant execute on function public.pl_admin_growth() to authenticated;
