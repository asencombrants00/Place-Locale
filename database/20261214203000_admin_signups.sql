-- Lecture uniquement, sans publication Realtime des données privées.
create function public.pl_admin_signups() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_admin() then
    raise exception 'Accès réservé à l’administrateur.' using errcode='42501';
  end if;
  return (
    with members as (
      select id,created_at,email_confirmed_at is not null as confirmed
      from auth.users where deleted_at is null and is_anonymous is not true
    ), latest as (
      select m.created_at,m.confirmed,
        coalesce(nullif(btrim(concat_ws(' ',p.first_name,p.last_name)),''),
          nullif(btrim(p.display_name),''),'Nom non renseigné') as member_name
      from members m left join public.profiles p on p.id=m.id
      order by m.created_at desc,m.id limit 10
    )
    select jsonb_build_object('total',count(*),'confirmed',count(*) filter(where confirmed),
      'recent',coalesce((select jsonb_agg(latest order by created_at desc) from latest),'[]'::jsonb))
    from members
  );
end $$;
revoke all on function public.pl_admin_signups() from public, anon, authenticated;
grant execute on function public.pl_admin_signups() to authenticated;
