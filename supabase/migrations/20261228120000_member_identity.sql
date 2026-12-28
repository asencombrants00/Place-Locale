-- Installation atomique par le gestionnaire de migrations Supabase.
alter table pl_internal.member_options add column provisional boolean not null default false;
create table pl_internal.identity_log (
 event_id bigint generated always as identity primary key,
 member uuid not null references auth.users(id) on delete cascade,
 event_kind text not null,
 previous_handle text,
 new_handle text,
 happened_at timestamptz not null default clock_timestamp()
);
create index identity_by_member on pl_internal.identity_log(member,event_id desc);
create index identity_by_previous on pl_internal.identity_log(previous_handle);
alter table pl_internal.identity_log enable row level security;
revoke all on pl_internal.identity_log from public,anon,authenticated;

-- Compte existant sans pseudo : ne jamais publier le nom civil ou le courriel.
-- Ne pas attribuer automatiquement un nouveau pseudo aux comptes qui en ont déjà un.
do $$
declare m uuid; candidate text;
begin
 for m in select u.id from auth.users u left join pl_internal.member_options o on o.member=u.id
   where u.deleted_at is null and not coalesce(u.is_anonymous,false) and o.handle is null
 loop
   loop
    candidate:='membre-'||left(replace(gen_random_uuid()::text,'-',''),12);
    exit when not exists(select from pl_internal.member_options where lower(trim(handle))=candidate);
   end loop;
   insert into pl_internal.member_options(member,handle,changed,provisional) values(m,candidate,null,true)
   on conflict(member) do update set handle=excluded.handle,changed=null,provisional=true
   where pl_internal.member_options.handle is null;
   if found then insert into pl_internal.identity_log(member,event_kind,new_handle) values(m,'temporary',candidate); end if;
 end loop;
end $$;

CREATE OR REPLACE FUNCTION pl_internal.guard_handle()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if tg_op='UPDATE' and new.handle is not distinct from old.handle then
   new.legacy_shared_handle:=old.legacy_shared_handle;
   new.changed:=old.changed;
   new.provisional:=old.provisional;
   return new;
 end if;
 new.legacy_shared_handle:=false;
 if new.handle is null then
   if tg_op='UPDATE' and old.handle is not null then raise exception 'invalid_handle'; end if;
   return new;
 end if;
 if tg_op='UPDATE' then
   if old.changed>now()-interval '336 hours' then raise exception 'wait_fourteen_days'; end if;
   new.changed:=now();
   new.provisional:=false;
 end if;
 new.handle:=lower(trim(new.handle));
 if new.handle !~ '^[a-z0-9._-]{3,24}$' then raise exception 'invalid_handle'; end if;
 perform pg_advisory_xact_lock(hashtext(new.handle));
 if exists(select from pl_internal.member_options where lower(trim(handle))=new.handle and member<>new.member)
 then raise exception 'handle_taken' using errcode='23505'; end if;
 return new;
end $function$
;
drop trigger pl_unique_handle on pl_internal.member_options;
create trigger pl_unique_handle before insert or update of handle,legacy_shared_handle,changed,provisional
 on pl_internal.member_options for each row execute function pl_internal.guard_handle();

