-- PLACE LOCALE — réparation des favoris + lecture publique limitée du nom vendeur
-- À exécuter dans Supabase > SQL Editor > New query.

-- Table des favoris (créée uniquement si elle n'existe pas déjà).
create table if not exists public.favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

alter table public.favorites enable row level security;
grant usage on schema public to authenticated;
grant select, insert, delete on table public.favorites to authenticated;

-- Un compte ne peut lire, ajouter ou retirer que ses propres favoris.
drop policy if exists pl_favorites_select_own on public.favorites;
create policy pl_favorites_select_own on public.favorites
  for select to authenticated using (user_id = auth.uid());
drop policy if exists pl_favorites_insert_own on public.favorites;
create policy pl_favorites_insert_own on public.favorites
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists pl_favorites_delete_own on public.favorites;
create policy pl_favorites_delete_own on public.favorites
  for delete to authenticated using (user_id = auth.uid());

create unique index if not exists favorites_user_listing_unique
  on public.favorites(user_id, listing_id);

-- Renvoie uniquement les champs publics du vendeur (jamais son e-mail ou téléphone).
create or replace function public.pl_public_seller_profile(p_user_id uuid)
returns table(display_name text, username text, account_type text)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(nullif(p.display_name, ''), nullif(p.full_name, ''), 'Membre Place Locale')::text,
    nullif(p.username, '')::text,
    coalesce(p.account_type::text, 'Particulier')::text
  from public.profiles p
  where p.id = p_user_id
  limit 1;
$$;
revoke all on function public.pl_public_seller_profile(uuid) from public;
grant execute on function public.pl_public_seller_profile(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
