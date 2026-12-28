-- Base vide et jetable uniquement. Ne jamais exécuter sur un projet Supabase.
begin;
create role anon;
create role authenticated;
create schema auth;
create schema pl_internal;
create table auth.users(email_confirmed_at timestamptz,id uuid primary key default gen_random_uuid(),email text, raw_user_meta_data jsonb, created_at timestamptz default now(),banned_until timestamptz,deleted_at timestamptz,is_anonymous boolean default false);
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.member',true),'')::uuid$$;
create function public.pl_active() returns boolean language sql as $$select auth.uid() is not null$$;
create function pl_internal.require_owner() returns void language plpgsql as $$
begin if current_setting('app.owner',true) is distinct from 'yes' then raise insufficient_privilege;end if;end$$;
create table profiles(id uuid,display_name text,first_name text,last_name text,city text,postal_code text,phone text,account_type text);
create table admin_users(user_id uuid);
create table listings(id uuid default gen_random_uuid(),seller_id uuid,title text,price numeric,city text,status text,created_at timestamptz default now());
create table pl_avatars(user_id uuid,preset integer,jpeg text);
create table pl_internal.member_options(member uuid primary key references auth.users on delete cascade,handle text,changed timestamptz,legacy_shared_handle boolean default false,radius integer default 30,onsite boolean default false,mail boolean default false,agreed_at timestamptz);
create unique index pl_new_handles_unique on pl_internal.member_options(lower(trim(handle))) where handle is not null and not legacy_shared_handle;
create function pl_internal.handle_init() returns trigger language plpgsql as $$begin return new; end$$;
create trigger pl_handle_init after insert on auth.users for each row execute function pl_internal.handle_init();
create function pl_internal.guard_handle() returns trigger language plpgsql as $$begin return new; end$$;
create trigger pl_unique_handle before insert or update of handle,legacy_shared_handle on pl_internal.member_options for each row execute function pl_internal.guard_handle();
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000001','one@example.invalid'),('00000000-0000-0000-0000-000000000002','two@example.invalid');
insert into pl_internal.member_options(member,handle,changed) values('00000000-0000-0000-0000-000000000002','avant',now()-interval '336 hours');
\ir ../supabase/migrations/20261228120000_member_identity.sql

do $$
declare a uuid:='00000000-0000-0000-0000-000000000001';b uuid:='00000000-0000-0000-0000-000000000002';c uuid; info jsonb;
begin
 begin insert into auth.users(raw_user_meta_data) values('{}');raise exception 'missing accepted';
 exception when raise_exception then if sqlerrm<>'invalid_handle' then raise;end if;end;
 begin insert into auth.users(raw_user_meta_data) values('{"username":"    "}');raise exception 'blank accepted';
 exception when raise_exception then if sqlerrm<>'invalid_handle' then raise;end if;end;
 insert into auth.users(raw_user_meta_data) values('{"username":"Test_PRO"}') returning id into c;
 assert (select handle from pl_internal.member_options where member=c)='test_pro';
 begin insert into auth.users(raw_user_meta_data) values('{"username":"TEST_pro"}');raise exception 'duplicate accepted';
 exception when unique_violation then null;end;
 perform set_config('app.member',a::text,true);
 assert (public.pl_options()->>'temporary')::boolean;
 info:=public.pl_options('Mon.Pseudo');
 assert info->>'username'='mon.pseudo' and (info->>'next_at')::timestamptz=now()+interval '336 hours';
 perform public.pl_options(p_radius=>15);
 perform public.pl_options('mon.pseudo');
 begin perform public.pl_options('trop_vite');raise exception 'cooldown not enforced';
 exception when raise_exception then if sqlerrm<>'wait_fourteen_days' then raise;end if;end;
 perform set_config('app.member',b::text,true);
 perform public.pl_options('apres');
 assert (public.pl_options()->>'username')='apres';
 insert into public.listings(seller_id,status) values(a,'published'),(b,'draft');
 assert public.pl_listing_handles(array[a,b,c])=jsonb_build_object(a,'mon.pseudo');
 insert into public.pl_avatars values(b,2,null);
 update public.pl_avatars set jpeg='fixture' where user_id=b;
 assert not has_function_privilege('anon','public.pl_identity_history(uuid,text,bigint)','execute');
 assert not has_table_privilege('authenticated','pl_internal.identity_log','select');
 begin perform public.pl_identity_history();raise exception 'history leaked';exception when insufficient_privilege then null;end;
 perform set_config('app.owner','yes',true);
 assert jsonb_array_length(public.pl_identity_history(b))=3;
 assert public.pl_identity_history(null,'avant')->0->>'new_handle'='apres';
 assert public.pl_members('@avant')->'members'->0->>'handle'='apres';
 assert public.pl_members(target=>b)->'members'->0->>'handle'='apres';
 delete from auth.users where id=b;
 assert jsonb_array_length(public.pl_identity_history(b))=0;
