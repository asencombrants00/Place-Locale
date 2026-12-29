begin;
create table pl_internal.member_bios(
 member uuid primary key references public.profiles(id) on delete cascade,
 bio text not null check(char_length(bio)<=50)
);
create table pl_internal.pickups(
 ad uuid primary key references public.listings(id) on delete cascade,
 buyer uuid not null references public.profiles(id) on delete cascade
);
create table pl_internal.rating_text(
 ad uuid primary key references pl_internal.ratings(ad) on delete cascade,
 body text not null check(length(body)<=500)
);
alter table pl_internal.member_bios enable row level security;
alter table pl_internal.pickups enable row level security;
alter table pl_internal.rating_text enable row level security;
revoke all on pl_internal.member_bios,pl_internal.pickups,pl_internal.rating_text from public,anon,authenticated;

create function public.pl_edit_self(info jsonb) returns void language plpgsql security definer set search_path='' as $$
declare m uuid:=auth.uid(); tel text:=trim(info->>'phone');
begin
 if not pl_internal.eligible(m) or not public.pl_active() then raise insufficient_privilege;end if;
 if (length(trim(info->>'display_name')) between 2 and 90 and length(info->>'bio')<=50
 and length(info->>'first_name')<=80 and length(info->>'last_name')<=80
 and length(info->>'city')<=90 and (tel='' or (tel ~ '^[+0-9 .-]{9,24}$' and length(regexp_replace(tel,'[^0-9]','','g'))>=9))) is not true then raise invalid_parameter_value;end if;
 update public.profiles set display_name=trim(info->>'display_name'),first_name=trim(info->>'first_name'),last_name=trim(info->>'last_name'),phone=tel,city=trim(info->>'city') where id=m;
 if not found then raise insufficient_privilege;end if;
 insert into pl_internal.member_bios values(m,trim(info->>'bio')) on conflict(member) do update set bio=excluded.bio;
end$$;

create function public.pl_find_handles(term text) returns table(id uuid,handle text,ads bigint)
language sql stable security definer set search_path='' as $$
 select o.member,o.handle::text,(select count(*) from public.listings where seller_id=o.member and status='published')
 from pl_internal.member_options o join public.profiles p on p.id=o.member
 where length(trim(term)) between 2 and 24 and strpos(lower(o.handle),lower(trim(term)))>0
 and pl_internal.eligible(o.member) and p.approval_status='approved'
 and not pl_internal.blocked(auth.uid(),o.member)
 order by (lower(o.handle)=lower(trim(term))) desc, strpos(lower(o.handle),lower(trim(term))),o.handle limit 30
$$;

create function public.pl_pickup_confirm(thread uuid) returns void language plpgsql security definer set search_path='' as $$
declare m uuid:=auth.uid(); c public.pl_conversations; s text;
begin
 select * into strict c from public.pl_conversations where id=thread and seller_id=m and buyer_id<>m;
 if not pl_internal.eligible(m) or not pl_internal.eligible(c.buyer_id) or pl_internal.blocked(m,c.buyer_id)
 or not exists(select from public.pl_messages where conversation_id=thread and sender_id=c.buyer_id) then raise insufficient_privilege;end if;
 select status into strict s from public.listings where id=c.listing_id and seller_id=m and listing_kind='sale' for update;
 if s='published' then perform public.pl_sold(c.listing_id,'here');
 elsif s<>'sold' or not exists(select from pl_internal.outcomes where ad=c.listing_id and answer='here') then raise insufficient_privilege;end if;
 if exists(select from pl_internal.ratings where ad=c.listing_id) then raise insufficient_privilege;end if;
 insert into pl_internal.pickups values(c.listing_id,c.buyer_id);
 insert into public.pl_notifications(recipient_id,listing_id,kind,title,body,link)
 values(c.buyer_id,c.listing_id,'listing_status','Votre échange en main propre','Si vous avez récupéré cet article, vous pouvez laisser un avis.','profil.html?id='||m::text||'#avis');
end$$;

