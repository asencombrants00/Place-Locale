-- PLACE LOCALE — migration cohérente annonces / messagerie / favoris
-- À exécuter dans Supabase SQL Editor après sauvegarde. Idempotente autant que possible.
-- Ne valide pas automatiquement les annonces, ne touche pas aux comptes ni aux paiements.
create extension if not exists pgcrypto;

create table if not exists public.pl_listings (
 id uuid primary key default gen_random_uuid(),
 seller_id uuid not null references auth.users(id) on delete cascade,
 title text not null,
 price numeric(10,2), photo_url text, category text, condition text,
 description text, city text, postal_code text, department text,
 phone text, phone_visible boolean not null default false,
 status text not null default 'published' check(status in ('draft','published','sold','removed')),
 created_at timestamptz not null default now()
);
alter table public.pl_listings add column if not exists price numeric(10,2);
alter table public.pl_listings add column if not exists photo_url text;
alter table public.pl_listings add column if not exists category text;
alter table public.pl_listings add column if not exists condition text;
alter table public.pl_listings add column if not exists description text;
alter table public.pl_listings add column if not exists city text;
alter table public.pl_listings add column if not exists postal_code text;
alter table public.pl_listings add column if not exists department text;

create table if not exists public.pl_user_blocks (
 blocker_id uuid not null references auth.users(id) on delete cascade,
 blocked_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(blocker_id,blocked_id), check(blocker_id<>blocked_id)
);
create table if not exists public.pl_conversations (
 id uuid primary key default gen_random_uuid(), listing_id uuid not null references public.pl_listings(id) on delete cascade,
 listing_title text not null, buyer_id uuid not null references auth.users(id) on delete cascade,
 seller_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(listing_id,buyer_id), check(buyer_id<>seller_id)
);
alter table public.pl_conversations add column if not exists buyer_last_read_at timestamptz;
alter table public.pl_conversations add column if not exists seller_last_read_at timestamptz;
alter table public.pl_conversations add column if not exists last_message text;
alter table public.pl_conversations add column if not exists last_message_at timestamptz;
create table if not exists public.pl_messages (
 id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.pl_conversations(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 2000),
 message_type text not null default 'message' check(message_type in ('message','offer','system')),
 offer_amount numeric(10,2), created_at timestamptz not null default now(),
 check((message_type='offer' and offer_amount>0) or message_type<>'offer')
);
alter table public.pl_messages add column if not exists content text;
alter table public.pl_messages add column if not exists offer_status text;
alter table public.pl_messages add column if not exists offer_amount numeric(10,2);
create index if not exists pl_messages_conversation_created_idx on public.pl_messages(conversation_id,created_at);
create index if not exists pl_conversations_buyer_updated_idx on public.pl_conversations(buyer_id,updated_at desc);
create index if not exists pl_conversations_seller_updated_idx on public.pl_conversations(seller_id,updated_at desc);

create or replace function public.pl_users_blocked(a uuid,b uuid) returns boolean
language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.pl_user_blocks where (blocker_id=a and blocked_id=b) or (blocker_id=b and blocked_id=a)); $$;

alter table public.pl_listings enable row level security;
alter table public.pl_user_blocks enable row level security;
alter table public.pl_conversations enable row level security;
alter table public.pl_messages enable row level security;
revoke all on public.pl_listings from anon,authenticated;
grant select(id,seller_id,title,price,photo_url,category,condition,description,city,postal_code,department,phone_visible,status,created_at) on public.pl_listings to anon,authenticated;
grant insert(id,seller_id,title,price,photo_url,category,condition,description,city,postal_code,department,phone,phone_visible,status) on public.pl_listings to authenticated;
grant update(title,price,photo_url,category,condition,description,city,postal_code,department,phone,phone_visible,status) on public.pl_listings to authenticated;
drop policy if exists pl_listings_public_read on public.pl_listings;
create policy pl_listings_public_read on public.pl_listings for select using(status='published');
drop policy if exists pl_listings_owner_insert on public.pl_listings;
create policy pl_listings_owner_insert on public.pl_listings for insert with check(auth.uid()=seller_id);
drop policy if exists pl_listings_owner_update on public.pl_listings;
create policy pl_listings_owner_update on public.pl_listings for update using(auth.uid()=seller_id) with check(auth.uid()=seller_id);
drop policy if exists pl_blocks_read_own on public.pl_user_blocks;
create policy pl_blocks_read_own on public.pl_user_blocks for select using(auth.uid()=blocker_id or auth.uid()=blocked_id);
drop policy if exists pl_blocks_insert_own on public.pl_user_blocks;
create policy pl_blocks_insert_own on public.pl_user_blocks for insert with check(auth.uid()=blocker_id and auth.uid()<>blocked_id);
drop policy if exists pl_blocks_delete_own on public.pl_user_blocks;
create policy pl_blocks_delete_own on public.pl_user_blocks for delete using(auth.uid()=blocker_id);
drop policy if exists pl_conversations_participant_read on public.pl_conversations;
create policy pl_conversations_participant_read on public.pl_conversations for select using(auth.uid()=buyer_id or auth.uid()=seller_id);
drop policy if exists pl_messages_participant_read on public.pl_messages;
create policy pl_messages_participant_read on public.pl_messages for select using(exists(select 1 from public.pl_conversations c where c.id=conversation_id and (auth.uid()=c.buyer_id or auth.uid()=c.seller_id)));
revoke all on public.pl_conversations,public.pl_messages,public.pl_user_blocks from anon,authenticated;
grant select on public.pl_conversations,public.pl_messages,public.pl_user_blocks to authenticated;

