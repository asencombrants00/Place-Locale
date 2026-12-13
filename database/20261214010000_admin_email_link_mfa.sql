CREATE TABLE IF NOT EXISTS public.pl_admin_email_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes')
);

ALTER TABLE public.pl_admin_email_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pl_admin_email_challenges FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS pl_admin_email_challenges_user_expiry_idx
  ON public.pl_admin_email_challenges (user_id, expires_at DESC);

CREATE OR REPLACE FUNCTION public.pl_admin_begin_email_challenge()
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := (SELECT auth.uid());
  v_email text;
  v_password_recent boolean;
  v_challenge_id uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Connexion nécessaire.'; END IF;
  SELECT lower(u.email) INTO v_email FROM auth.users u WHERE u.id = v_user;
  IF v_email IS DISTINCT FROM 'placelocal@proton.me'
     OR NOT EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = v_user) THEN
    RAISE EXCEPTION 'Accès réservé au compte propriétaire.' USING ERRCODE = '42501';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce((SELECT auth.jwt() -> 'amr'), '[]'::jsonb)) AS method
    WHERE method ->> 'method' = 'password'
      AND to_timestamp(NULLIF(method ->> 'timestamp', '')::double precision) >= now() - interval '10 minutes'
  ) INTO v_password_recent;
  IF NOT v_password_recent THEN
    RAISE EXCEPTION 'Reconnectez-vous avec votre mot de passe avant de confirmer par e-mail.';
  END IF;
  DELETE FROM public.pl_admin_email_challenges WHERE user_id = v_user;
  INSERT INTO public.pl_admin_email_challenges (user_id) VALUES (v_user)
  RETURNING id INTO v_challenge_id;
  RETURN v_challenge_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.pl_admin_complete_email_challenge()
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := (SELECT auth.uid());
  v_challenge public.pl_admin_email_challenges%ROWTYPE;
  v_email_factor_recent boolean;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Connexion nécessaire.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = v_user) THEN
    RAISE EXCEPTION 'Accès réservé au compte propriétaire.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_challenge FROM public.pl_admin_email_challenges c
  WHERE c.user_id = v_user AND c.verified_at IS NULL AND c.expires_at > now()
  ORDER BY c.created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce((SELECT auth.jwt() -> 'amr'), '[]'::jsonb)) AS method
    WHERE method ->> 'method' IN ('otp', 'magiclink')
      AND to_timestamp(NULLIF(method ->> 'timestamp', '')::double precision) >= v_challenge.created_at
  ) INTO v_email_factor_recent;
  IF NOT v_email_factor_recent THEN RETURN false; END IF;
  UPDATE public.pl_admin_email_challenges
  SET verified_at = now(), expires_at = now() + interval '1 hour'
  WHERE id = v_challenge.id AND user_id = v_user;
  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.pl_admin_begin_email_challenge() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pl_admin_begin_email_challenge() TO authenticated;
REVOKE ALL ON FUNCTION public.pl_admin_complete_email_challenge() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pl_admin_complete_email_challenge() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = (SELECT auth.uid()))
  AND (
    coalesce((SELECT auth.jwt() ->> 'aal') = 'aal2', false)
    OR EXISTS (
      SELECT 1 FROM public.pl_admin_email_challenges c
      WHERE c.user_id = (SELECT auth.uid())
        AND c.verified_at IS NOT NULL AND c.expires_at > now()
    )
  );
$function$;
