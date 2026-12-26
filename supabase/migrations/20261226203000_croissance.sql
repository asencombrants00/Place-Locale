-- Additive, single transaction. No Stripe charge and no rewriting existing users.
begin;
set local lock_timeout='3s';
create table pl_internal.invites(
 sponsor uuid primary key references auth.users on delete cascade,
 code uuid unique not null default gen_random_uuid()
);
create table pl_internal.referrals(
 child uuid primary key,sponsor uuid not null references pl_internal.invites on delete cascade,
 entered timestamptz not null default now(),first_sale uuid,
 stage text not null default 'waiting' check(stage in ('waiting','hold','valid','cancelled')),
 slot smallint check(slot between 1 and 5), earned timestamptz,used_at timestamptz,used_on uuid,
 unique(sponsor,slot),check(child<>sponsor),check((slot is null)=(earned is null)),
 check((used_at is null)=(used_on is null)),check(used_at is null or earned is not null)
);
create table pl_internal.ref_audit(child uuid,actor uuid,action text,at_time timestamptz default now(),listing uuid);
create table pl_internal.subscriptions(member uuid references auth.users on delete cascade,seller uuid references auth.users on delete cascade,alerts boolean default true not null,since timestamptz default now(),primary key(member,seller),check(member<>seller));
create index subscriptions_seller on pl_internal.subscriptions(seller) where alerts;
create table pl_internal.preferences(member uuid primary key references auth.users on delete cascade,muted text[] not null default '{}');
create table pl_internal.delivered(member uuid references auth.users on delete cascade,topic text,source uuid,at_time timestamptz default now(),primary key(member,topic,source));
create table pl_internal.outcomes(ad uuid primary key,answer text check(answer in ('here','elsewhere','skip')),at_time timestamptz default now());
create table pl_internal.ad_daily(ad uuid references public.listings on delete cascade,day date,visitor uuid,action text check(action in ('view','share')),primary key(ad,day,visitor,action));
create table pl_internal.market_activity(
 day date,visitor uuid,city text,cp text,category text,empty boolean,seen timestamptz not null default now(),primary key(day,visitor,city,cp,category,empty));
create table pl_internal.shop(seller uuid primary key references auth.users on delete cascade,info jsonb not null);
do $$ declare t text;begin
 foreach t in array array['invites','referrals','ref_audit','subscriptions','preferences','delivered','outcomes','ad_daily','shop','market_activity'] loop
 execute format('alter table pl_internal.%I enable row level security',t);
 execute format('revoke all on pl_internal.%I from public,anon,authenticated',t);
 end loop;
end$$;
create function pl_internal.eligible(m uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from auth.users u where u.id=m and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and not coalesce(u.is_anonymous,false))
$$;
-- Only the trusted registration function can set raw_app_meta_data on INSERT.
create function pl_internal.attach_invite() returns trigger language plpgsql security definer set search_path='' as $$
declare s uuid; c text:=new.raw_app_meta_data->>'place_invite';
begin
 if c is null or new.email_confirmed_at is not null then return new; end if;
 select sponsor into s from pl_internal.invites where code::text=c for update;
 if s is not null and s<>new.id and pl_internal.eligible(s) and (select count(slot) from pl_internal.referrals where sponsor=s)<5 then
 insert into pl_internal.referrals(child,sponsor) values(new.id,s) on conflict do nothing;
 end if;
 return new;
end$$;
create trigger pl_invite_signup after insert on auth.users for each row execute function pl_internal.attach_invite();
create function pl_internal.notice(m uuid,topic_name text,src uuid,ad uuid,heading text,detail text,target text) returns void language plpgsql security definer set search_path='' as $$
begin
 if topic_name in ('seller','new','old') and (select count(*) from pl_internal.delivered where member=m and topic=topic_name and at_time>now()-interval '24 hours')>=5 then return;end if;
 if not pl_internal.eligible(m) or exists(select from pl_internal.preferences where member=m and topic_name=any(muted)) then return;end if;
 insert into pl_internal.delivered(member,topic,source) values(m,topic_name,src) on conflict do nothing;
 if found then
 insert into public.pl_notifications(recipient_id,listing_id,kind,title,body,link) values(m,ad,'listing_status',heading,detail,target);
 end if;
