create schema if not exists pl_desk;
revoke all on schema pl_desk from public,anon,authenticated;
create table pl_desk.cases(
 id uuid primary key default gen_random_uuid(), created timestamptz not null default now(),
 member_id uuid references auth.users on delete cascade, kind text not null, reason text not null,
 message text, claimed text, draft jsonb, listing_id uuid references public.listings on delete cascade,
 closed boolean not null default false, reply text, answered timestamptz, reviewer uuid,
 unique(listing_id,kind)
);
create unique index desk_name on pl_desk.cases(member_id) where kind='pseudo';
create index desk_dates on pl_desk.cases(created desc);
alter table pl_desk.cases enable row level security;

create function public.pl_help_send(topic text, note text, preview jsonb default null, previous uuid default null, subject text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); d jsonb; ticket uuid;
begin
 if topic is null or topic !~ '^[a-z_0-9:.-]{1,90}$' or length(note)>1200 or pg_column_size(preview)>30000 then raise exception 'invalid'; end if;
 if nullif(trim(note),'') is null and (u is null or split_part(topic,':',1) not in ('publish','upload','payment')) then raise exception 'message required'; end if;
 perform pg_advisory_xact_lock(hashtext(coalesce(u::text,'guest_help')));
 if previous is not null and u is not null and nullif(trim(note),'') is not null then
 update pl_desk.cases set message=trim(note),claimed=nullif(left(trim(subject),80),''),closed=false where id=previous and member_id=u and kind='aide' and message is null and reason=topic;
 if found then return previous; end if;
 end if;
 if (select count(*) from pl_desk.cases where member_id is not distinct from u and created>now()-interval '10 minutes' and kind='aide') >= (case when u is null then 30 else 12 end) then raise exception 'limited'; end if;
 if u is not null and split_part(topic,':',1) in ('publish','upload') and jsonb_typeof(preview)='object' then
 select jsonb_object_agg(key,left(value,case when key='description' then 5000 else 120 end)) into d
 from jsonb_each_text(preview) where key in ('title','description','category','price','state','city','brand','listing_kind','field');
 end if;
 delete from pl_desk.cases where kind='aide' and created<now()-interval '60 days';
 insert into pl_desk.cases(member_id,kind,reason,message,claimed,draft) values(u,'aide',topic,nullif(trim(note),''),nullif(left(trim(subject),80),''),d) returning id into ticket;
 return ticket;
end $$;

create function pl_desk.detect(k text, raw_text text) returns text language plpgsql immutable set search_path='' as $$
declare s text:=lower(coalesce(raw_text,'')); flat text;
begin
 s:=translate(s,'àâäéèêëîïôöùûüç','aaaeeeeiioouuuc');
 flat:=regexp_replace(translate(s,'01345@','oieasa'),'[^a-z]','','g');
 if flat ~ '(filsdepute|nique(tamere|samere)|encule|connard|connasse|salope|grossetapette)' or s ~ '\m(pute|fdp|ntm|pd)\M' then return 'Insulte possible'; end if;
 if k='pseudo' then
 if flat ~ '(supportplacelocal|adminplacelocal|placelocalofficiel|serviceclientplacelocal)' then return 'Imitation possible du site'; end if;
 if raw_text ~* '(https?://|www\.|t\.me/|[0-9]{9,})' or raw_text ~ '(.)\1{6,}' or raw_text ~ U&'[[:cntrl:]\200B-\200F\202A-\202E]' then return 'Pseudo inhabituel ou coordonnées'; end if;
 else
 if s ~ '(transcash|neosurf|paysafecard|western union|mandat cash|paypal entre (proches|amis)|carte cadeau|coupon pcs)' then return 'Paiement à risque'; end if;
 if s ~ '(bit\.ly/|tinyurl\.com/|t\.me/|wa\.me/|t[eé]l[eé]gram|whatsapp)' or (s ~ '(acompte|avance|r[eé]servation|virement)' and s ~ '(avant|obligatoire|https?://)') then return 'Contact externe ou avance à vérifier'; end if;
 if s ~ '(code (sms|de validation)|identifiants bancaires|mot de passe bancaire)' then return 'Demande de données sensibles'; end if;
 end if;
 return null;
