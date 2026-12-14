-- Stripe utilise le rôle serveur. Un membre peut toujours publier ou retirer une annonce.
create function public.pl_guard_listing_boost()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if current_user not in ('service_role','postgres','supabase_admin') then
    if (tg_op='INSERT' and new.boosted_until is not null)
       or (tg_op='UPDATE' and new.boosted_until is distinct from old.boosted_until) then
      raise exception 'La durée du boost est gérée par le service de paiement.' using errcode='42501';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.pl_guard_listing_boost() from public, anon, authenticated;
create trigger pl_guard_listing_boost before insert or update on public.listings
for each row execute function public.pl_guard_listing_boost();
