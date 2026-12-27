create or replace function public.pl_directory_settle(who uuid,ref text,k text,amount integer,subscription text,until_at timestamptz,ending boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 perform from public.pl_directory_billing where owner_id=who and pending=ref and kind=k for update;
 if not found then return;end if;
 if ((k='week' and amount=499) or (k='boost' and amount=1699)) is not true then raise exception 'Montant incorrect'; end if;
 insert into public.pl_directory_receipts(session_id,owner_id,kind,cents) values(ref,who,k,amount);
 update public.pl_directory_billing set boost_until=greatest(now(),boost_until)+case when k='week' then interval '7 days' else interval '1 month' end,
 pending=null,pending_until=null,kind=null,checked=now() where owner_id=who;
end $$;
revoke all on function public.pl_directory_settle from public,anon,authenticated;
grant execute on function public.pl_directory_settle to service_role;

-- Seule la fonction authentifiée côté serveur transmet l'identité du titulaire.
create function public.pl_remove_own_directory(who uuid,revision timestamptz) returns text[]
language plpgsql security definer set search_path='' as $$
declare files text[];
begin
 perform 1 from public.profiles where id=who and account_type='professionnel' for update;
 if not found then raise exception 'Compte introuvable'; end if;
 select array_remove(array_append(gallery,avatar),null) into files from public.pl_directory where owner_id=who and edited=revision for update;
 if not found then raise exception 'Version modifiée';end if;
 perform 1 from public.pl_directory_billing where owner_id=who for update;
 if exists(select from public.pl_directory_billing where owner_id=who and (pending is not null or reserved_until>now() or sub is not null)) then raise exception 'Paiement en cours';end if;
 update auth.users set raw_app_meta_data=raw_app_meta_data-'directory' where id=who and raw_app_meta_data?'directory';
 delete from public.pl_directory where owner_id=who;
 return files;
end $$;
revoke all on function public.pl_remove_own_directory from public,anon,authenticated;
grant execute on function public.pl_remove_own_directory to service_role;
