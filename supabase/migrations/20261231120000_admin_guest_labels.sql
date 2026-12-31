create table pl_internal.guest_labels(
 member uuid primary key references auth.users(id) on delete cascade,
 label text not null check (length(label) between 1 and 60)
);
alter table pl_internal.guest_labels enable row level security;
revoke all on pl_internal.guest_labels from public, anon, authenticated;

create function public.pl_admin_guest_profiles()
returns jsonb language plpgsql stable security definer set search_path='' as $sql$
begin
 perform pl_internal.require_owner();
 return (select jsonb_build_object(
 'profiles',count(p.id),
 'missing',count(*) filter(where p.id is null and not coalesce(u.is_anonymous,false)),
 'guests',coalesce(jsonb_agg(jsonb_build_object('id',u.id,'label',g.label,'handle',o.handle,
 'email',p.email,'name',p.display_name,'ads', (select count(*) from public.listings l where l.seller_id=u.id and l.status='published'))
 order by u.created_at desc,u.id) filter(where u.is_anonymous and p.id is not null),'[]'::jsonb))
 from auth.users u left join public.profiles p on p.id=u.id
 left join pl_internal.guest_labels g on g.member=u.id
 left join pl_internal.member_options o on o.member=u.id
 where u.deleted_at is null);
end;
$sql$;
create function public.pl_admin_guest_label(target uuid,new_label text)
returns boolean language plpgsql security definer set search_path='' as $sql$
declare v text:=btrim(new_label);
begin
 perform pl_internal.require_owner();
 if v is null or length(v)>60 or v ~ '[[:cntrl:]]' then raise invalid_parameter_value; end if;
 perform 1 from auth.users u join public.profiles p on u.id=p.id
 where u.id=target and u.is_anonymous and u.deleted_at is null for update of u;
 if not found then raise insufficient_privilege; end if;
 if v='' then delete from pl_internal.guest_labels where member=target;
 else insert into pl_internal.guest_labels(member,label) values(target,v)
 on conflict(member) do update set label=excluded.label;
 end if;
 return true;
end;
$sql$;
revoke all on function public.pl_admin_guest_profiles(),public.pl_admin_guest_label(uuid,text) from public, anon;
grant execute on function public.pl_admin_guest_profiles(),public.pl_admin_guest_label(uuid,text) to authenticated;
