begin;
set local lock_timeout='3s';
create table pl_internal.acceptances(ad uuid,buyer uuid,seller uuid,accepted timestamptz not null default now(),primary key(ad,buyer), check(seller<>buyer));
create table pl_internal.ratings(ad uuid primary key,buyer uuid not null,seller uuid not null,stars smallint check(stars between 1 and 5),submitted timestamptz default now(),check(buyer<>seller));
alter table pl_internal.acceptances enable row level security;
alter table pl_internal.ratings enable row level security;
revoke all on pl_internal.acceptances,pl_internal.ratings from public,anon,authenticated;
create function pl_internal.blocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.pl_blocks where (blocker_id,blocked_id) in ((a,b),(b,a))) or exists(select from public.user_blocks where (blocker_id,blocked_id) in ((a,b),(b,a)))
$$;
create function public.pl_block_user(p_user_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare m uuid:=auth.uid();
begin
 if not pl_internal.eligible(m) or p_user_id=m or not exists(select from public.pl_conversations where (buyer_id,seller_id) in ((m,p_user_id),(p_user_id,m))) then raise insufficient_privilege;end if;
 insert into public.pl_blocks(blocker_id,blocked_id) values(m,p_user_id) on conflict do nothing;
 delete from pl_internal.subscriptions where (member,seller) in ((m,p_user_id),(p_user_id,m));
end$$;
create function pl_internal.message_rules() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.pl_conversations;
begin
 if tg_table_name='pl_messages' then
 select * into strict c from public.pl_conversations where id=new.conversation_id;
 if new.sender_id is null or new.sender_id not in (c.buyer_id,c.seller_id) then raise insufficient_privilege;end if;
 if new.offer_amount is not null then
 if not exists(select from public.listings where id=c.listing_id and status='published') then raise exception 'Annonce indisponible';end if;
 new.offer_status:='pending';
 end if;
 else c:=new;
 end if;
 if pl_internal.blocked(c.buyer_id,c.seller_id) then raise exception 'Contact indisponible';end if;
 return new;
end$$;
create trigger pl_message_rules before insert on public.pl_messages for each row execute function pl_internal.message_rules();
create trigger pl_thread_rules before insert on public.pl_conversations for each row execute function pl_internal.message_rules();
create function public.pl_respond_to_offer(p_message_id uuid,p_status text) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();c public.pl_conversations;
begin
 if p_status is null or p_status not in ('accepted','rejected') or not pl_internal.eligible(me) then raise insufficient_privilege;end if;
 select t.* into strict c from public.pl_conversations t join public.pl_messages m on m.conversation_id=t.id join public.listings l on t.listing_id=l.id and l.seller_id=t.seller_id
 where m.id=p_message_id and me in (t.buyer_id,t.seller_id) and m.sender_id<>me and m.sender_id in (t.buyer_id,t.seller_id) and m.offer_amount>0 and m.offer_status='pending' and l.status='published' for update of m,l;
 if pl_internal.blocked(c.buyer_id,c.seller_id) then raise insufficient_privilege;end if;
 update public.pl_messages set offer_status=p_status where id=p_message_id and offer_status='pending';
 if not found then raise insufficient_privilege;end if;
 if p_status='accepted' then
 insert into pl_internal.acceptances(ad,buyer,seller) values(c.listing_id,c.buyer_id,c.seller_id) on conflict do nothing;
 end if;
end$$;
create function pl_internal.rating_invite() returns trigger language plpgsql security definer set search_path='' as $$
declare b uuid;
begin
 if new.answer='here' and (select count(*) from pl_internal.acceptances where ad=new.ad)=1 then
 select buyer into b from pl_internal.acceptances where ad=new.ad;
 if not pl_internal.blocked(b,(select seller from pl_internal.acceptances where ad=new.ad)) then
 perform pl_internal.notice(b,'review',new.ad,new.ad,'Avez-vous finalisé cet achat ?','Vous pouvez confirmer votre achat et noter cet échange dans Mon compte.','mon-compte.html#profil');
 end if;
 end if;return new;
end$$;
create trigger pl_offer_rating after insert on pl_internal.outcomes for each row execute function pl_internal.rating_invite();
create function public.pl_reviews(p_seller uuid default null,p_ad uuid default null,p_stars int default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare m uuid:=auth.uid();todo jsonb;
begin
 if p_seller is not null then
 return (select jsonb_build_object('count',count(*),'average',round(avg(stars),1)) from pl_internal.ratings where seller=p_seller and stars is not null);
 end if;
 if not pl_internal.eligible(m) then raise insufficient_privilege;end if;
 select jsonb_agg(jsonb_build_object('id',a.ad,'title',l.title)) into todo from pl_internal.acceptances a
 join pl_internal.outcomes o on o.ad=a.ad and o.answer='here' and o.at_time>=a.accepted
 join public.listings l on l.id=a.ad and l.seller_id=a.seller and l.listing_kind='sale' and l.status='sold'
 where a.buyer=m and not pl_internal.blocked(m,a.seller) and not exists(select from pl_internal.ratings where ad=a.ad) and not exists(select from pl_internal.acceptances other where other.ad=a.ad and other.buyer<>m);
 if p_ad is not null then
 if (todo @> jsonb_build_array(jsonb_build_object('id',p_ad))) is not true then raise insufficient_privilege;end if;
 insert into pl_internal.ratings(ad,buyer,seller,stars) select p_ad,m,seller,p_stars from pl_internal.acceptances where ad=p_ad and buyer=m;
 return null;
 end if;
 return todo;
end$$;
revoke all on function pl_internal.blocked(uuid,uuid),pl_internal.message_rules(),pl_internal.rating_invite(),public.pl_block_user(uuid),public.pl_respond_to_offer(uuid,text),public.pl_reviews(uuid,uuid,int) from public,anon,authenticated;
grant execute on function public.pl_respond_to_offer(uuid,text),public.pl_block_user(uuid),public.pl_reviews(uuid,uuid,int) to authenticated;
grant execute on function public.pl_reviews(uuid,uuid,int) to anon;
commit;
