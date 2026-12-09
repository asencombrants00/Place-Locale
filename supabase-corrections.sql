-- PLACE LOCALE — correctifs Supabase
-- À exécuter dans Supabase > SQL Editor > New query.
-- Les annonces publiées utilisent le statut exact "published".
-- Ce script ne valide PAS automatiquement les comptes membres.

-- 1) Le statut par défaut des nouvelles annonces est published.
ALTER TABLE public.listings
  ALTER COLUMN status SET DEFAULT 'published';

-- Convertit les anciennes annonces actives vers le statut attendu.
UPDATE public.listings
SET status = 'published'
WHERE lower(coalesce(status, '')) IN ('active', 'published', 'publiée', 'publiee', 'approved', 'approuvé', 'approuve', 'live');

CREATE OR REPLACE FUNCTION public.pl_force_listing_published()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.status := 'published';
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pl_listing_auto_approval ON public.listings;
CREATE TRIGGER pl_listing_auto_approval
BEFORE INSERT ON public.listings
FOR EACH ROW
EXECUTE FUNCTION public.pl_force_listing_published();

-- 2) Unicité d'un favori par compte et annonce.
CREATE UNIQUE INDEX IF NOT EXISTS favorites_user_listing_unique
  ON public.favorites (user_id, listing_id);

-- 3) Limite de 99 favoris par compte, vérifiée côté serveur.
CREATE OR REPLACE FUNCTION public.pl_limit_favorites_to_99()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  favorite_count integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(NEW.user_id::text));

  SELECT count(*) INTO favorite_count
  FROM public.favorites
  WHERE user_id = NEW.user_id;

  IF favorite_count >= 99 THEN
    RAISE EXCEPTION 'Limite atteinte : 99 favoris maximum par compte.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pl_favorites_limit_99 ON public.favorites;
CREATE TRIGGER pl_favorites_limit_99
BEFORE INSERT ON public.favorites
FOR EACH ROW
EXECUTE FUNCTION public.pl_limit_favorites_to_99();

-- 4) Chaque membre ne lit/modifie que ses propres favoris.
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pl_favorites_select_own ON public.favorites;
CREATE POLICY pl_favorites_select_own
  ON public.favorites FOR SELECT TO authenticated
  USING (user_id = auth.uid());
DROP POLICY IF EXISTS pl_favorites_insert_own ON public.favorites;
CREATE POLICY pl_favorites_insert_own
  ON public.favorites FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS pl_favorites_delete_own ON public.favorites;
CREATE POLICY pl_favorites_delete_own
  ON public.favorites FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 5) Lecture publique des annonces publiées et insertion par leur propriétaire.
ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pl_listings_read_active ON public.listings;
DROP POLICY IF EXISTS pl_listings_read_published ON public.listings;
CREATE POLICY pl_listings_read_published
  ON public.listings FOR SELECT TO anon, authenticated
  USING (lower(coalesce(status, '')) = 'published' OR seller_id = auth.uid());
DROP POLICY IF EXISTS pl_listings_insert_owner ON public.listings;
CREATE POLICY pl_listings_insert_owner
  ON public.listings FOR INSERT TO authenticated
  WITH CHECK (seller_id = auth.uid());
DROP POLICY IF EXISTS pl_listings_update_owner ON public.listings;
CREATE POLICY pl_listings_update_owner
  ON public.listings FOR UPDATE TO authenticated
  USING (seller_id = auth.uid())
  WITH CHECK (seller_id = auth.uid());

-- Les politiques de listing_photos et du Storage restent à vérifier selon le projet.
