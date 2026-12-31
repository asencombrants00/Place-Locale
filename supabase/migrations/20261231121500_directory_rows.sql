create or replace function public.pl_admin_directory_rows(q text default '',page_no integer default 0, mail_state text default 'all')
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 perform pl_internal.require_owner();
 if mail_state not in ('all','confirmed','pending','missing','mismatch','demo','profiles') then raise invalid_parameter_value; end if;
 return (
 with people as (
 select u.id,case when u.is_anonymous then p.email else u.email end as email,coalesce(u.is_anonymous,false) as demo,o.handle,g.label,u.created_at,u.email_confirmed_at as verified_at,
 p.id is null as missing,
 not coalesce(u.is_anonymous,false) and p.id is not null and p.email_verified is distinct from (u.email_confirmed_at is not null) as mismatch,
 coalesce(g.label,nullif(trim(p.display_name),''),nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),'Sans nom') as name,
 case when u.banned_until>now() then u.banned_until end as banned
 from auth.users u left join public.profiles p on p.id=u.id
 left join pl_internal.member_options o on o.member=u.id
 left join pl_internal.guest_labels g on g.member=u.id
 where u.deleted_at is null and (u.is_anonymous is not true or (p.id is not null and u.raw_app_meta_data->>'place_local_demo'='true'))
 and strpos(lower(concat_ws(' ',u.email,case when u.is_anonymous then p.email end,o.handle,g.label,p.first_name,p.last_name,p.display_name)),lower(trim(left(coalesce(q,''),100))))>0
 ), filtered as (
 select * from people where mail_state='all'
 or (mail_state='confirmed' and not demo and verified_at is not null)
 or (mail_state='pending' and not demo and verified_at is null)
 or (mail_state='demo' and demo)
 or (mail_state='profiles' and not missing)
 or (mail_state='missing' and missing)
 or (mail_state='mismatch' and mismatch)
 ), paged as (
 select * from filtered order by created_at desc,id limit 50 offset 50*greatest(0,least(page_no,100000))
 )
 select jsonb_build_object('total',(select count(*) from filtered),'profiles',(select count(*) from people where not missing),'demos',(select count(*) from people where demo),'missing',(select count(*) from people where missing),'members',
 coalesce((select jsonb_agg(paged order by created_at desc,id) from paged),'[]'::jsonb)));
end
$fn$;
revoke all on function public.pl_admin_directory_rows(text,integer,text) from public,anon;
grant execute on function public.pl_admin_directory_rows(text,integer,text) to authenticated;
