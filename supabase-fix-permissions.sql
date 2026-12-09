-- Correctif minimal : autoriser chaque membre connecté à lire SON profil.
-- Cela corrige l'erreur « permission denied for table profiles » déclenchée
-- par le contrôle du compte avant la publication d'une annonce.
-- À exécuter dans Supabase > SQL Editor > New query.

GRANT SELECT ON TABLE public.profiles TO authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members can read their own profile" ON public.profiles;
CREATE POLICY "Members can read their own profile"
ON public.profiles
FOR SELECT
TO authenticated
USING (auth.uid() = id);
