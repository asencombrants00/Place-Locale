CREATE OR REPLACE FUNCTION public.pl_admin_signups()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_admin() then
    raise exception 'Accès réservé à l’administrateur.' using errcode='42501';
  end if;
  return (
    with members as (
      select id,created_at,email_confirmed_at is not null as confirmed
      from auth.users where deleted_at is null and is_anonymous is not true
    ), latest as (
      select m.id,m.created_at,m.confirmed,
        coalesce(nullif(btrim(concat_ws(' ',p.first_name,p.last_name)),''),
          nullif(btrim(p.display_name),''),'Nom non renseigné') as member_name
      from members m left join public.profiles p on p.id=m.id
      order by m.created_at desc,m.id limit 10
    )
    select jsonb_build_object('traffic',(select jsonb_build_object('visitors',count(*),'views',coalesce(sum(views),0),'online',count(*) filter(where seen>now()-interval '5 minutes')) from pl_internal.audience where day=pl_internal.today()),'total',count(*),'confirmed',count(*) filter(where confirmed),
      'unlinked',(select count(*) from auth.users u join public.profiles p on p.id=u.id
        where u.deleted_at is null and u.is_anonymous and u.raw_app_meta_data->>'place_local_demo'='true'),
      'recent',coalesce((select jsonb_agg(latest order by created_at desc) from latest),'[]'::jsonb))
    from members
  );
end $function$;
