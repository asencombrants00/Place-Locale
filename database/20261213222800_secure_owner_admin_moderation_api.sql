-- Allowlist the single site owner only after the email is confirmed.
CREATE OR REPLACE FUNCTION public.grant_place_locale_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF lower(coalesce(NEW.email, '')) = 'placelocal@proton.me'
     AND NEW.email_confirmed_at IS NOT NULL THEN
    INSERT INTO public.admin_users(user_id)
    VALUES (NEW.id)
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_place_locale_admin() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS grant_place_locale_admin_after_verification ON auth.users;
CREATE TRIGGER grant_place_locale_admin_after_verification
AFTER INSERT OR UPDATE OF email, email_confirmed_at ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.grant_place_locale_admin();

CREATE OR REPLACE FUNCTION public.pl_admin_list_reports()
RETURNS TABLE (
  id uuid,
  listing_id uuid,
  reason text,
  details text,
  status text,
  created_at timestamptz,
  reporter_id uuid,
  reported_user_id uuid,
  listing_title text,
  listing_status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé à l’administrateur.';
  END IF;
  RETURN QUERY
  SELECT r.id, r.listing_id, r.reason, r.details, r.status, r.created_at,
         r.reporter_id, r.reported_user_id, l.title, l.status
  FROM public.reports r
  LEFT JOIN public.listings l ON l.id = r.listing_id
  ORDER BY r.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.pl_admin_set_report_status(p_report_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé à l’administrateur.';
  END IF;
  IF p_status NOT IN ('pending', 'reviewed', 'closed') THEN
    RAISE EXCEPTION 'Statut de signalement invalide.';
  END IF;
  UPDATE public.reports SET status = p_status WHERE id = p_report_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Signalement introuvable.'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.pl_admin_set_listing_status(p_listing_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé à l’administrateur.';
  END IF;
  IF p_status NOT IN ('pending', 'published', 'rejected', 'sold', 'removed') THEN
    RAISE EXCEPTION 'Statut d’annonce invalide.';
  END IF;
  UPDATE public.listings SET status = p_status WHERE id = p_listing_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable.'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.pl_admin_list_listings()
RETURNS TABLE (
  id uuid,
  title text,
  price numeric,
  status text,
  created_at timestamptz,
  seller_id uuid,
  city text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé à l’administrateur.';
  END IF;
  RETURN QUERY
  SELECT l.id, l.title, l.price, l.status, l.created_at, l.seller_id, l.city
  FROM public.listings l
  ORDER BY l.created_at DESC
  LIMIT 200;
END;
$$;

REVOKE ALL ON FUNCTION public.pl_admin_list_reports() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pl_admin_set_report_status(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pl_admin_set_listing_status(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pl_admin_list_listings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pl_admin_list_reports() TO authenticated;
GRANT EXECUTE ON FUNCTION public.pl_admin_set_report_status(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pl_admin_set_listing_status(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pl_admin_list_listings() TO authenticated;