create or replace function public.pl_start_conversation(p_listing_id uuid) returns uuid
language plpgsql security definer set search_path=public
as $$ declare l public.pl_listings%rowtype; cid uuid; begin
 if auth.uid() is null then raise exception 'Connexion requise'; end if;
 select * into l from public.pl_listings where id=p_listing_id and status='published';
 if not found then raise exception 'Annonce indisponible'; end if;
 if l.seller_id=auth.uid() then raise exception 'Vous ne pouvez pas contacter votre propre annonce'; end if;
 if public.pl_users_blocked(auth.uid(),l.seller_id) then raise exception 'Cette conversation est bloquée'; end if;
 insert into public.pl_conversations(listing_id,listing_title,buyer_id,seller_id) values(l.id,l.title,auth.uid(),l.seller_id)
 on conflict(listing_id,buyer_id) do update set updated_at=now() returning id into cid; return cid;
end; $$;

create or replace function public.pl_send_message(p_conversation_id uuid,p_body text) returns uuid
language plpgsql security definer set search_path=public
as $$ declare c public.pl_conversations%rowtype; mid uuid; v_body text:=trim(coalesce(p_body,'')); begin
 if auth.uid() is null then raise exception 'Connexion requise'; end if;
 select * into c from public.pl_conversations where id=p_conversation_id and (buyer_id=auth.uid() or seller_id=auth.uid());
 if not found then raise exception 'Conversation introuvable'; end if;
 if public.pl_users_blocked(c.buyer_id,c.seller_id) then raise exception 'Conversation bloquée'; end if;
 if char_length(v_body) not between 1 and 2000 then raise exception 'Message invalide'; end if;
 insert into public.pl_messages(conversation_id,sender_id,body,content) values(c.id,auth.uid(),v_body,v_body) returning id into mid;
 update public.pl_conversations set updated_at=now(),last_message=v_body,last_message_at=now() where id=c.id; return mid;
end; $$;

drop function if exists public.pl_send_offer(numeric,uuid,text);
create or replace function public.pl_send_offer(p_conversation_id uuid,p_amount numeric,p_message text default 'Je vous fais cette offre.') returns uuid
language plpgsql security definer set search_path=public
as $$ declare c public.pl_conversations%rowtype; mid uuid; v_text text; begin
 if auth.uid() is null then raise exception 'Connexion requise'; end if;
 select * into c from public.pl_conversations where id=p_conversation_id and (buyer_id=auth.uid() or seller_id=auth.uid());
 if not found then raise exception 'Conversation introuvable'; end if;
 if public.pl_users_blocked(c.buyer_id,c.seller_id) then raise exception 'Conversation bloquée'; end if;
 if p_amount is null or p_amount<=0 then raise exception 'Montant invalide'; end if;
 v_text:=left(coalesce(nullif(trim(p_message),''),'Je vous fais cette offre.'),2000);
 insert into public.pl_messages(conversation_id,sender_id,body,content,message_type,offer_amount,offer_status)
 values(c.id,auth.uid(),v_text,v_text,'offer',p_amount,'pending') returning id into mid;
 update public.pl_conversations set updated_at=now(),last_message=v_text,last_message_at=now() where id=c.id; return mid;
end; $$;

create or replace function public.pl_mark_conversation_read(p_conversation_id uuid) returns void
language plpgsql security definer set search_path=public as $$ declare v_user uuid:=auth.uid(); begin
 if v_user is null then raise exception 'Vous devez être connecté.'; end if;
 update public.pl_conversations set buyer_last_read_at=case when buyer_id=v_user then now() else buyer_last_read_at end,
 seller_last_read_at=case when seller_id=v_user then now() else seller_last_read_at end
 where id=p_conversation_id and (buyer_id=v_user or seller_id=v_user);
 if not found then raise exception 'Conversation introuvable.'; end if;
end; $$;

create or replace function public.pl_respond_to_offer(p_message_id uuid,p_status text) returns void
language plpgsql security definer set search_path=public as $$ declare v_user uuid:=auth.uid(); begin
 if v_user is null then raise exception 'Vous devez être connecté.'; end if;
 if p_status not in ('accepted','rejected') then raise exception 'Réponse invalide.'; end if;
 update public.pl_messages m set offer_status=p_status from public.pl_conversations c
 where m.id=p_message_id and c.id=m.conversation_id and (c.buyer_id=v_user or c.seller_id=v_user)
 and m.sender_id<>v_user and m.offer_amount is not null and coalesce(m.offer_status,'pending')='pending';
 if not found then raise exception 'Offre introuvable ou déjà traitée.'; end if;
