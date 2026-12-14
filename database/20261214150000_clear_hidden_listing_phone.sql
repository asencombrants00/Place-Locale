-- Les coordonnées masquées ne doivent jamais figurer sur une ligne d'annonce
-- lisible par l'API publique. Le téléphone du profil reste dans sa table.
CREATE OR REPLACE FUNCTION public.pl_clear_hidden_listing_phone()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.hide_phone IS TRUE THEN
    NEW.phone := '';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.pl_clear_hidden_listing_phone() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER pl_clear_hidden_listing_phone
BEFORE INSERT OR UPDATE OF hide_phone, phone ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.pl_clear_hidden_listing_phone();

UPDATE public.listings
SET phone = ''
WHERE hide_phone IS TRUE AND COALESCE(phone, '') <> '';

ALTER TABLE public.listings
ADD CONSTRAINT pl_hidden_listing_phone_is_empty
CHECK (hide_phone IS NOT TRUE OR COALESCE(phone, '') = '');
