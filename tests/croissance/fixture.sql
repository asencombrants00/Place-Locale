create role authenticated;create role anon;create schema auth;create schema pl_internal;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb,is_anonymous boolean,deleted_at timestamptz,banned_until timestamptz,created_at timestamptz default now());
create table pl_internal.audience(day date,issue_flags text[],posted boolean,joined boolean,classified boolean,seen timestamp with time zone,views integer,visitor uuid);
create table pl_internal.localities(lat double precision,lon double precision,cp text,city text);
create table pl_internal.matches(member uuid,delivery_key uuid,reserved timestamp with time zone,mail boolean,created_at timestamp with time zone,wanted uuid,sale uuid,primary key(member,sale));
create table pl_internal.member_options(member uuid,legacy_shared_handle boolean,agreed_at timestamp with time zone,mail boolean,onsite boolean,radius integer,changed timestamp with time zone,handle text);
create table public.favorites(listing_id uuid,created_at timestamp with time zone,user_id uuid);
create table public.listing_photos(listing_id uuid,storage_path text,sort_order integer,position smallint,image_path text,id uuid);
create table public.listings(condition text,id uuid,seller_id uuid,title text,description text,price numeric,category text,city text,postal_code text,phone_hidden boolean,status text,created_at timestamp with time zone,brand text,department text,hide_phone boolean,is_pro boolean,phone text,state text,boosted_until timestamp with time zone,listing_kind text,urgent_until timestamp with time zone,capacity_kg numeric,width_cm numeric,depth_cm numeric,height_cm numeric,energy_class text,local_delivery boolean,installation boolean,primary key(id));
create table public.payments(id uuid,created_at timestamp with time zone,status text,provider_reference text,currency text,amount_cents integer,payment_type text,listing_id uuid,user_id uuid);
create table public.pl_blocks(blocked_id uuid,id uuid,created_at timestamp with time zone,blocker_id uuid);
create table public.pl_conversations(seller_hidden_at timestamp with time zone,id uuid,buyer_hidden_at timestamp with time zone,seller_archived_at timestamp with time zone,buyer_archived_at timestamp with time zone,seller_last_read_at timestamp with time zone,buyer_last_read_at timestamp with time zone,last_message_at timestamp with time zone,last_message text,listing_title text,updated_at timestamp with time zone,created_at timestamp with time zone,seller_id uuid,buyer_id uuid,listing_id uuid);
create table public.pl_messages(content text,sender_id uuid,conversation_id uuid,id uuid,offer_amount numeric,offer_status text,body text,created_at timestamp with time zone,message_type text);
create table public.pl_notifications(actor_id uuid,created_at timestamp with time zone,recipient_id uuid,link text,body text,title text,read_at timestamp with time zone,kind text,id uuid,conversation_id uuid,listing_id uuid);
create table public.profiles(first_name text,id uuid,approval_status text,email_verified boolean,professional_paid_at timestamp with time zone,created_at timestamp with time zone,updated_at timestamp with time zone,city text,postal_code text,department text,is_ambassador boolean,siret character,account_type text,phone_hidden boolean,phone text,display_name text,last_name text,email text);
create function auth.uid() returns uuid language sql as $$select current_setting('pl.id')::uuid$$;
create function public.is_admin() returns boolean language sql as $$select current_setting('pl.admin')::boolean$$;
create function public.pl_badges(uuid[]) returns jsonb language sql as $$select '{}'::jsonb$$;
create function pl_internal.today() returns date language sql as $$select current_date$$;
CREATE OR REPLACE FUNCTION public.pl_guard_listing_boost()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_user not in ('service_role','postgres','supabase_admin') then
    if (tg_op='INSERT' and new.boosted_until is not null)
       or (tg_op='UPDATE' and new.boosted_until is distinct from old.boosted_until) then
      raise exception 'La durée du boost est gérée par le service de paiement.' using errcode='42501';
    end if;
  end if;
  return new;
