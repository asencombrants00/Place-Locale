begin;
set local lock_timeout='3s';
create table pl_internal.geo_entry(
 day date,visitor uuid,path text not null, primary key(day,visitor),
 foreign key(day,visitor) references pl_internal.audience(day,visitor) on delete cascade
);
create table pl_internal.geo_totals(
 day date,path text,visits int not null default 0,registrations int not null default 0, primary key(day,path)
);
alter table pl_internal.geo_entry enable row level security;
alter table pl_internal.geo_totals enable row level security;
revoke all on pl_internal.geo_entry,pl_internal.geo_totals from public,anon,authenticated;
create function public.pl_local_entry(p_visitor uuid,p_path text,p_city text,p_cp text)
returns void language plpgsql security definer set search_path='' as $$
declare d date:=pl_internal.today();
begin
 if length(p_path)>165 or p_path is null or p_path !~ '^/([a-z-]+-occasion|pieces-detachees|electromenager-reconditionne)/[a-z0-9-]+/$'
 or not exists(select from pl_internal.localities where city=lower(p_city) and cp=p_cp) then return;end if;
 perform 1 from pl_internal.audience where visitor=p_visitor and day=d and classified and not joined for update;
 if not found then return;end if;
 insert into pl_internal.geo_entry values(d,p_visitor,p_path) on conflict do nothing;
 if found then
 insert into pl_internal.geo_totals as g(day,path,visits) values(d,p_path,1) on conflict(day,path) do update set visits=g.visits+1;
 end if;
end$$;
create function pl_internal.local_joined() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update pl_internal.geo_totals g set registrations=g.registrations+1 from pl_internal.geo_entry e
 where e.day=new.day and e.visitor=new.visitor and g.day=e.day and g.path=e.path;
 return new;
end$$;
create trigger pl_local_signup after update of joined on pl_internal.audience for each row
 when(new.joined and not old.joined) execute function pl_internal.local_joined();
create function public.pl_local_admin(p_days int default 30) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d date:=pl_internal.today()-p_days+1;
begin
 if public.is_admin() is not true or public.pl_active() is not true or p_days is null or p_days not in (1,7,30,365) then raise insufficient_privilege;end if;
 return jsonb_build_object('pages',(select jsonb_agg(x) from (select path,sum(visits) visits,sum(registrations) registrations from pl_internal.geo_totals where day>=d group by path order by 2 desc)x),
 'potential',(select jsonb_agg(x) from (select city,cp,count(*) searches,count(*) filter(where empty) n_empty from pl_internal.market_activity where day>=d group by city,cp order by 4 desc,3 desc limit 25)x));
end$$;
revoke all on function public.pl_local_entry(uuid,text,text,text),pl_internal.local_joined(),public.pl_local_admin(int) from public,anon,authenticated;
grant execute on function public.pl_local_entry(uuid,text,text,text) to anon,authenticated;
grant execute on function public.pl_local_admin(int) to authenticated;
commit;
