alter table public.pl_site_appearance add column season text not null default 'noel'
 check (season in ('printemps','ete','automne','halloween','hiver','noel','nouvel-an'));
create function public.pl_set_season(p_season text) returns text
language plpgsql security definer set search_path='' as $$
begin
 perform pl_internal.require_owner();
 update public.pl_site_appearance set season=p_season where id=1;
 if not found then raise exception 'Configuration absente'; end if;
 return p_season;
end $$;
revoke all on function public.pl_set_season(text) from public,anon,authenticated;
grant execute on function public.pl_set_season(text) to authenticated;