end $function$
;
create trigger guard before update on public.listings for each row execute function public.pl_guard_listing_boost();
CREATE OR REPLACE FUNCTION pl_internal.local_match()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare x record;
begin
 if new.status<>'published' or new.listing_kind<>'sale' or (tg_op='UPDATE' and old.status='published') then return new;end if;
 for x in
  select distinct on (o.member) o.member,o.onsite,o.mail,w.id wanted
  from public.listings w join pl_internal.member_options o on o.member=w.seller_id
   join auth.users u on u.id=o.member
   join pl_internal.localities a on a.city=lower(w.city) and a.cp=w.postal_code
   join pl_internal.localities b on b.city=lower(new.city) and b.cp=new.postal_code
  where w.listing_kind='wanted' and w.status='published' and w.seller_id<>new.seller_id and (o.onsite or o.mail)
   and u.deleted_at is null and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
   and w.category=new.category and (w.price<=0 or new.price<=w.price)
   and (w.capacity_kg is null or new.capacity_kg>=w.capacity_kg)
   and (w.width_cm is null or new.width_cm<=w.width_cm) and (w.depth_cm is null or new.depth_cm<=w.depth_cm)
   and (w.height_cm is null or new.height_cm<=w.height_cm) and (w.energy_class is null or w.energy_class=new.energy_class)
   and (not w.local_delivery or new.local_delivery) and (not w.installation or new.installation)
   and (lower(trim(w.brand)) in ('','toutes marques','toute marque','indifférent','tous','peu importe','toutes','sans préférence') or lower(trim(w.brand))=lower(trim(new.brand)))
   and (select exists(select from regexp_split_to_table(pl_internal.appliance(w.title),' +') as k(token)
     where k.token ~ '^[a-z]{4,}$' and k.token=any(regexp_split_to_array(pl_internal.appliance(new.title),' +'))))
   and 6371*acos(least(1::float8,greatest(-1::float8,sin(radians(a.lat))*sin(radians(b.lat))+cos(radians(a.lat))*cos(radians(b.lat))*cos(radians(a.lon-b.lon)))))<=o.radius
  order by o.member,w.created_at desc
 loop
   insert into pl_internal.matches(member,sale,wanted,mail) values(x.member,new.id,x.wanted,x.mail) on conflict do nothing;
   if found and x.onsite then
    insert into public.pl_notifications(recipient_id,listing_id,kind,title,body,link)
    values(x.member,new.id,'local_match','Une annonce près de chez vous',left(new.title,70)||' · '||new.city||' · '||new.price||' €','annonce.html?id='||new.id);
   end if;
 end loop;
 return new;
end $function$
;
create trigger pl_match_new after insert or update of status on public.listings for each row execute function pl_internal.local_match();
create function public.pl_active() returns boolean language sql as $$select true$$;
create function pl_internal.appliance(s text) returns text language sql immutable set search_path='' as $$
select trim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
translate(lower(s),'àâäéèêëîïôöùûüç','aaaeeeeiioouuuc'),
'(machine[ -]+a[ -]+laver|lave[ -]*linge)','lavelinge','g'),
'(frigo|refrigerateur)','refrigerateur','g'),'(air[ -]*fryer|friteuse[ -]+(a[ -]+air|sans[ -]+huile))','airfryer','g'),
'(seche|lave|grille)[ -]+(linge|vaisselle|pain)','\1\2','g'),'[^a-z0-9]+',' ','g'),
'\m(je|un|une|le|la|de|du|a|et|pour|mon|ma|en|sur|des|avec|les|recherche|cherche|vends|vente|occasion|petit|petite|grand|grande|etat|bon|tres|neuf|neuve|electromenager|blanc|noir|proche|budget|urgent|pas|cher|machine|appareil|bosch|samsung|whirlpool|philips|moulinex)\M',' ','g'))
$$;

create table pl_internal.saved_sent(member uuid,sale uuid,job uuid);
