ALTER TABLE public.pl_conversations
  ADD COLUMN IF NOT EXISTS buyer_archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS seller_archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS buyer_hidden_at timestamptz,
  ADD COLUMN IF NOT EXISTS seller_hidden_at timestamptz;

CREATE OR REPLACE FUNCTION public.pl_manage_conversation(p_conversation_id uuid, p_action text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := (select auth.uid());
  v_buyer uuid;
  v_seller uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Connexion nécessaire.'; END IF;
  IF p_action NOT IN ('archive', 'restore', 'hide') THEN RAISE EXCEPTION 'Action invalide.'; END IF;
  SELECT buyer_id, seller_id INTO v_buyer, v_seller
  FROM public.pl_conversations WHERE id = p_conversation_id;
  IF NOT FOUND OR (v_user <> v_buyer AND v_user <> v_seller) THEN
    RAISE EXCEPTION 'Conversation introuvable ou accès refusé.';
  END IF;
  IF v_user = v_buyer THEN
    UPDATE public.pl_conversations
      SET buyer_archived_at = CASE WHEN p_action='archive' THEN now() WHEN p_action='restore' THEN NULL ELSE buyer_archived_at END,
          buyer_hidden_at = CASE WHEN p_action='hide' THEN now() ELSE buyer_hidden_at END
      WHERE id = p_conversation_id;
  ELSE
    UPDATE public.pl_conversations
      SET seller_archived_at = CASE WHEN p_action='archive' THEN now() WHEN p_action='restore' THEN NULL ELSE seller_archived_at END,
          seller_hidden_at = CASE WHEN p_action='hide' THEN now() ELSE seller_hidden_at END
      WHERE id = p_conversation_id;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.pl_manage_conversation(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pl_manage_conversation(uuid, text) TO authenticated;
