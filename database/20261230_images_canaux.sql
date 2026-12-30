alter table pl_internal.audience add column if not exists entry_channel text;
CREATE OR REPLACE FUNCTION public.pl_measure_v2(p_visitor uuid, p_event text, p_device text, p_source text, p_listing uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d date:=pl_internal.today(); kind text; origin text; seen_views int;
begin
 if p_visitor is null or p_event is null or p_event not in ('view','signup','publish') then return;end if;
 if p_event<>'view' then
   if p_event='publish' and (auth.uid() is null or not exists(
    select from public.listings where id=p_listing and seller_id=auth.uid() and status='published'
    and created_at>=now()-interval '10 minutes')) then return;end if;
   update pl_internal.audience set joined=joined or p_event='signup',posted=posted or p_event='publish'
    where day=d and visitor=p_visitor and classified and not (case when p_event='signup' then joined else posted end) returning entry_channel into origin;
   if found then
    insert into pl_internal.daily_segments as s(day,dimension,label,n) values(d,p_event,coalesce(origin,'unknown'),1) on conflict(day,dimension,label) do update set n=s.n+1;
   end if;
   return;
 end if;
 perform public.pl_visit(p_visitor,true);
 update pl_internal.audience set classified=true where day=d and visitor=p_visitor and not classified returning views into seen_views;
 if found then
   kind:=case when p_device in ('mobile','desktop','tablet') then p_device else 'unknown' end;
   origin:=case when seen_views>1 then 'unknown' when p_source in ('google','google_search','google_ads','facebook_ads','instagram_ads','bing_ads','paid','bing','facebook','instagram','tiktok','linkedin','email','qr','direct','other','internal','search') then p_source else 'unknown' end;
   update pl_internal.audience set entry_channel=origin where day=d and visitor=p_visitor;
   insert into pl_internal.daily_segments as s(day,dimension,label,n)
   values(d,'device',kind,1),(d,'source',origin,1)
   on conflict(day,dimension,label) do update set n=s.n+1;
 end if;
 if p_listing is not null and exists(select from public.listings where id=p_listing and status='published') then
   insert into pl_internal.daily_ads as a values(d,p_listing,1)
   on conflict(day,listing) do update set n=a.n+1;
 end if;
end $function$
;
-- Restoring the original: set storage_path=image_path only for these matched pairs.
update public.listing_photos p set storage_path=p.image_path||'.pl-full.webp'
where p.storage_path=p.image_path and exists(select from public.listings l where l.id=p.listing_id and l.status='published')
and exists(select from storage.objects where bucket_id='listing-photos' and name=p.image_path||'.pl-full.webp')
and exists(select from storage.objects where bucket_id='listing-photos' and name=p.image_path||'.pl-card.webp');
