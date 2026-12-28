-- Distinction communautaire indépendante de la vérification d’identité et des paiements.
create table pl_internal.member_plus (
 member uuid primary key references auth.users(id) on delete cascade,
 awarded_at timestamptz not null default now(),
 remaining smallint not null default 2 check(remaining between 0 and 2)
);
alter table pl_internal.member_plus enable row level security;
revoke all on pl_internal.member_plus from public, anon, authenticated;

create function public.pl_plus_badges(p_ids uuid[]) returns uuid[]
language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(g.member),'{}'::uuid[])
 from pl_internal.member_plus g join public.profiles p on p.id=g.member
 where g.member=any(p_ids[1:100]) and p.approval_status='approved'
 and pl_internal.eligible(g.member) and (g.member=auth.uid() or exists(
 select from public.listings l where l.seller_id=g.member and l.status='published'))
$$;
revoke all on function public.pl_plus_badges(uuid[]) from public;
grant execute on function public.pl_plus_badges(uuid[]) to anon,authenticated;

create function public.pl_plus_gift(p_ad uuid default null) returns integer
language plpgsql security definer set search_path='' as $$
declare m uuid:=auth.uid(); balance integer;
begin
 if m is null or not pl_internal.eligible(m) then raise insufficient_privilege; end if;
 if p_ad is null then
   return (select remaining from pl_internal.member_plus where member=m);
 end if;
 update pl_internal.member_plus set remaining=remaining-1
 where member=m and remaining>0 returning remaining into balance;
 if not found then raise exception 'Aucun boost cadeau disponible';end if;
 update public.listings set boosted_until=now()+interval '168 hours'
 where id=p_ad and seller_id=m and status='published' and coalesce(boosted_until,'-infinity')<=now();
 if not found then raise exception 'Annonce indisponible ou déjà boostée';end if;
 return balance;
end $$;
revoke all on function public.pl_plus_gift(uuid) from public,anon;
grant execute on function public.pl_plus_gift(uuid) to authenticated;
