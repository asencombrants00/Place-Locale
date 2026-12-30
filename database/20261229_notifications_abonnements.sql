begin;
alter table public.pl_notifications drop constraint pl_notifications_kind_check;
alter table public.pl_notifications add constraint pl_notifications_kind_check check(kind in
 ('message_received','offer_received','favorite','listing_status','report_update','local_match','new_follower','rating_received','offer_reply'));
create index if not exists pl_bell_timeline on public.pl_notifications(recipient_id,created_at desc,id);
create index if not exists pl_subscriptions_seller_idx on pl_internal.subscriptions(seller,member);

create function public.pl_social_counts(target uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
 'followers',(select count(*) from pl_internal.subscriptions s where s.seller=target and pl_internal.eligible(s.member) and not pl_internal.blocked(s.member,target)),
 'following',(select count(*) from pl_internal.subscriptions s where s.member=target and pl_internal.eligible(s.seller) and not pl_internal.blocked(target,s.seller)),
 'subscribed',exists(select from pl_internal.subscriptions where member=auth.uid() and seller=target))
 where pl_internal.eligible(target) and not pl_internal.blocked(auth.uid(),target)
 and exists(select from public.profiles where id=target and (approval_status='approved' or id=auth.uid()))
$$;
revoke all on function public.pl_social_counts(uuid) from public;
grant execute on function public.pl_social_counts(uuid) to anon,authenticated;

create function pl_internal.member_event() returns trigger language plpgsql security definer set search_path='' as $$
declare h text; counterpart uuid; conv public.pl_conversations;
begin
 if tg_table_name='subscriptions' then
  if pl_internal.blocked(new.member,new.seller) then raise insufficient_privilege;end if;
  select handle into h from pl_internal.member_options where member=new.member;
  if not exists(select from public.pl_notifications where recipient_id=new.seller and kind='new_follower' and actor_id=new.member and created_at>now()-interval '24 hours') then
   insert into public.pl_notifications(recipient_id,actor_id,kind,title,body,link)
   values(new.seller,new.member,'new_follower','Nouvel abonné',coalesce('@'||h,'Un membre')||' suit votre profil.','profil.html?id='||new.member);
  end if;
 elsif tg_table_name='ratings' then
  if new.stars is null then return new;end if;
  insert into public.pl_notifications(recipient_id,kind,title,body,link)
  values(new.seller,'rating_received','Vous avez reçu un avis','Votre échange a été noté '||new.stars||' sur 5.','profil.html?id='||new.seller||'#avis');
 elsif tg_table_name='pl_messages' then
  select * into conv from public.pl_conversations where id=new.conversation_id;
  counterpart:=case when new.sender_id=conv.seller_id then conv.buyer_id else conv.seller_id end;
  if counterpart is not null and not pl_internal.blocked(new.sender_id,counterpart) then
   insert into public.pl_notifications(recipient_id,actor_id,listing_id,conversation_id,kind,title,body,link)
   values(new.sender_id,counterpart,conv.listing_id,conv.id,'offer_reply',case when new.offer_status='accepted' then 'Offre acceptée' else 'Offre refusée' end,
   coalesce(conv.listing_title,'Votre offre')||' · '||replace(new.offer_amount::text,'.',',')||' €','messagerie.html?conversation='||conv.id);
  end if;
 end if;
 return new;
end$$;
revoke all on function pl_internal.member_event() from public,anon,authenticated;
create trigger pl_follow_event after insert on pl_internal.subscriptions for each row execute function pl_internal.member_event();
create trigger pl_rating_event after insert on pl_internal.ratings for each row execute function pl_internal.member_event();
create trigger pl_offer_reply_event after update of offer_status on public.pl_messages for each row
when(old.offer_status='pending' and new.offer_status in ('accepted','rejected') and new.offer_amount is not null) execute function pl_internal.member_event();

