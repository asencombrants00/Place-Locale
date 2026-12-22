-- Keep existing accounts intact. A historical duplicate loses its exception on rename.
alter table pl_internal.member_options add column legacy_shared_handle boolean not null default false;
with ranked as (
 select member,row_number() over(partition by lower(trim(handle)) order by member) as pos
 from pl_internal.member_options where handle is not null
)
update pl_internal.member_options o set legacy_shared_handle=true
from ranked r where r.member=o.member and r.pos>1;

create unique index pl_new_handles_unique on pl_internal.member_options(lower(trim(handle)))
 where handle is not null and not legacy_shared_handle;

create function pl_internal.guard_handle() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and new.handle is not distinct from old.handle then
   new.legacy_shared_handle:=old.legacy_shared_handle;
   return new;
 end if;
 new.legacy_shared_handle:=false;
 if new.handle is null then return new; end if;
 new.handle:=lower(trim(new.handle));
 if new.handle !~ '^[a-z0-9._-]{3,24}$' then raise exception 'invalid_handle'; end if;
 perform pg_advisory_xact_lock(hashtext(new.handle));
 if exists(select from pl_internal.member_options where lower(trim(handle))=new.handle and member<>new.member)
 then raise exception 'handle_taken' using errcode='23505'; end if;
 return new;
end $$;
create trigger pl_unique_handle before insert or update of handle,legacy_shared_handle on pl_internal.member_options
 for each row execute function pl_internal.guard_handle();

create or replace function pl_internal.handle_init() returns trigger
language plpgsql security definer set search_path='' as $$
declare h text:=lower(trim(new.raw_user_meta_data->>'username'));
begin
 if h is null then return new; end if;
 if h !~ '^[a-z0-9._-]{3,24}$' then raise exception 'invalid_handle'; end if;
 insert into pl_internal.member_options(member,handle) values(new.id,h);
 return new;
end $$;

create function public.pl_handle_available(candidate text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(lower(trim(candidate)) ~ '^[a-z0-9._-]{3,24}$' and not exists(
   select from pl_internal.member_options where lower(trim(handle))=lower(trim(candidate))
 ),false)
$$;
revoke all on function public.pl_handle_available(text) from public;
grant execute on function public.pl_handle_available(text) to anon,authenticated;