end; $$;

create or replace function public.pl_block_user(p_user_id uuid) returns void
language plpgsql security definer set search_path=public as $$ begin
 if auth.uid() is null or p_user_id is null or p_user_id=auth.uid() then raise exception 'Utilisateur invalide'; end if;
 insert into public.pl_user_blocks(blocker_id,blocked_id) values(auth.uid(),p_user_id) on conflict do nothing;
end; $$;
create or replace function public.pl_unblock_user(p_user_id uuid) returns void
language plpgsql security definer set search_path=public as $$ begin delete from public.pl_user_blocks where blocker_id=auth.uid() and blocked_id=p_user_id; end; $$;
create or replace function public.pl_get_listing_phone(p_listing_id uuid) returns text
language plpgsql stable security definer set search_path=public as $$ declare l public.pl_listings%rowtype; begin
 select * into l from public.pl_listings where id=p_listing_id and status='published';
 if not found or not l.phone_visible or l.phone is null then return null; end if;
 if auth.uid() is not null and public.pl_users_blocked(auth.uid(),l.seller_id) then return null; end if;
 return l.phone; end; $$;

create table if not exists public.pl_reports(
 id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.pl_conversations(id) on delete cascade,
 reporter_id uuid not null references auth.users(id) on delete cascade, reported_user_id uuid not null references auth.users(id) on delete cascade,
 reason text not null, details text, created_at timestamptz not null default now(), status text not null default 'open'
);
alter table public.pl_reports enable row level security;
drop policy if exists pl_reports_read_own on public.pl_reports;
create policy pl_reports_read_own on public.pl_reports for select to authenticated using(reporter_id=auth.uid());
grant select on public.pl_reports to authenticated;
create or replace function public.pl_report_user(p_conversation_id uuid,p_reason text,p_details text default null) returns uuid
language plpgsql security definer set search_path=public as $$ declare v_user uuid:=auth.uid(); v_target uuid; v_id uuid; begin
 if v_user is null then raise exception 'Vous devez être connecté.'; end if;
 if coalesce(trim(p_reason),'')='' then raise exception 'Choisissez un motif.'; end if;
 select case when buyer_id=v_user then seller_id else buyer_id end into v_target from public.pl_conversations
 where id=p_conversation_id and (buyer_id=v_user or seller_id=v_user);
 if v_target is null then raise exception 'Conversation introuvable.'; end if;
 insert into public.pl_reports(conversation_id,reporter_id,reported_user_id,reason,details)
 values(p_conversation_id,v_user,v_target,trim(p_reason),nullif(trim(p_details),'')) returning id into v_id; return v_id;
end; $$;

create or replace function public.pl_public_profile(p_user_id uuid)
returns table(display_name text,city text)
language sql stable security definer set search_path=public as $$
 select coalesce(nullif(p.display_name,''),nullif(p.name,''),'Membre Place Locale')::text,
        coalesce(p.city,'')::text
 from public.profiles p where p.id=p_user_id limit 1;
$$;
grant execute on function public.pl_public_profile(uuid) to anon,authenticated;

-- Favoris : politiques par utilisateur et unicité (ne modifie aucun favori existant).
create table if not exists public.favorites(
 user_id uuid not null references auth.users(id) on delete cascade,
 listing_id uuid not null references public.listings(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(user_id,listing_id)
);
grant usage on schema public to authenticated;
grant select,insert,delete on table public.favorites to authenticated;
create unique index if not exists favorites_user_listing_unique on public.favorites(user_id,listing_id);
alter table public.favorites enable row level security;
drop policy if exists pl_favorites_select_own on public.favorites;
create policy pl_favorites_select_own on public.favorites for select to authenticated using(user_id=auth.uid());
drop policy if exists pl_favorites_insert_own on public.favorites;
create policy pl_favorites_insert_own on public.favorites for insert to authenticated with check(user_id=auth.uid());
drop policy if exists pl_favorites_delete_own on public.favorites;
create policy pl_favorites_delete_own on public.favorites for delete to authenticated using(user_id=auth.uid());

revoke all on function public.pl_start_conversation(uuid),public.pl_block_user(uuid),public.pl_unblock_user(uuid) from public;
revoke all on function public.pl_send_message(uuid,text),public.pl_send_offer(uuid,numeric,text),public.pl_mark_conversation_read(uuid),public.pl_respond_to_offer(uuid,text),public.pl_report_user(uuid,text,text) from public;
revoke all on function public.pl_get_listing_phone(uuid) from public;
grant execute on function public.pl_start_conversation(uuid),public.pl_block_user(uuid),public.pl_unblock_user(uuid) to authenticated;
grant execute on function public.pl_send_message(uuid,text),public.pl_send_offer(uuid,numeric,text),public.pl_mark_conversation_read(uuid),public.pl_respond_to_offer(uuid,text),public.pl_report_user(uuid,text,text) to authenticated;
grant execute on function public.pl_get_listing_phone(uuid) to anon,authenticated;
notify pgrst,'reload schema';
