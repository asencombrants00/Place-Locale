-- Historique privé limité aux paramètres publics de présentation.
create table pl_internal.appearance_versions (
 version_id uuid primary key default gen_random_uuid(),
 saved timestamptz not null default clock_timestamp(),
 settings jsonb not null
);
alter table pl_internal.appearance_versions enable row level security;
revoke all on pl_internal.appearance_versions from public,anon,authenticated;
create function pl_internal.capture_theme() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.id=1 and old is distinct from new then
  insert into pl_internal.appearance_versions(settings)
   values(jsonb_build_object('headline',old.headline,'description',old.description,
   'logo_url',old.logo_url,'image_url',old.image_url,'accent',old.accent,
   'ink',old.ink,'background',old.background,'season',old.season));
  delete from pl_internal.appearance_versions where version_id in
   (select version_id from pl_internal.appearance_versions order by saved desc,version_id desc offset 20);
 end if;
 return new;
end $$;
revoke all on function pl_internal.capture_theme() from public,anon,authenticated;
create trigger pl_before_theme before update on public.pl_site_appearance for each row execute function pl_internal.capture_theme();

create function public.pl_admin_themes(p_restore uuid default null,p_latest uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v jsonb; last_id uuid;
begin
 if public.is_admin() is not true then raise exception 'Accès administrateur requis' using errcode='42501';end if;
 if p_restore is not null then
  perform 1 from public.pl_site_appearance where id=1 for update;
  select version_id into last_id from pl_internal.appearance_versions order by saved desc,version_id desc limit 1;
  if last_id is distinct from p_latest then raise exception 'Historique modifié';end if;
  select settings into strict v from pl_internal.appearance_versions where version_id=p_restore;
  update public.pl_site_appearance set headline=v->>'headline',description=v->>'description',
   logo_url=v->>'logo_url',image_url=v->>'image_url',accent=v->>'accent',ink=v->>'ink',
   background=v->>'background',season=v->>'season' where id=1;
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',version_id,'saved',saved,'settings',settings)
  order by saved desc,version_id desc) from pl_internal.appearance_versions),'[]'::jsonb);
end $$;
revoke all on function public.pl_admin_themes(uuid,uuid) from public,anon;
grant execute on function public.pl_admin_themes(uuid,uuid) to authenticated;
