CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  INSERT INTO public.profiles (
    id,email,first_name,last_name,display_name,phone,account_type,siret,approval_status,email_verified,city,postal_code,department
  ) VALUES (
    NEW.id,
    NEW.email,
    nullif(trim(NEW.raw_user_meta_data->>'first_name'),''),
    nullif(trim(NEW.raw_user_meta_data->>'last_name'),''),
    coalesce(NEW.raw_user_meta_data->>'name',''),
    coalesce(NEW.raw_user_meta_data->>'phone',''),
    CASE WHEN lower(coalesce(NEW.raw_user_meta_data->>'account_type',NEW.raw_user_meta_data->>'type',''))='professionnel'
      THEN 'professionnel' ELSE 'particulier' END,
    NULLIF(NEW.raw_user_meta_data->>'siret',''),
    'pending',
    NEW.email_confirmed_at IS NOT NULL,
    NULLIF(NEW.raw_user_meta_data->>'city',''),
    NULLIF(NEW.raw_user_meta_data->>'postal_code',''),
    NULLIF(NEW.raw_user_meta_data->>'department','')
  )
  ON CONFLICT (id) DO UPDATE SET
    email=EXCLUDED.email,
    display_name=EXCLUDED.display_name,
    phone=EXCLUDED.phone,
    account_type=EXCLUDED.account_type,
    siret=EXCLUDED.siret,
    email_verified=EXCLUDED.email_verified,
    city=EXCLUDED.city,
    postal_code=EXCLUDED.postal_code,
    department=EXCLUDED.department;
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.pl_listing_handles(p_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_object_agg(o.member::text,o.handle),'{}'::jsonb)
  from pl_internal.member_options o
  where o.member=any(p_ids[1:100]) and nullif(btrim(o.handle),'') is not null
    and (pl_internal.eligible(o.member) or exists (
      select 1 from auth.users u where u.id=o.member and u.is_anonymous
        and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
        and public.pl_public_seller_profile(o.member)->>'username'=o.handle
    ))
    and exists(select 1 from public.listings l where l.seller_id=o.member and l.status='published');
$function$
;
