alter table public.listings add column urgent_until timestamptz;
alter table public.payments drop constraint payments_payment_type_check,
 add constraint payments_payment_type_check check(payment_type in ('professional_lifetime','boost','urgent'));
create function public.pl_guard_urgent() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user not in ('service_role','postgres','supabase_admin') and
 ((tg_op='INSERT' and new.urgent_until is not null) or (tg_op='UPDATE' and (new.urgent_until is distinct from old.urgent_until or new.listing_kind is distinct from old.listing_kind))) then
 raise exception 'Modification interdite' using errcode='42501';end if;
 return new;
end $$;
create trigger guard_urgent before insert or update on public.listings for each row execute function public.pl_guard_urgent();
create function public.pl_paid_urgent(p_ref text,p_listing uuid,p_owner uuid) returns boolean language plpgsql set search_path='' as $$
declare pay public.payments%rowtype;
begin
 select * into pay from public.payments where provider_reference=p_ref and user_id=p_owner and listing_id=p_listing and payment_type='urgent' and amount_cents=199 and currency='eur' for update;
 if not found then raise exception 'Paiement incorrect';end if;
 if pay.status='paid' then return false;end if;
 if pay.status<>'pending' then raise exception 'Statut incorrect';end if;
 update public.listings set urgent_until=greatest(now(),urgent_until)+interval '168 hours'
 where id=p_listing and seller_id=p_owner and listing_kind='wanted' and status='published';
 if not found then raise exception 'Recherche indisponible'; end if;
 update public.payments set status='paid' where id=pay.id;
 return true;
end $$;
revoke all on function public.pl_paid_urgent(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.pl_paid_urgent(text,uuid,uuid) to service_role;