CREATE OR REPLACE FUNCTION pl_internal.handle_init()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare h text:=lower(trim(new.raw_user_meta_data->>'username'));
begin
 if h is null then raise exception 'invalid_handle'; end if;
 if h !~ '^[a-z0-9._-]{3,24}$' then raise exception 'invalid_handle'; end if;
 insert into pl_internal.member_options(member,handle,changed) values(new.id,h,now());
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION public.pl_options(p_handle text DEFAULT NULL::text, p_radius integer DEFAULT NULL::integer, p_onsite boolean DEFAULT NULL::boolean, p_mail boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m uuid:=auth.uid(); r pl_internal.member_options;h text:=lower(btrim(p_handle));
begin
 if m is null or not public.pl_active() then raise insufficient_privilege;end if;
 insert into pl_internal.member_options(member) values(m) on conflict do nothing;
 select * into r from pl_internal.member_options where member=m for update;
 if h is not null and h is distinct from r.handle then
   if h !~ '^[a-z0-9._-]{3,24}$' then raise exception 'invalid_handle';end if;
   if r.changed>now()-interval '336 hours' then raise exception 'wait_fourteen_days';end if;
   perform pg_advisory_xact_lock(hashtext(h));
   if exists(select from pl_internal.member_options where handle=h and member<>m) then raise exception 'handle_taken';end if;
   update pl_internal.member_options set handle=h,changed=now() where member=m;
 end if;
 if p_radius is not null or p_onsite is not null or p_mail is not null then
  update pl_internal.member_options set radius=coalesce(p_radius,radius),onsite=coalesce(p_onsite,onsite),mail=coalesce(p_mail,mail),
  agreed_at=case when p_mail is false then null when p_mail and not mail then now() else agreed_at end where member=m;
 end if;
 select * into r from pl_internal.member_options where member=m;
 return jsonb_build_object('username',r.handle,'temporary',r.provisional,'shared',r.legacy_shared_handle,'next_at',r.changed+interval '336 hours','radius',r.radius,'onsite',r.onsite,'mail',r.mail);
end $function$
;

create function pl_internal.track_identity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='member_options' then
  if new.handle is null or (tg_op='UPDATE' and new.handle is not distinct from old.handle) then return new; end if;
  insert into pl_internal.identity_log(member,event_kind,previous_handle,new_handle)
   values(new.member,case when tg_op='INSERT' then 'signup' else 'rename' end,
   case when tg_op='UPDATE' then old.handle end,new.handle);
 else
  if tg_op='UPDATE' and (old.preset,old.jpeg) is not distinct from (new.preset,new.jpeg) then return new; end if;
  insert into pl_internal.identity_log(member,event_kind)
   values(new.user_id,case when new.jpeg is not null then 'photo' else 'avatar' end);
 end if;
 return new;
end $$;
revoke all on function pl_internal.track_identity() from public,anon,authenticated;
create trigger audit_handle after insert or update of handle on pl_internal.member_options
 for each row execute function pl_internal.track_identity();
create trigger audit_avatar after insert or update of preset,jpeg on public.pl_avatars
 for each row execute function pl_internal.track_identity();

-- Exposition minimale, uniquement pour les auteurs dont une annonce est publique.
create function public.pl_listing_handles(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(o.member,o.handle),'{}'::jsonb)
 from pl_internal.member_options o
 where o.member=any(p_ids[1:50]) and o.handle is not null
 and exists(select from public.listings l where l.status='published' and l.seller_id=o.member)
$$;
revoke all on function public.pl_listing_handles(uuid[]) from public;
grant execute on function public.pl_listing_handles(uuid[]) to anon,authenticated;

CREATE OR REPLACE FUNCTION public.pl_members(q text DEFAULT ''::text, page_no integer DEFAULT 0, target uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 perform pl_internal.require_owner();
 return (with matches as (
 select u.id,u.created_at
 from auth.users u left join public.profiles p on p.id=u.id left join pl_internal.member_options o on o.member=u.id
 where u.deleted_at is null and u.is_anonymous is not true and (target is null or u.id=target)
 and (trim(q)='' or strpos(lower(concat_ws(' ',u.email,p.first_name,p.last_name,p.display_name,o.handle,u.id,p.city,p.postal_code,p.phone)),lower(trim(left(q,100))))>0
 or lower(trim(o.handle))=lower(ltrim(trim(q),'@'))
 or exists(select from pl_internal.identity_log h where h.member=u.id and h.previous_handle=lower(ltrim(trim(q),'@'))))
 ), people as (
 select u.id,u.email,u.created_at,u.email_confirmed_at is not null as confirmed,p.id is null as missing_profile,p.display_name,o.handle,o.provisional,o.legacy_shared_handle,
 o.changed as handle_changed,o.changed+interval '336 hours' as next_handle_at,coalesce(nullif(p.display_name,''),nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),'Sans nom') as name,
 p.city,p.first_name,p.last_name,p.phone,p.postal_code,p.account_type,
 case when u.banned_until>now() then u.banned_until end as banned,
 (p.id is null or u.id=auth.uid() or lower(u.email)='placelocal@proton.me' or exists(select from public.admin_users a where a.user_id=u.id)) as locked
 from (select id from matches order by created_at desc,id limit 21 offset 20*greatest(0,least(page_no,100000))) batch
 join auth.users u on u.id=batch.id left join public.profiles p on p.id=u.id left join pl_internal.member_options o on o.member=u.id)
 select jsonb_build_object('total',(select count(*) from matches),'members',coalesce((select jsonb_agg(people order by created_at desc,id) from people),'[]'),
 'listings',coalesce((select jsonb_agg(l order by created_at desc) from (select id,title,price,city,status,created_at from public.listings where seller_id=target and status::text not in ('removed','deleted')) l),'[]')));
end $function$
;
create function public.pl_identity_history(p_member uuid default null,p_search text default '',p_before bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare term text:=lower(left(ltrim(trim(coalesce(p_search,'')),'@'),100));
begin
 perform pl_internal.require_owner();
 return (select coalesce(jsonb_agg(x order by x.event_id desc),'[]'::jsonb) from (
  select h.event_id,h.member,h.event_kind,h.previous_handle,h.new_handle,h.happened_at,o.handle,u.email
  from pl_internal.identity_log h join auth.users u on u.id=h.member
  left join pl_internal.member_options o on o.member=h.member
  where (p_member is null or h.member=p_member) and (p_before is null or h.event_id<p_before)
  and (term='' or strpos(lower(concat_ws(' ',u.email,h.member,o.handle,h.previous_handle,h.new_handle)),term)>0)
  order by h.event_id desc limit 26
 ) x);
end $$;
revoke all on function public.pl_identity_history(uuid,text,bigint) from public,anon;
grant execute on function public.pl_identity_history(uuid,text,bigint) to authenticated;
notify pgrst,'reload schema';