end $$;

create function pl_desk.scan(k text,u uuid,l uuid,txt text) returns void language plpgsql set search_path='' as $$
declare why text:=pl_desk.detect(k,txt);
begin
 if u is null then return; end if;
 if why is null then
 delete from pl_desk.cases where kind=k and ((k='pseudo' and member_id=u) or listing_id=l);
 elsif k='pseudo' then
 insert into pl_desk.cases(kind,member_id,reason) values(k,u,why)
 on conflict(member_id) where kind='pseudo' do update set reason=excluded.reason,created=now(),closed=false,reviewer=null;
 else
 insert into pl_desk.cases(kind,member_id,listing_id,reason) values(k,u,l,why)
 on conflict(listing_id,kind) do update set member_id=u,reason=excluded.reason,created=now(),closed=false,reviewer=null;
 end if;
end $$;
create function pl_desk.watch() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='profiles' then
 if tg_op='INSERT' or new.display_name is distinct from old.display_name then perform pl_desk.scan('pseudo',new.id,null,new.display_name); end if;
 else
 if tg_op='INSERT' or (new.title,new.description,new.brand,new.seller_id) is distinct from (old.title,old.description,old.brand,old.seller_id) then
 perform pl_desk.scan('annonce',new.seller_id,new.id,concat_ws(' ',new.title,new.brand,new.description)); end if;
 end if;
 return new;
end $$;
create trigger desk_profile after insert or update of display_name on public.profiles for each row execute function pl_desk.watch();
create trigger desk_ad after insert or update of title,description,brand,seller_id on public.listings for each row execute function pl_desk.watch();
do $$ declare r record; begin
 for r in select * from public.profiles loop perform pl_desk.scan('pseudo',r.id,null,r.display_name); end loop;
 for r in select * from public.listings loop perform pl_desk.scan('annonce',r.seller_id,r.id,concat_ws(' ',r.title,r.brand,r.description)); end loop;
end $$;

create function public.pl_help_list(done boolean default false, skip_rows int default 0)
returns setof jsonb language plpgsql security definer set search_path='' as $$
begin
 if public.is_admin() is not true then raise exception 'admin'; end if;
 return query select to_jsonb(c)||jsonb_build_object('name',p.display_name,'title',l.title,'description',l.description,'brand',l.brand,'status',l.status)
 from pl_desk.cases c left join public.profiles p on p.id=c.member_id left join public.listings l on l.id=c.listing_id
 where (c.kind<>'aide' or c.created>now()-interval '60 days') and c.closed=done order by c.created desc,c.id limit 31 offset greatest(0,skip_rows);
end $$;
create function public.pl_help_act(ticket uuid,stamp timestamptz,op text,answer text default null)
returns void language plpgsql security definer set search_path='' as $$
declare c pl_desk.cases;
begin
 if public.is_admin() is not true then raise exception 'admin'; end if;
 select * into strict c from pl_desk.cases where id=ticket and created=stamp for update;
 if op='reply' and c.member_id is not null and c.kind='aide' and c.answered is null and length(trim(answer)) between 1 and 900 then
 insert into public.pl_notifications(id,recipient_id,kind,title,body,link,created_at) values(gen_random_uuid(),c.member_id,'report_update','Réponse de Place Local',trim(answer),'/mon-compte.html',now());
 update pl_desk.cases set reply=trim(answer),answered=now(),reviewer=auth.uid() where id=ticket;
 elsif op='hold' and c.kind='annonce' then
 update public.listings set status='pending' where id=c.listing_id and status='published';
 if not found then raise exception 'stale'; end if;
 update pl_desk.cases set reviewer=auth.uid() where id=ticket;
 elsif op in ('close','reopen') then update pl_desk.cases set closed=(op='close'),reviewer=auth.uid() where id=ticket;
 else raise exception 'invalid'; end if;
end $$;
revoke all on function public.pl_help_send(text,text,jsonb,uuid,text),public.pl_help_list(boolean,int),public.pl_help_act(uuid,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.pl_help_send(text,text,jsonb,uuid,text) to anon,authenticated;
grant execute on function public.pl_help_list(boolean,int),public.pl_help_act(uuid,timestamptz,text,text) to authenticated;
