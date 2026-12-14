-- Lien de modération privé, créé uniquement par un participant au moment du signalement.
CREATE TABLE public.pl_report_threads (
  report_id uuid PRIMARY KEY REFERENCES public.reports(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.pl_conversations(id) ON DELETE CASCADE
);
ALTER TABLE public.pl_report_threads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pl_report_threads FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.pl_report_conversation(p_conversation_id uuid, p_reason text, p_details text DEFAULT '')
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_conversation public.pl_conversations%ROWTYPE;
  v_report uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Connexion nécessaire.' USING ERRCODE = '42501'; END IF;
  IF NOT COALESCE(length(btrim(p_reason)) BETWEEN 1 AND 100, false)
     OR length(COALESCE(p_details, '')) > 1500 THEN
    RAISE EXCEPTION 'Motif ou détails invalides.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_conversation FROM public.pl_conversations c
   WHERE c.id = p_conversation_id AND v_user IN (c.buyer_id, c.seller_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'Conversation inaccessible.' USING ERRCODE = '42501'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text, 4021));
  IF EXISTS (
    SELECT 1 FROM public.reports r
    JOIN public.pl_report_threads t ON t.report_id = r.id
    WHERE r.reporter_id = v_user AND t.conversation_id = p_conversation_id
      AND r.status IN ('pending', 'reviewed')
  ) THEN RAISE EXCEPTION 'Cette conversation a déjà un signalement en cours.'; END IF;
  IF (SELECT count(*) FROM public.reports WHERE reporter_id = v_user
      AND created_at >= now() - interval '1 hour') >= 10 THEN
    RAISE EXCEPTION 'Trop de signalements. Réessayez plus tard.';
  END IF;

  INSERT INTO public.reports (reporter_id, reported_user_id, listing_id, reason, details)
  VALUES (v_user, CASE WHEN v_conversation.buyer_id = v_user THEN v_conversation.seller_id
                      ELSE v_conversation.buyer_id END,
          v_conversation.listing_id, btrim(p_reason), NULLIF(btrim(p_details), ''))
  RETURNING id INTO v_report;
  INSERT INTO public.pl_report_threads VALUES (v_report, p_conversation_id);
END;
$$;

CREATE FUNCTION public.pl_admin_report_messages(p_report_id uuid, p_before_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_thread uuid;
  v_reporter uuid;
  v_reported_at timestamptz;
  v_cursor timestamptz;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Accès administrateur requis.' USING ERRCODE = '42501'; END IF;
  SELECT t.conversation_id, r.reporter_id, r.created_at INTO v_thread, v_reporter, v_reported_at
    FROM public.reports r
    JOIN public.pl_report_threads t ON t.report_id = r.id
    JOIN public.pl_conversations c ON c.id = t.conversation_id
   WHERE r.id = p_report_id AND r.status IN ('pending', 'reviewed')
     AND ((r.reporter_id = c.buyer_id AND r.reported_user_id = c.seller_id)
       OR (r.reporter_id = c.seller_id AND r.reported_user_id = c.buyer_id));
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF p_before_id IS NOT NULL THEN
    SELECT m.created_at INTO v_cursor FROM public.pl_messages m
     WHERE m.id = p_before_id AND m.conversation_id = v_thread AND m.created_at <= v_reported_at;
    IF NOT FOUND THEN RAISE EXCEPTION 'Page introuvable.' USING ERRCODE = '22023'; END IF;
  END IF;

  RETURN (
    SELECT COALESCE(jsonb_agg(to_jsonb(page) ORDER BY page.created_at DESC, page.id DESC), '[]'::jsonb)
    FROM (
      SELECT m.id, m.created_at,
             CASE WHEN m.sender_id = v_reporter THEN 'Auteur du signalement' ELSE 'Autre participant' END AS author,
             COALESCE(NULLIF(m.body, ''), m.content) AS message
        FROM public.pl_messages m
       WHERE m.conversation_id = v_thread AND m.created_at <= v_reported_at
         AND (p_before_id IS NULL OR (m.created_at, m.id) < (v_cursor, p_before_id))
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT 50
    ) page
  );
END;
$$;

CREATE TABLE public.pl_site_appearance (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  headline text NOT NULL DEFAULT '' CHECK (length(headline) <= 90),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 240),
  logo_url text NOT NULL DEFAULT '' CHECK (length(logo_url) <= 1000 AND (logo_url = '' OR logo_url ~ '^https://[^[:space:]]+$')),
  image_url text NOT NULL DEFAULT '' CHECK (length(image_url) <= 1000 AND (image_url = '' OR image_url ~ '^https://[^[:space:]]+$')),
  accent text NOT NULL DEFAULT '#f4751a' CHECK (accent ~ '^#[0-9a-fA-F]{6}$'),
  ink text NOT NULL DEFAULT '#191919' CHECK (ink ~ '^#[0-9a-fA-F]{6}$'),
  background text NOT NULL DEFAULT '#ffffff' CHECK (background ~ '^#[0-9a-fA-F]{6}$')
);
INSERT INTO public.pl_site_appearance DEFAULT VALUES;
ALTER TABLE public.pl_site_appearance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pl_site_appearance FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.pl_site_appearance TO anon, authenticated;
CREATE POLICY pl_public_appearance_read ON public.pl_site_appearance FOR SELECT TO anon, authenticated USING (id = 1);

CREATE FUNCTION public.pl_admin_save_appearance(p_settings jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Accès administrateur requis.' USING ERRCODE = '42501'; END IF;
  UPDATE public.pl_site_appearance SET
    headline = COALESCE(btrim(p_settings->>'headline'), ''),
    description = COALESCE(btrim(p_settings->>'description'), ''),
    logo_url = COALESCE(btrim(p_settings->>'logo_url'), ''),
    image_url = COALESCE(btrim(p_settings->>'image_url'), ''),
    accent = p_settings->>'accent',
    ink = p_settings->>'ink',
    background = p_settings->>'background'
  WHERE id = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.pl_report_conversation(uuid, text, text),
  public.pl_admin_report_messages(uuid, uuid), public.pl_admin_save_appearance(jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pl_report_conversation(uuid, text, text),
  public.pl_admin_report_messages(uuid, uuid), public.pl_admin_save_appearance(jsonb) TO authenticated;