end$$;
create function public.pl_review_ref(p_child uuid,p_action text) returns void language plpgsql security definer set search_path='' as $$
declare r pl_internal.referrals;s uuid;n int;
begin
 if public.is_admin() is not true or not public.pl_active() then raise insufficient_privilege;end if;
 select sponsor into s from pl_internal.referrals where child=p_child;
 perform 1 from pl_internal.invites where sponsor=s for update;
 select * into strict r from pl_internal.referrals where child=p_child for update;
 if r.stage='cancelled' or auth.uid() in (p_child,s) then raise insufficient_privilege;end if;
 if p_action='approve' and r.stage in ('waiting','hold') then
 if not pl_internal.eligible(s) or not pl_internal.eligible(p_child) or not exists(
 select from public.profiles p join public.listings l on l.seller_id=p.id
 join auth.users u on u.id=p.id join auth.users a on a.id=s
 where p.id=p_child and lower(u.email)<>lower(a.email) and l.id=r.first_sale and l.status='published' and l.listing_kind='sale'
 and length(trim(l.title))>=4 and length(trim(l.description))>=10 and length(trim(l.city))>0
 and p.approval_status='approved' and p.email_verified is true and length(trim(p.display_name))>0 and length(trim(p.city))>0 and length(trim(p.phone))>=9
 and (p.account_type='particulier' or p.professional_paid_at is not null or p.is_ambassador)
 ) then raise exception 'Profil ou première vente à vérifier';end if;
 select count(slot)+1 into n from pl_internal.referrals where sponsor=s;
 if r.slot is null and n>5 then raise exception 'Limite de cinq atteinte';end if;
 update pl_internal.referrals set stage='valid',slot=coalesce(slot,n),earned=coalesce(earned,now()) where child=p_child;
 if r.earned is null then perform pl_internal.notice(s,'reward',p_child,null,'Vous avez gagné une remontée gratuite !','Parrainage validé. Retrouvez votre crédit dans Mes annonces.','mon-compte.html#annonces');end if;
 elsif p_action in ('hold','cancel') then
 update pl_internal.referrals set stage=case when p_action='cancel' then 'cancelled' else 'hold' end where child=p_child;
 else raise invalid_parameter_value;end if;
 insert into pl_internal.ref_audit values(p_child,auth.uid(),p_action,now(),r.first_sale);
end$$;
create function public.pl_credit(p_ad uuid) returns timestamptz language plpgsql security definer set search_path='' as $$
declare m uuid:=auth.uid();r uuid;expiry timestamptz;
begin
 if not pl_internal.eligible(m) or not exists(select from public.profiles where id=m and (account_type='particulier' or is_ambassador or professional_paid_at is not null)) then raise insufficient_privilege;end if;
 perform 1 from pl_internal.invites where sponsor=m for update;
 select child into strict r from pl_internal.referrals where sponsor=m and stage='valid' and used_at is null order by slot limit 1 for update;
 update public.listings set boosted_until=now()+interval '7 days' where id=p_ad and seller_id=m and status='published' and coalesce(boosted_until,'-infinity')<=now() returning boosted_until into expiry;
 if not found then raise exception 'Annonce indisponible ou déjà boostée';end if;
 update pl_internal.referrals set used_at=now(),used_on=p_ad where child=r;
 insert into pl_internal.ref_audit values(r,m,'use',now(),p_ad);
 return expiry;
