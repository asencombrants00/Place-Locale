-- Restrict SECURITY DEFINER functions exposed through the public API.
-- Trigger functions still run through their installed triggers after EXECUTE is revoked.
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_user_email_status() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.pl_force_listing_active() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.pl_force_listing_published() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.pl_limit_favorites_to_99() FROM PUBLIC, anon, authenticated;

-- These RPCs must remain callable by signed-in participants.
REVOKE EXECUTE ON FUNCTION public.pl_send_message(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pl_send_message(text, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.pl_send_offer(numeric, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pl_send_offer(numeric, uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.pl_start_conversation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pl_start_conversation(uuid) TO authenticated;