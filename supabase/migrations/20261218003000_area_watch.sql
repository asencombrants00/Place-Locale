create table pl_internal.issue_totals (
 day date not null, kind text not null, n bigint not null, latest timestamptz not null, primary key(day,kind)
);
alter table pl_internal.issue_totals enable row level security;
revoke all on pl_internal.issue_totals from public,anon,authenticated;
alter table pl_internal.audience add column issue_flags text[] not null default '{}';
create function public.pl_issue(p_visitor uuid,p_kind text) returns void language plpgsql security definer set search_path='' as $$
declare d date:=pl_internal.today();
begin
 if p_kind is null or p_kind not in ('signup','login','publish','upload','script','confirm') then return;end if;
 update pl_internal.audience set issue_flags=array_append(issue_flags,p_kind)
 where day=d and visitor=p_visitor and classified and not(p_kind=any(issue_flags));
 if found then
  insert into pl_internal.issue_totals as i values(d,p_kind,1,now())
  on conflict(day,kind) do update set n=i.n+1,latest=now();
 end if;
end $$;
revoke all on function public.pl_issue(uuid,text) from public;
grant execute on function public.pl_issue(uuid,text) to anon,authenticated;
create function pl_internal.clean_issues() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from pl_internal.issue_totals where day<pl_internal.today()-29;
 return null;
end $$;
revoke all on function pl_internal.clean_issues() from public,anon,authenticated;
create trigger clean_issues after insert on pl_internal.daily_totals for each statement execute function pl_internal.clean_issues();
create function pl_internal.area_watch() returns jsonb language sql stable security definer set search_path='' as $$
 with bounds as (select pl_internal.today() as d), events as (
 select ((u.created_at at time zone 'Europe/Paris')+interval '1 minute')::date as day,p.city,p.postal_code,'members' as kind,1::bigint n
 from public.profiles p join auth.users u on u.id=p.id
 where u.deleted_at is null and not u.is_anonymous is true and u.created_at>=now()-interval '32 days'
 and not exists(select from public.admin_users a where a.user_id=p.id)
 union all
 select ((l.created_at at time zone 'Europe/Paris')+interval '1 minute')::date,l.city,l.postal_code,l.listing_kind,1
 from public.listings l where l.status='published' and l.created_at>=now()-interval '32 days'
 and not exists(select from public.admin_users a where a.user_id=l.seller_id)
 union all
 select a.day,l.city,l.postal_code,'views',a.n from pl_internal.daily_ads a join public.listings l on l.id=a.listing where l.status='published'
 ), areas as (
 select day,coalesce(nullif(left(trim(city),80),''),'Ville inconnue') city,
 case when postal_code::text ~ '^[0-9]{5}$' then left(postal_code::text,2) else '' end dept,kind,sum(n) n
 from events,bounds where day between d-29 and d group by 1,2,3,4
 )
 select jsonb_build_object('areas',coalesce((select jsonb_agg(areas) from areas),'[]'::jsonb),
 'issues',coalesce((select jsonb_agg(i order by latest desc) from pl_internal.issue_totals i,bounds where day between d-29 and d),'[]'::jsonb));
$$;
revoke all on function pl_internal.area_watch() from public,anon,authenticated;
create or replace function public.pl_admin_growth() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if public.is_admin() is not true then raise exception 'Accès administrateur vérifié requis.' using errcode='42501';end if;
 return pl_internal.dashboard_counts() || pl_internal.area_watch();
end $$;