end$$;
create function public.pl_sold(p_ad uuid,p_answer text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not pl_internal.eligible(auth.uid()) or p_answer is null then raise insufficient_privilege;end if;
 update public.listings set status='sold' where id=p_ad and seller_id=auth.uid() and status='published' and listing_kind='sale';
 if not found then raise insufficient_privilege;end if;
 insert into pl_internal.outcomes(ad,answer) values(p_ad,p_answer);
end$$;
create function pl_internal.sale_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='listings' then
 if exists(select from pl_internal.outcomes where ad=old.id) and new.status='published' then raise exception 'Vente terminée';end if;
 elsif new.listing_id is not null and not exists(select from public.listings where id=new.listing_id and status='published' and seller_id=new.seller_id for share) then raise exception 'Annonce indisponible';
 end if;return new;
end$$;
create trigger pl_final_sale before update of status on public.listings for each row execute function pl_internal.sale_guard();
create trigger pl_contactable before insert on public.pl_conversations for each row execute function pl_internal.sale_guard();
create function public.pl_closed(p_ad uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('category',category,'brand',brand,'city',city) from public.listings where id=p_ad and status='sold'
$$;
create function public.pl_ad_event(p_ad uuid,p_visitor uuid,p_action text) returns void language sql security definer set search_path='' as $$
 insert into pl_internal.ad_daily select l.id,a.day,a.visitor,p_action from public.listings l join pl_internal.audience a on a.visitor=p_visitor and a.day=pl_internal.today()
 where l.id=p_ad and l.status='published' and l.seller_id is distinct from auth.uid() and p_action in ('view','share') on conflict do nothing
$$;
create function public.pl_ad_report(p_ad uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('days',greatest(1,pl_internal.today()-(l.created_at at time zone 'Europe/Paris')::date+1),
 'photos',(select count(*) from public.listing_photos where listing_id=l.id),
 'favorites',(select count(*) from public.favorites where listing_id=l.id and user_id<>l.seller_id),
 'talks',(select count(*) from public.pl_conversations where listing_id=l.id and buyer_id<>l.seller_id and last_message_at is not null),
 'daily',(select jsonb_agg(x order by x.day) from (select day,count(*) filter(where action='view') views,count(*) filter(where action='share') shares from pl_internal.ad_daily where ad=l.id group by day)x),
 'promotions',(select jsonb_agg(t) from (select created_at as t from public.payments where listing_id=l.id and status='paid' and payment_type like '%boost%' union all select used_at from pl_internal.referrals where used_on=l.id) dates))
 from public.listings l where l.id=p_ad and l.seller_id=auth.uid() and public.pl_active()
$$;
create function public.pl_hub(p_action text default 'read',p_id uuid default null,p_data jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare m uuid:=auth.uid();l public.listings; v text[];info jsonb;
begin
 if not pl_internal.eligible(m) then raise insufficient_privilege;end if;
 if p_action='read' then
 insert into pl_internal.invites(sponsor) values(m) on conflict do nothing;
 for l in select a.* from public.listings a where seller_id=m and status='published' and listing_kind='sale' and created_at<now()-interval '30 days' order by created_at limit 5 loop
 perform pl_internal.notice(m,'old',l.id,l.id,'Votre appareil est-il toujours disponible ?',left(l.title,90),'mon-compte.html#annonces');
 end loop;
 elsif p_action='follow' and p_id<>m and pl_internal.eligible(p_id) and exists(select from public.listings where seller_id=p_id and status='published') and not exists(select from public.pl_blocks where (blocker_id,blocked_id) in ((m,p_id),(p_id,m))) then
 insert into pl_internal.subscriptions(member,seller) values(m,p_id) on conflict do nothing;
 elsif p_action='leave' then delete from pl_internal.subscriptions where member=m and seller=p_id;
 elsif p_action='alerts' then update pl_internal.subscriptions set alerts=(p_data->>'on')::boolean where member=m and seller=p_id;
 elsif p_action='readall' then update public.pl_notifications set read_at=now() where recipient_id=m and read_at is null;
 elsif p_action='prefs' then
 select array_agg(distinct e) into v from jsonb_array_elements_text(p_data) e where e in ('old','reward','seller','new','message_received','offer_received','favorite','draft');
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
end$$;
create function public.pl_store(p_seller uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select info from pl_internal.shop where seller=p_seller and public.pl_badges(array[seller])->>seller::text='pro' and pl_internal.eligible(seller)
$$;
create function pl_internal.optout() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind in ('message_received','offer_received','favorite') and exists(select from pl_internal.preferences where member=new.recipient_id and new.kind=any(muted)) then return null;end if;
 return new;
end$$;
create trigger pl_preferences before insert on public.pl_notifications for each row execute function pl_internal.optout();
create function pl_internal.device(s text) returns text language sql immutable set search_path='' as $$
 select coalesce(substring(t from '\m(lavelinge|sechelinge|lavevaisselle|grillepain|refrigerateur|congelateur|gaziniere|cuisiniere|airfryer|microondes?|four|aspirateur|fromagere|bouilloire|cafetiere|friteuse|mixeur|blender|hotte|plancha|raclette)\M'),split_part(trim(t),' ',1)) from (select regexp_replace(pl_internal.appliance(s),'micro +ondes?','microondes','g') t) x
$$;
create or replace function pl_internal.local_match() returns trigger language plpgsql security definer set search_path='' as $$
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
 coalesce(o.onsite,false) onsite,coalesce(o.mail,false) mail,a.title,a.price,a.city,d.km
 from public.listings w join public.listings a on w.category=a.category and w.seller_id<>a.seller_id
 left join pl_internal.member_options o on o.member=w.seller_id
 join pl_internal.localities u on u.city=lower(w.city) and u.cp=w.postal_code
 join pl_internal.localities b on b.city=lower(a.city) and b.cp=a.postal_code
 cross join lateral (select 6371*acos(least(1::float8,greatest(-1::float8,sin(radians(u.lat))*sin(radians(b.lat))+cos(radians(u.lat))*cos(radians(b.lat))*cos(radians(u.lon-b.lon))))) km)d
 where w.listing_kind='wanted' and a.listing_kind='sale' and w.status='published' and a.status='published'
 and a.id=case when new.listing_kind='sale' then new.id else a.id end and w.id=case when new.listing_kind='wanted' then new.id else w.id end and d.km<=coalesce(o.radius,30)
 and pl_internal.eligible(w.seller_id) and pl_internal.eligible(a.seller_id)
 and not exists(select from public.pl_blocks where (blocker_id,blocked_id) in ((w.seller_id,a.seller_id),(a.seller_id,w.seller_id)))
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
 if x.onsite then
 insert into public.pl_notifications(recipient_id,listing_id,kind,title,body,link) values(x.buyer,x.sale,'local_match','Nous avons trouvé ce que vous cherchez !',left(x.title,70)||' · '||x.price||' € · '||x.city||' · environ '||round(x.km)||' km','annonce.html?id='||x.sale);
 end if;
 perform pl_internal.notice(x.seller,'seller',x.wanted,x.wanted,'Un acheteur recherche un appareil similaire','Consultez la recherche dans votre secteur.','annonce.html?id='||x.wanted);
 end if;
 end loop;
 return new;
end$$;
create index if not exists pl_pair_category on public.listings(category,listing_kind) where status='published';
create function public.pl_market(p_visitor uuid,p_city text,p_cp text,p_category text,p_empty boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_empty is null or p_category is null or length(p_category)>50 or not exists(select from pl_internal.audience where visitor=p_visitor and day=pl_internal.today()) then return;end if;
 if not exists(select from pl_internal.localities where city=lower(p_city) and cp=p_cp) then return;end if;
 if p_category<>'' and not exists(select from public.listings where category=p_category and status='published') and p_category not in ('Froid','Lavage','Cuisson','Lave-vaisselle','Petit électroménager','Pièces détachées','Entretien') then return;end if;
 if (select count(*) from pl_internal.market_activity where day=pl_internal.today() and visitor=p_visitor)>=50 then return;end if;
 insert into pl_internal.market_activity(day,visitor,city,cp,category,empty) values(pl_internal.today(),p_visitor,lower(p_city),p_cp,p_category,p_empty) on conflict do nothing;
 delete from pl_internal.market_activity where day<pl_internal.today()-366;
end$$;
revoke all on function public.pl_market(uuid,text,text,text,boolean) from public;
grant execute on function public.pl_market(uuid,text,text,text,boolean) to anon,authenticated;
create function public.pl_business(p_from timestamptz,p_to timestamptz) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if public.is_admin() is not true or not public.pl_active() then raise insufficient_privilege;end if;
 if p_from is null or p_to is null or p_to<=p_from or p_to-p_from>interval '370 days' then raise invalid_parameter_value;end if;
 return jsonb_build_object(
 'searches',(select jsonb_agg(t) from (select left(cp,2) dept,city,category,count(distinct visitor) visitors,count(*) filter(where empty) n_empty,count(*) searches from pl_internal.market_activity where seen>=p_from and seen<p_to group by 1,2,3 order by 6 desc)t),
 'towns',(select jsonb_agg(t) from (select department,city,count(*) n from public.profiles where created_at>=p_from and created_at<p_to and nullif(trim(city),'') is not null group by 1,2 order by 3 desc)t),
 'registrations',(select count(*) from auth.users where created_at>=p_from and created_at<p_to and deleted_at is null),
 'daily',(select jsonb_agg(t) from (select (created_at at time zone 'Europe/Paris')::date as day,count(*) n from auth.users where created_at>=p_from and created_at<p_to and deleted_at is null group by 1 order by 1)t),
 'pro',(select count(*) from public.profiles where professional_paid_at>=p_from and professional_paid_at<p_to),
 'sales',(select count(*) from pl_internal.outcomes where answer='here' and at_time>=p_from and at_time<p_to),
 'elsewhere',(select count(*) from pl_internal.outcomes where answer='elsewhere' and at_time>=p_from and at_time<p_to),
 'revenue',(select sum(amount_cents) from public.payments where status='paid' and lower(currency)='eur' and created_at>=p_from and created_at<p_to),
 'payments',(select jsonb_agg(t) from (select payment_type,count(*) n from public.payments where status='paid' and created_at>=p_from and created_at<p_to group by 1)t),
 'areas',(select jsonb_agg(t) from (select department,city,category,count(*) filter(where listing_kind='wanted') wanted,count(*) filter(where listing_kind='sale') sold,count(*) filter(where listing_kind='sale' and status='published') available from public.listings where created_at>=p_from and created_at<p_to group by 1,2,3 order by 4 desc)t),
 'refs',(select jsonb_agg(t) from (select r.*,a.display_name referrer,b.display_name invited,count(r.slot) over(partition by sponsor) total,count(r.used_at) over(partition by sponsor) spent,count(*) filter(where r.stage='valid' and used_at is null) over(partition by sponsor) balance,coalesce(nullif(regexp_replace(a.phone,'[^0-9]','','g'),'')=regexp_replace(b.phone,'[^0-9]','','g'),false) suspicious from pl_internal.referrals r left join public.profiles a on a.id=r.sponsor left join public.profiles b on b.id=r.child)t where entered>=p_from and entered<p_to),
 'audit',(select jsonb_agg(t order by at_time desc) from pl_internal.ref_audit t where at_time>=p_from and at_time<p_to));
end$$;
revoke all on function pl_internal.eligible(uuid),pl_internal.attach_invite(),pl_internal.notice(uuid,text,uuid,uuid,text,text,text),pl_internal.sale_guard(),pl_internal.optout(),pl_internal.device(text),pl_internal.local_match() from public,anon,authenticated;
revoke all on function public.pl_hub(text,uuid,jsonb),public.pl_ad_report(uuid),public.pl_review_ref(uuid,text),public.pl_business(timestamptz,timestamptz),public.pl_sold(uuid,text),public.pl_credit(uuid),public.pl_closed(uuid),public.pl_store(uuid),public.pl_ad_event(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.pl_hub(text,uuid,jsonb),public.pl_ad_report(uuid),public.pl_review_ref(uuid,text),public.pl_business(timestamptz,timestamptz),public.pl_sold(uuid,text),public.pl_credit(uuid) to authenticated;
grant execute on function public.pl_closed(uuid),public.pl_store(uuid),public.pl_ad_event(uuid,uuid,text) to anon,authenticated;
commit;
