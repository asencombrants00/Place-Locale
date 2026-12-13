ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS boosted_until timestamptz;
CREATE INDEX IF NOT EXISTS listings_boosted_until_idx
  ON public.listings(boosted_until DESC)
  WHERE status='published' AND boosted_until IS NOT NULL;
INSERT INTO public.boost_options(name,price_cents,duration_days,active)
SELECT 'Remontée 7 jours',299,7,true
WHERE NOT EXISTS (SELECT 1 FROM public.boost_options WHERE duration_days=7 AND price_cents=299 AND active=true);
INSERT INTO public.boost_options(name,price_cents,duration_days,active)
SELECT 'Remontée 30 jours',899,30,true
WHERE NOT EXISTS (SELECT 1 FROM public.boost_options WHERE duration_days=30 AND price_cents=899 AND active=true);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,email,display_name,phone,account_type,siret,approval_status,email_verified,city,postal_code,department
  ) VALUES (
    NEW.id,NEW.email,coalesce(NEW.raw_user_meta_data->>'name',''),
    coalesce(NEW.raw_user_meta_data->>'phone',''),
    CASE WHEN lower(coalesce(NEW.raw_user_meta_data->>'account_type',NEW.raw_user_meta_data->>'type',''))='professionnel'
      THEN 'professionnel' ELSE 'particulier' END,
    NULLIF(NEW.raw_user_meta_data->>'siret',''),'pending',
    NEW.email_confirmed_at IS NOT NULL,
    NULLIF(NEW.raw_user_meta_data->>'city',''),
    NULLIF(NEW.raw_user_meta_data->>'postal_code',''),
    NULLIF(NEW.raw_user_meta_data->>'department','')
  )
  ON CONFLICT (id) DO UPDATE SET
    email=EXCLUDED.email,display_name=EXCLUDED.display_name,phone=EXCLUDED.phone,
    account_type=EXCLUDED.account_type,siret=EXCLUDED.siret,
    email_verified=EXCLUDED.email_verified,city=EXCLUDED.city,
    postal_code=EXCLUDED.postal_code,department=EXCLUDED.department;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC,anon,authenticated;
