-- PLACE LOCALE — correctifs Supabase
-- À exécuter une seule fois dans Supabase > SQL Editor > New query.
-- Ce script rend les nouvelles annonces actives automatiquement et limite
-- chaque compte à 99 favoris. Il ne valide PAS automatiquement les comptes membres.

-- 1) Les annonces publiées sont actives dès leur insertion.
ALTER TABLE public.listings
  ALTER COLUMN status SET DEFAULT 'active';

CREATE OR REPLACE FUNCTION public.pl_force_listing_active()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.status := 'active';
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pl_listing_auto_approval ON public.listings;
CREATE TRIGGER pl_listing_auto_approval
BEFORE INSERT ON public.listings
FOR EACH ROW
EXECUTE FUNCTION public.pl_force_listing_active();

-- 2) Unicité d'un favori par compte et annonce.
CREATE UNIQUE INDEX IF NOT EXISTS favorites_user_listing_unique
  ON public.favorites (user_id, listing_id);

-- 3) Limite de 99 favoris par compte, vérifiée côté serveur (pas seulement dans le navigateur).
CREATE OR REPLACE FUNCTION public.pl_limit_favorites_to_99()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  favorite_count integer;
BEGIN
  -- Sérialise les ajouts du même compte pour empêcher deux ajouts simultanés de dépasser 99.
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

-- 4) RLS : chaque membre ne lit/modifie que ses propres favoris.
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

-- 5) Lecture publique des annonces actives et insertion par leur propriétaire.
ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pl_listings_read_active ON public.listings;
CREATE POLICY pl_listings_read_active
  ON public.listings FOR SELECT TO anon, authenticated
  USING (status = 'active' OR seller_id = auth.uid());
DROP POLICY IF EXISTS pl_listings_insert_owner ON public.listings;
CREATE POLICY pl_listings_insert_owner
  ON public.listings FOR INSERT TO authenticated
  WITH CHECK (seller_id = auth.uid());
DROP POLICY IF EXISTS pl_listings_update_owner ON public.listings;
CREATE POLICY pl_listings_update_owner
  ON public.listings FOR UPDATE TO authenticated
  USING (seller_id = auth.uid())
  WITH CHECK (seller_id = auth.uid());

-- Note : les politiques RLS existantes d'autres tables (listing_photos / Storage)
-- restent à vérifier selon votre configuration actuelle.