CREATE OR REPLACE FUNCTION public.pl_hub(p_action text DEFAULT 'read'::text, p_id uuid DEFAULT NULL::uuid, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m uuid:=auth.uid();l public.listings; v text[];info jsonb;
begin
 if not pl_internal.eligible(m) then raise insufficient_privilege;end if;
 if p_action='read' then
 insert into pl_internal.invites(sponsor) values(m) on conflict do nothing;
 for l in select a.* from public.listings a where seller_id=m and status='published' and listing_kind='sale' and created_at<now()-interval '30 days' order by created_at limit 5 loop
 perform pl_internal.notice(m,'old',l.id,l.id,'Votre appareil est-il toujours disponible ?',left(l.title,90),'mon-compte.html#annonces');
 end loop;
 elsif p_action='follow' and p_id<>m and pl_internal.eligible(p_id) and exists(select from public.profiles where id=p_id and approval_status='approved') and not exists(select from public.pl_blocks where (blocker_id,blocked_id) in ((m,p_id),(p_id,m))) then
 insert into pl_internal.subscriptions(member,seller) values(m,p_id) on conflict do nothing;
 elsif p_action='leave' then delete from pl_internal.subscriptions where member=m and seller=p_id;
 elsif p_action='alerts' then update pl_internal.subscriptions set alerts=(p_data->>'on')::boolean where member=m and seller=p_id;
 elsif p_action='readall' then update public.pl_notifications set read_at=now() where recipient_id=m and read_at is null;
 elsif p_action='prefs' then
 select array_agg(distinct e) into v from jsonb_array_elements_text(p_data) e where e in ('old','reward','seller','new','message_received','offer_received','favorite','draft','new_follower','rating_received');
 insert into pl_internal.preferences values(m,coalesce(v,'{}')) on conflict(member) do update set muted=excluded.muted;
 elsif p_action='profile' and length(trim(p_data->>'city')) between 1 and 90 and length(trim(p_data->>'name')) between 2 and 90 and p_data->>'phone' ~ '^[+0-9 .-]{9,24}$' and length(regexp_replace(p_data->>'phone','[^0-9]','','g'))>=9 then
 update public.profiles set city=trim(p_data->>'city'),display_name=trim(p_data->>'name'),phone=trim(p_data->>'phone') where id=m and account_type='particulier';
 if not found then raise insufficient_privilege;end if;
 elsif p_action='edit' and length(trim(p_data->>'description')) between 1 and 5000 and length(trim(p_data->>'title')) between 3 and 70 and length(trim(p_data->>'brand')) between 1 and 90 then
 update public.listings set description=trim(p_data->>'description'),title=trim(p_data->>'title'),brand=trim(p_data->>'brand') where seller_id=m and id=p_id and status='published';
 if not found then raise insufficient_privilege;end if;
 elsif p_action='shop' and public.pl_badges(array[m])->>m::text='pro' and length(trim(p_data->>'name')) between 1 and 80 then
 select jsonb_object_agg(k,left(trim(x),600)) into info from jsonb_each_text(p_data) e(k,x) where k in ('name','intro','hours','guarantee','city');
 insert into pl_internal.shop values(m,info) on conflict(seller) do update set info=excluded.info;
 else raise invalid_parameter_value;end if;
 return jsonb_build_object('code',(select code from pl_internal.invites where sponsor=m),
 'total',(select count(slot) from pl_internal.referrals where sponsor=m),
 'credits',(select count(*) from pl_internal.referrals where sponsor=m and stage='valid' and used_at is null),
 'history',(select jsonb_agg(jsonb_build_object('earned',earned,'used',used_at,'stage',stage) order by earned desc) from pl_internal.referrals where sponsor=m and earned is not null),
 'muted',(select muted from pl_internal.preferences where member=m),
 'pro',public.pl_badges(array[m])->>m::text='pro','shop',(select sh.info from pl_internal.shop sh where seller=m),
 'following',(select jsonb_agg(jsonb_build_object('id',s.seller,'alerts',s.alerts,'name',o.handle,'latest',(select jsonb_agg(t) from (select id,title from public.listings where seller_id=s.seller and status='published' and listing_kind='sale' order by created_at desc limit 3)t))) from pl_internal.subscriptions s left join pl_internal.member_options o on o.member=s.seller where s.member=m));
end$function$;
CREATE OR REPLACE FUNCTION pl_internal.optout()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if new.kind in ('message_received','offer_received','favorite','new_follower','rating_received','offer_reply') and exists(select from pl_internal.preferences where member=new.recipient_id and (case when new.kind='offer_reply' then 'offer_received' else new.kind end)=any(muted)) then return null;end if;
 return new;
end$function$;
CREATE OR REPLACE FUNCTION public.pl_notify_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_recipient uuid; v_title text; v_listing uuid;
BEGIN
  SELECT CASE WHEN c.buyer_id=NEW.sender_id THEN c.seller_id ELSE c.buyer_id END,
         coalesce(c.listing_title,'votre conversation'), c.listing_id
  INTO v_recipient,v_title,v_listing
  FROM public.pl_conversations c WHERE c.id=NEW.conversation_id;
  IF v_recipient IS NOT NULL THEN
    INSERT INTO public.pl_notifications(recipient_id,actor_id,listing_id,conversation_id,kind,title,body,link)
    VALUES(v_recipient,NEW.sender_id,v_listing,NEW.conversation_id,
      CASE WHEN NEW.offer_amount IS NULL THEN 'message_received' ELSE 'offer_received' END,
      CASE WHEN NEW.offer_amount IS NULL THEN 'Nouveau message' ELSE 'Nouvelle offre' END,
      case when NEW.offer_amount is null then v_title else v_title||' · '||replace(NEW.offer_amount::text,'.',',')||' €' end,'messagerie.html?conversation='||NEW.conversation_id::text);
  END IF;
  RETURN NEW;
END; $function$;

-- Les préférences des comptes existants restent inchangées.
alter table pl_internal.member_options alter column onsite set default true;
CREATE OR REPLACE FUNCTION pl_internal.notice(m uuid, topic_name text, src uuid, ad uuid, heading text, detail text, target text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare quiet boolean:=false;
begin
 if topic_name in ('seller','new','old') and (select count(*) from pl_internal.delivered where member=m and topic=topic_name and at_time>now()-interval '24 hours')>=5 then quiet:=true;end if;
 if not pl_internal.eligible(m) or exists(select from pl_internal.preferences where member=m and topic_name=any(muted)) then return;end if;
 insert into pl_internal.delivered(member,topic,source) values(m,topic_name,src) on conflict do nothing;
 if found then
 insert into public.pl_notifications(recipient_id,listing_id,kind,title,body,link,read_at) values(m,ad,'listing_status',heading,detail,target,case when quiet then now() end);
 end if;
end$function$;
CREATE OR REPLACE FUNCTION pl_internal.local_match()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare x record;f record;
begin
 if new.status<>'published' or (tg_op='UPDATE' and old.status='published') then return new;end if;
 if new.listing_kind='sale' then
 if tg_op='INSERT' then update pl_internal.referrals set first_sale=new.id where child=new.seller_id and first_sale is null;end if;
 for f in select member from pl_internal.subscriptions where seller=new.seller_id and alerts and since<=new.created_at loop
 if not exists(select from public.pl_blocks where (blocker_id,blocked_id) in ((f.member,new.seller_id),(new.seller_id,f.member))) then
 perform pl_internal.notice(f.member,'new',new.id,new.id,'Nouvelle vente d’un vendeur suivi',left(new.title,70)||' · '||new.city,'annonce.html?id='||new.id);
 end if;
 end loop;
 end if;
 for x in
 select distinct on (w.seller_id,a.id) w.seller_id buyer,a.seller_id seller,w.id wanted,a.id sale,
 coalesce(o.onsite,true) onsite,coalesce(o.mail,false) mail,a.title,a.price,a.city,d.km
 from public.listings w join public.listings a on w.category=a.category and w.seller_id<>a.seller_id
 left join pl_internal.member_options o on o.member=w.seller_id
 join pl_internal.localities u on u.city=lower(w.city) and u.cp=w.postal_code
 join pl_internal.localities b on b.city=lower(a.city) and b.cp=a.postal_code
 cross join lateral (select 6371*acos(least(1::float8,greatest(-1::float8,sin(radians(u.lat))*sin(radians(b.lat))+cos(radians(u.lat))*cos(radians(b.lat))*cos(radians(u.lon-b.lon))))) km)d
 where w.listing_kind='wanted' and a.listing_kind='sale' and w.status='published' and a.status='published'
 and a.id=case when new.listing_kind='sale' then new.id else a.id end and w.id=case when new.listing_kind='wanted' then new.id else w.id end and d.km<=coalesce(o.radius,30)
 and pl_internal.eligible(w.seller_id) and pl_internal.eligible(a.seller_id)
 and not pl_internal.blocked(w.seller_id,a.seller_id)
 and length(pl_internal.device(w.title))>=3 and pl_internal.device(w.title)=pl_internal.device(a.title)
 and (coalesce(w.price,0)<=0 or a.price<=w.price)
 and (coalesce(lower(trim(w.brand)),'') in ('','toutes marques','toute marque','indifférent','tous','peu importe','toutes','sans préférence') or lower(trim(w.brand))=lower(trim(a.brand)))
 and (coalesce(w.state,'') in ('','Indifférent') or a.state=w.state or (w.state='Fonctionnel' and a.state='Reconditionné'))
 and (w.capacity_kg is null or a.capacity_kg>=w.capacity_kg)
 and (w.width_cm is null or a.width_cm<=w.width_cm) and (w.depth_cm is null or a.depth_cm<=w.depth_cm)
 and (w.height_cm is null or a.height_cm<=w.height_cm) and (w.energy_class is null or w.energy_class=a.energy_class)
 and (not w.local_delivery or a.local_delivery) and (not w.installation or a.installation)
 order by w.seller_id,a.id,w.created_at desc
 loop
 insert into pl_internal.matches(member,sale,wanted,mail) values(x.buyer,x.sale,x.wanted,x.mail and not exists(select from pl_internal.saved_sent where member=x.buyer and sale=x.sale)) on conflict do nothing;
 if found then
 insert into public.pl_notifications(recipient_id,listing_id,kind,title,body,link,read_at) values(x.buyer,x.sale,'local_match','Une annonce correspond à votre recherche',left(x.title,70)||' · '||x.price||' € · '||x.city||' · environ '||round(x.km)||' km','annonce.html?id='||x.sale,case when not x.onsite then now() end);
 end if;
 perform pl_internal.notice(x.seller,'seller',x.wanted,x.wanted,'Un acheteur recherche un appareil similaire','Consultez la recherche dans votre secteur.','annonce.html?id='||x.wanted);
 end loop;
 if new.listing_kind='sale' then
 insert into public.pl_notifications(recipient_id,listing_id,kind,title,body,link)
 select distinct h.member,new.id,'local_match','Une annonce correspond à votre alerte',left(new.title,70)||' · '||new.price||' € · '||new.city,'annonce.html?id='||new.id
 from pl_internal.saved_hits h where h.sale=new.id and pl_internal.eligible(h.member)
 and not pl_internal.blocked(h.member,new.seller_id)
 and not exists(select from pl_internal.matches m where m.member=h.member and m.sale=new.id)
 and not exists(select from public.pl_notifications n where n.recipient_id=h.member and n.listing_id=new.id and n.kind='local_match');
 end if;
 return new;
end$function$;
create function pl_internal.notify_watched_price() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.after_price < new.before_price then
 insert into public.pl_notifications(recipient_id,listing_id,kind,title,body,link)
 select t.member,l.id,'listing_status','Baisse de prix sur un favori',left(l.title,70)||' · '||new.before_price||' € → '||new.after_price||' €','annonce.html?id='||l.id
 from pl_internal.price_track t join public.listings l on l.id=t.sale
 where t.sale=new.sale and t.started<=new.at_time and l.status='published' and t.member<>l.seller_id
 and pl_internal.eligible(t.member) and not pl_internal.blocked(t.member,l.seller_id);
 end if;
 return new;
end$$;
revoke all on function pl_internal.notify_watched_price() from public,anon,authenticated;
create trigger pl_watched_price_event after insert on pl_internal.price_log for each row execute function pl_internal.notify_watched_price();
commit;
