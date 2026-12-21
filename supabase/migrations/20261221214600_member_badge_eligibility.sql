alter table public.payments drop constraint payments_payment_type_check, add constraint payments_payment_type_check check(payment_type in ('professional_lifetime','boost','urgent','member_badge'));
create function public.pl_badges(p_ids uuid[]) returns jsonb language sql stable security definer set search_path='' as $$
 with eligible as (
 select p.id,p.account_type, (p.is_ambassador or p.professional_paid_at is not null) pro,
 u.confirmation_sent_at is not null verified,
 exists(select from public.payments pay where pay.user_id=p.id and pay.payment_type='member_badge' and pay.amount_cents=199 and pay.currency='eur' and pay.status='paid') paid
 from public.profiles p join auth.users u on u.id=p.id
 where p.id=any(p_ids) and p.approval_status='approved' and u.deleted_at is null and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
 and (p.id=auth.uid() or exists(select from public.listings l where l.seller_id=p.id and l.status='published'))
 )
 select coalesce(jsonb_object_agg(id,case when account_type='professionnel' and pro then 'pro'
 when account_type='particulier' and paid and verified then 'email'
 when account_type='particulier' and verified and id=auth.uid() then 'eligible' else 'none' end),'{}'::jsonb) from eligible
$$;
revoke all on function public.pl_badges(uuid[]) from public;
grant execute on function public.pl_badges(uuid[]) to anon,authenticated;
