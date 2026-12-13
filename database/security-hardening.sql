begin;
alter function public.normalize_listing_status() set search_path = pg_catalog, public;
alter function public.sync_listing_photo_paths() set search_path = pg_catalog, public;
alter function public.pl_sync_message_body() set search_path = pg_catalog, public;
revoke execute on function public.pl_start_conversation(uuid), public.pl_send_offer(numeric,uuid,text) from public, anon;
grant execute on function public.pl_start_conversation(uuid), public.pl_send_offer(numeric,uuid,text) to authenticated;
commit;
