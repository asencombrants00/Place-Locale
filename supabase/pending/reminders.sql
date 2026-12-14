-- Installer uniquement après validation du message et de l'expéditeur.
-- Le planificateur appelle le serveur d'envoi une fois par jour à 10 h (Europe/Paris).
-- Un rappel par période d'inactivité, jamais d'adresse de destinataire côté navigateur.
create function public.pl_claim_reminders() returns table (recipient text, unsubscribe_key uuid, delivery_key uuid)
language sql security definer set search_path='' as $$
 with due as (
 select r.member,u.email from pl_internal.reminders r join auth.users u on u.id=r.member
 where u.deleted_at is null and u.email_confirmed_at is not null and u.email is not null
 and (u.banned_until is null or u.banned_until<=now())
 and greatest(u.last_sign_in_at,r.seen,r.opted_at)<now()-interval '504 hours'
 and (r.last_sent is null or r.last_sent<greatest(u.last_sign_in_at,r.seen,r.opted_at))
 and not exists(select from public.admin_users a where a.user_id=r.member)
 order by r.seen limit 100 for update of r skip locked
 )
 update pl_internal.reminders r set last_sent=now() from due where due.member=r.member
 returning due.email::text,r.token,gen_random_uuid()
$$;
create function public.pl_unsubscribe_reminder(key_id uuid) returns void language sql security definer set search_path='' as $$
 delete from pl_internal.reminders where token=key_id
$$;
revoke all on function public.pl_claim_reminders(),public.pl_unsubscribe_reminder(uuid) from public,anon,authenticated;
grant execute on function public.pl_claim_reminders(),public.pl_unsubscribe_reminder(uuid) to service_role;