CREATE OR REPLACE FUNCTION public.pl_reviews(p_seller uuid DEFAULT NULL::uuid, p_ad uuid DEFAULT NULL::uuid, p_stars integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m uuid:=auth.uid();todo jsonb;
begin
 if p_seller is not null then
 return (select jsonb_build_object('count',count(*),'average',round(avg(stars),1)) from pl_internal.ratings where seller=p_seller and stars is not null);
 end if;
 if not pl_internal.eligible(m) then raise insufficient_privilege;end if;
 select jsonb_agg(jsonb_build_object('id',a.ad,'title',l.title)) into todo from pl_internal.acceptances a
 join pl_internal.outcomes o on o.ad=a.ad and o.answer='here' and o.at_time>=a.accepted
 join public.listings l on l.id=a.ad and l.seller_id=a.seller and l.listing_kind='sale' and l.status='sold'
 where not exists(select from pl_internal.pickups p where p.ad=a.ad) and a.buyer=m and not pl_internal.blocked(m,a.seller) and not exists(select from pl_internal.ratings where ad=a.ad) and not exists(select from pl_internal.acceptances other where other.ad=a.ad and other.buyer<>m);
 if p_ad is not null then
 if (todo @> jsonb_build_array(jsonb_build_object('id',p_ad))) is not true then raise insufficient_privilege;end if;
 insert into pl_internal.ratings(ad,buyer,seller,stars) select p_ad,m,seller,p_stars from pl_internal.acceptances where ad=p_ad and buyer=m;
 return null;
 end if;
 return todo;
end$function$;

create function public.pl_member_page(target uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m uuid:=auth.uid(); pending jsonb;
begin
 if not pl_internal.eligible(target) or pl_internal.blocked(m,target) or not exists(select from public.profiles where id=target and (approval_status='approved' or id=m)) then return null;end if;
 if pl_internal.eligible(m) and m<>target then
 select jsonb_agg(jsonb_build_object('id',l.id,'title',l.title)) into pending from public.listings l
 where seller_id=target and status='sold' and not exists(select from pl_internal.ratings where ad=l.id)
 and (exists(select from pl_internal.pickups where ad=l.id and buyer=m) or
 public.pl_reviews() @> jsonb_build_array(jsonb_build_object('id',l.id)));
 end if;
 return jsonb_build_object('handle',(select handle from pl_internal.member_options where member=target),
 'bio',(select bio from pl_internal.member_bios where member=target),'pending',pending,
 'reviews',(select jsonb_agg(jsonb_build_object('stars',r.stars,'date',r.submitted,'body',t.body) order by r.submitted desc)
 from pl_internal.ratings r left join pl_internal.rating_text t on t.ad=r.ad where r.seller=target and r.stars is not null and t.ad is not null),
 'score',public.pl_reviews(target));
end$$;

create function public.pl_leave_rating(target uuid,item uuid,score integer,commentary text) returns void language plpgsql security definer set search_path='' as $$
declare m uuid:=auth.uid();
begin
 if not pl_internal.eligible(m) or m=target or score is null or score not between 1 and 5 or length(commentary)>500 then raise insufficient_privilege;end if;
 perform 1 from public.listings where id=item and seller_id=target and status='sold' for update;
 if not found or (public.pl_member_page(target)->'pending' @> jsonb_build_array(jsonb_build_object('id',item))) is not true then raise insufficient_privilege;end if;
 insert into pl_internal.ratings(ad,buyer,seller,stars) values(item,m,target,score);
 insert into pl_internal.rating_text values(item,trim(coalesce(commentary,'')));
end$$;

create function public.pl_flag_member(target uuid,reason_text text,explanation text) returns void language plpgsql security definer set search_path='' as $$
declare m uuid:=auth.uid(); h text;
begin
 if not pl_internal.eligible(m) or m=target or not pl_internal.eligible(target) or
 (length(trim(explanation)) between 10 and 1500 and reason_text in ('Arnaque','Harcèlement','Usurpation','Contenu inapproprié','Autre')) is not true then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(m::text,0));
 if (select count(*) from public.reports where reporter_id=m and created_at>now()-interval '1 hour')>=10 then raise exception 'limit';end if;
 if exists(select from public.reports where reporter_id=m and reported_user_id=target and listing_id is null and reason like 'Profil %' and status<>'closed') then raise exception 'already';end if;
 select handle into h from pl_internal.member_options where member=target;
 insert into public.reports(reporter_id,reported_user_id,reason,details) values(m,target,'Profil @'||coalesce(h,'membre')||' · '||reason_text,trim(explanation));
end$$;
revoke all on function public.pl_edit_self(jsonb) from public,anon,authenticated;
grant execute on function public.pl_edit_self(jsonb) to authenticated;
revoke all on function public.pl_find_handles(text) from public,anon,authenticated;
grant execute on function public.pl_find_handles(text) to anon,authenticated;
revoke all on function public.pl_pickup_confirm(uuid) from public,anon,authenticated;
grant execute on function public.pl_pickup_confirm(uuid) to authenticated;
revoke all on function public.pl_member_page(uuid) from public,anon,authenticated;
grant execute on function public.pl_member_page(uuid) to anon,authenticated;
revoke all on function public.pl_leave_rating(uuid,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.pl_leave_rating(uuid,uuid,integer,text) to authenticated;
revoke all on function public.pl_flag_member(uuid,text,text) from public,anon,authenticated;
grant execute on function public.pl_flag_member(uuid,text,text) to authenticated;
commit;