end$$;
-- Charge simulée dans la base temporaire, hors des données réelles.
create unique index fixture_profiles_id on profiles(id);
insert into auth.users(id,email,raw_user_meta_data,created_at)
select md5(i::text)::uuid,'fixture'||i||'@example.invalid',jsonb_build_object('username','fixture'||i),now()-i*interval '1 second'
from generate_series(1,10000) i;
insert into profiles(id,city,phone)
select md5(i::text)::uuid,case when i=402 then 'AnnonayTest' end,case when i=402 then '0612345678' end
from generate_series(1,9999) i;
analyze auth.users;
analyze profiles;
analyze pl_internal.member_options;
\timing on
do $$
declare r jsonb;
begin
 r:=public.pl_members('fixture');
 assert (r->>'total')::int=10000 and jsonb_array_length(r->'members')=21;
 assert r->'members'->20->>'id'=public.pl_members('fixture',1)->'members'->0->>'id';
 r:=public.pl_members('fixture',499);
 assert jsonb_array_length(r->'members')=20 and r->'members'->19->>'handle'='fixture10000';
 assert (r->'members'->19->>'missing_profile')::boolean;
 assert public.pl_members('AnnonayTest')->'members'->0->>'phone'='0612345678';
 assert public.pl_members('fixture402@example.invalid')->'members'->0->>'first_name' is null;
 assert public.pl_members(md5('402')::uuid::text)->'members'->0->>'handle'='fixture402';
 assert public.pl_members('@fixture402')->'members'->0->>'city'='AnnonayTest';
 raise notice '10k directory verified';
end$$;
create table pl_internal.issue_totals(day date,kind text,latest timestamptz,reviewed_at timestamptz);
\ir ../supabase/migrations/20261228231500_incidents_email.sql
do $$
declare preview jsonb; member_id uuid:=md5('402')::uuid;
begin
 perform set_config('app.member',member_id::text,true);
 assert not public.pl_active();
 update auth.users set email_confirmed_at=now() where id=member_id;
 assert public.pl_active();
 update auth.users set banned_until=now()+interval '1 day' where id=member_id;
 assert not public.pl_active();
 insert into pl_internal.issue_totals values
 (current_date,'open',now(),null),(current_date-15,'reviewed',now(),now()),
 (current_date,'reopened',now(),now()),(current_date,'later',now(),null);
 perform set_config('app.owner','no',true);
 begin perform public.pl_admin_clear_reviewed(now());raise exception 'unauthorized delete';exception when insufficient_privilege then null;end;
 assert not has_function_privilege('anon','public.pl_admin_clear_reviewed(timestamptz)','execute');
 perform set_config('app.owner','yes',true);
 preview:=public.pl_admin_clear_reviewed();
 assert (preview->>'total')::int=2;
 update pl_internal.issue_totals set reviewed_at=null where kind='reopened';
 update pl_internal.issue_totals set reviewed_at=clock_timestamp()+interval '1 second' where kind='later';
 assert (public.pl_admin_clear_reviewed((preview->>'cutoff')::timestamptz)->>'removed')::int=1;
 assert (select count(*)=3 and bool_and(kind<>'reviewed') from pl_internal.issue_totals);
end $$;
alter table listings add column boosted_until timestamptz;
alter table profiles add column approval_status text default 'approved';
create function pl_internal.eligible(m uuid) returns boolean language sql as $$
 select exists(select from auth.users where id=m and email_confirmed_at is not null and banned_until is null)
$$;
\ir ../supabase/migrations/20261228235000_member_plus.sql
do $$
declare m uuid:=md5('402')::uuid; other uuid:=md5('403')::uuid; ad uuid:=gen_random_uuid();
begin
 update auth.users set banned_until=null,email_confirmed_at=now() where id in (m,other);
 insert into pl_internal.member_plus(member) values(m);
 insert into listings(id,seller_id,status) values(ad,other,'published');
 perform set_config('app.member',other::text,true);
 assert public.pl_plus_gift() is null;
 assert cardinality(public.pl_plus_badges(array[m]))=0;
 perform set_config('app.member',m::text,true);
 begin perform public.pl_plus_gift(ad);raise check_violation;exception when raise_exception then null;end;
 assert public.pl_plus_gift()=2;
 update listings set seller_id=m where id=ad;
 assert public.pl_plus_gift(ad)=1;
 assert (select boosted_until=now()+interval '168 hours' from listings where id=ad);
 begin perform public.pl_plus_gift(ad);raise check_violation;exception when raise_exception then null;end;
 assert public.pl_plus_gift()=1;
 update listings set boosted_until=null where id=ad;
 assert public.pl_plus_gift(ad)=0;
 assert public.pl_plus_badges(array[m])=array[m];
 assert not has_function_privilege('anon','public.pl_plus_gift(uuid)','execute');
end$$;
rollback;