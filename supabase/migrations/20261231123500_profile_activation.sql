create table pl_internal.profile_activations (
 member uuid primary key references auth.users(id) on delete cascade,
 address_hash bytea not null,
 token_hash bytea unique,
 issued_at timestamptz,
 used_at timestamptz
);
alter table pl_internal.profile_activations enable row level security;
revoke all on pl_internal.profile_activations from public, anon, authenticated;
insert into pl_internal.profile_activations(member,address_hash)
 select u.id,sha256(convert_to(lower(trim(p.email)),'UTF8'))
 from auth.users u join public.profiles p on p.id=u.id
 where u.is_anonymous and u.raw_app_meta_data->>'place_local_demo'='true'
 and u.created_at='2026-12-30 18:46:43.224399+00' and u.deleted_at is null
 and u.email is null and u.last_sign_in_at is null and p.email is not null;
create view pl_internal.activatable_profiles with (security_invoker=true) as
 select u.id, lower(trim(p.email)) address, o.handle,
 (select string_agg(left(l.title,90),' / ') from public.listings l where l.seller_id=u.id and l.status='published') titles
 from pl_internal.profile_activations a join auth.users u on u.id=a.member
 join public.profiles p on p.id=u.id join pl_internal.member_options o on o.member=u.id
 where u.is_anonymous and u.raw_app_meta_data->>'place_local_demo'='true'
 and u.email is null and u.phone is null and u.last_sign_in_at is null
 and u.email_confirmed_at is null and u.deleted_at is null and u.banned_until is null
 and nullif(u.encrypted_password,'') is null and not coalesce(u.is_super_admin,false)
 and not exists(select from auth.sessions s where s.user_id=u.id)
 and not exists(select from auth.identities i where i.user_id=u.id)
 and not exists(select from public.admin_users m where m.user_id=u.id)
 and not exists(select from auth.users x where lower(x.email)=lower(trim(p.email)))
 and not exists(select from public.profiles x where x.id<>p.id and lower(trim(x.email))=lower(trim(p.email)))
 and p.approval_status='approved' and p.account_type='particulier'
 and a.address_hash=sha256(convert_to(lower(trim(p.email)),'UTF8'));
revoke all on pl_internal.activatable_profiles from public,anon,authenticated;
