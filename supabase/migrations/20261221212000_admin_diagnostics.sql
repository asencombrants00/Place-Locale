alter table pl_internal.issue_totals add column reviewed_at timestamptz;
create table pl_internal.city_service(singleton boolean primary key default true check(singleton),local_until timestamptz);
insert into pl_internal.city_service default values;
alter table pl_internal.city_service enable row level security;
revoke all on pl_internal.city_service from public,anon,authenticated;
create function public.pl_city_local() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(local_until>now(),false) from pl_internal.city_service where singleton
$$;
revoke all on function public.pl_city_local() from public;
grant execute on function public.pl_city_local() to anon,authenticated;
create function public.pl_admin_city(p_local boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform pl_internal.require_owner();
 update pl_internal.city_service set local_until=case when p_local then now()+interval '24 hours' end where singleton;
 return public.pl_city_local();
end $$;
create function public.pl_admin_review_issue(p_day date,p_kind text,p_latest timestamptz,p_handled boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform pl_internal.require_owner();
 update pl_internal.issue_totals set reviewed_at=case when p_handled then now() end
 where day=p_day and kind=p_kind and latest=p_latest and day>=pl_internal.today()-29;
 return found;
end $$;
create function public.pl_admin_support(p_member uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform pl_internal.require_owner();
 return (select jsonb_build_object('confirmed',u.email_confirmed_at is not null,'address',u.email,'blocked',coalesce(u.banned_until>now(),false),
 'profile',p.id is not null,'approved',coalesce(p.approval_status='approved',false),
 'paywall',coalesce(p.account_type='professionnel' and p.professional_paid_at is null and not coalesce(p.is_ambassador,false),false))
 from auth.users u left join public.profiles p on p.id=u.id
 where u.id=p_member and u.deleted_at is null and u.id<>auth.uid() and u.email is not null
 and lower(u.email)<>'placelocal@proton.me' and not exists(select from public.admin_users a where a.user_id=u.id));
end $$;
revoke all on function public.pl_admin_city(boolean),public.pl_admin_review_issue(date,text,timestamptz,boolean),public.pl_admin_support(uuid) from public,anon;
grant execute on function public.pl_admin_city(boolean),public.pl_admin_review_issue(date,text,timestamptz,boolean),public.pl_admin_support(uuid) to authenticated;
create or replace function public.pl_issue(p_visitor uuid,p_kind text) returns void language plpgsql security definer set search_path='' as $$
declare d date:=pl_internal.today(); bits text[]:=string_to_array(p_kind,':');
begin
 if p_kind is null or length(p_kind)>75 or cardinality(bits) not in (1,3)
 or bits[1] not in ('signup','login','publish','upload','script','confirm','cities','reset','ads','profile','favorites','messages','photos','session','payment') then return;end if;
 if cardinality(bits)=3 and (
 bits[2] not in ('credentials','unconfirmed','blocked','session','limited','network','server','forbidden','duplicate','required','phone','city','payment','pending','missing','invalid','size','format','photo_link','city_api','city_down','js_type','js_reference','js_syntax','promise','unknown','expired','weak','email_used','captcha','mail','unavailable','constraint','script_load')
 or bits[3] not in ('home','deposit','login','signup','account','ad','list','messages','favorites','other','search','profile')) then return; end if;
 update pl_internal.audience set issue_flags=array_append(issue_flags,p_kind)
 where day=d and visitor=p_visitor and classified and not(p_kind=any(issue_flags)) and cardinality(issue_flags)<24;
 if found then
 insert into pl_internal.issue_totals as i(day,kind,n,latest) values(d,p_kind,1,now())
 on conflict(day,kind) do update set n=i.n+1,latest=now(),reviewed_at=null;
 end if;
end $$;
