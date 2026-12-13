CREATE TABLE IF NOT EXISTS public.pl_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  listing_id uuid REFERENCES public.listings(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES public.pl_conversations(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('favorite','message_received','offer_received','listing_status','report_update')),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  link text NOT NULL DEFAULT 'notifications.html',
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX IF NOT EXISTS pl_notifications_recipient_created_idx ON public.pl_notifications(recipient_id, created_at DESC);
ALTER TABLE public.pl_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pl_notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.pl_notifications TO authenticated;
DROP POLICY IF EXISTS pl_notifications_read_own ON public.pl_notifications;
CREATE POLICY pl_notifications_read_own ON public.pl_notifications FOR SELECT TO authenticated USING (recipient_id=(select auth.uid()));
CREATE OR REPLACE FUNCTION public.pl_mark_notification_read(p_notification_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion nécessaire.'; END IF;
 UPDATE public.pl_notifications SET read_at=coalesce(read_at,now()) WHERE id=p_notification_id AND recipient_id=(select auth.uid());
 IF NOT FOUND THEN RAISE EXCEPTION 'Notification introuvable.'; END IF;
END; $$;
CREATE OR REPLACE FUNCTION public.pl_delete_notification(p_notification_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion nécessaire.'; END IF;
 DELETE FROM public.pl_notifications WHERE id=p_notification_id AND recipient_id=(select auth.uid());
 IF NOT FOUND THEN RAISE EXCEPTION 'Notification introuvable.'; END IF;
END; $$;
CREATE OR REPLACE FUNCTION public.pl_notify_favorite() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ DECLARE v_seller uuid; v_title text; BEGIN
 SELECT seller_id,title INTO v_seller,v_title FROM public.listings WHERE id=NEW.listing_id;
 IF v_seller IS NOT NULL AND v_seller<>NEW.user_id THEN
  INSERT INTO public.pl_notifications(recipient_id,actor_id,listing_id,kind,title,body,link) VALUES(v_seller,NEW.user_id,NEW.listing_id,'favorite','Votre annonce a été ajoutée aux favoris',coalesce(v_title,'Une de vos annonces'),'annonce.html?id='||NEW.listing_id::text);
 END IF; RETURN NEW;
END; $$;
CREATE OR REPLACE FUNCTION public.pl_notify_message() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ DECLARE v_recipient uuid; v_title text; v_listing uuid; BEGIN
 SELECT CASE WHEN c.buyer_id=NEW.sender_id THEN c.seller_id ELSE c.buyer_id END,coalesce(c.listing_title,'votre conversation'),c.listing_id INTO v_recipient,v_title,v_listing FROM public.pl_conversations c WHERE c.id=NEW.conversation_id;
 IF v_recipient IS NOT NULL THEN
  INSERT INTO public.pl_notifications(recipient_id,actor_id,listing_id,conversation_id,kind,title,body,link) VALUES(v_recipient,NEW.sender_id,v_listing,NEW.conversation_id,CASE WHEN NEW.offer_amount IS NULL THEN 'message_received' ELSE 'offer_received' END,CASE WHEN NEW.offer_amount IS NULL THEN 'Nouveau message' ELSE 'Nouvelle offre' END,v_title,'messagerie.html?conversation='||NEW.conversation_id::text);
 END IF; RETURN NEW;
END; $$;
CREATE OR REPLACE FUNCTION public.pl_notify_listing_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status THEN INSERT INTO public.pl_notifications(recipient_id,listing_id,kind,title,body,link) VALUES(NEW.seller_id,NEW.id,'listing_status','Statut de votre annonce mis à jour',coalesce(NEW.title,'Votre annonce')||' · '||NEW.status,'mon-compte.html#annonces'); END IF; RETURN NEW;
END; $$;
CREATE OR REPLACE FUNCTION public.pl_notify_report_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status THEN INSERT INTO public.pl_notifications(recipient_id,listing_id,kind,title,body,link) VALUES(NEW.reporter_id,NEW.listing_id,'report_update','Mise à jour de votre signalement','Votre signalement a été examiné.','notifications.html'); END IF; RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.pl_mark_notification_read(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.pl_delete_notification(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pl_mark_notification_read(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pl_delete_notification(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.pl_notify_favorite() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pl_notify_message() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pl_notify_listing_status() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pl_notify_report_status() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS pl_notify_favorite_after_insert ON public.favorites;
CREATE TRIGGER pl_notify_favorite_after_insert AFTER INSERT ON public.favorites FOR EACH ROW EXECUTE FUNCTION public.pl_notify_favorite();
DROP TRIGGER IF EXISTS pl_notify_message_after_insert ON public.pl_messages;
CREATE TRIGGER pl_notify_message_after_insert AFTER INSERT ON public.pl_messages FOR EACH ROW EXECUTE FUNCTION public.pl_notify_message();
DROP TRIGGER IF EXISTS pl_notify_listing_status_after_update ON public.listings;
CREATE TRIGGER pl_notify_listing_status_after_update AFTER UPDATE OF status ON public.listings FOR EACH ROW EXECUTE FUNCTION public.pl_notify_listing_status();
DROP TRIGGER IF EXISTS pl_notify_report_status_after_update ON public.reports;
CREATE TRIGGER pl_notify_report_status_after_update AFTER UPDATE OF status ON public.reports FOR EACH ROW EXECUTE FUNCTION public.pl_notify_report_status();
