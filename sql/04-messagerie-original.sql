-- PLACE LOCALE — extensions de messagerie (à exécuter dans Supabase SQL Editor)
-- Compatible avec les tables pl_conversations et pl_messages déjà créées.

alter table public.pl_conversations add column if not exists buyer_last_read_at timestamptz;
alter table public.pl_conversations add column if not exists seller_last_read_at timestamptz;
alter table public.pl_messages add column if not exists body text;
alter table public.pl_messages add column if not exists content text;
alter table public.pl_messages add column if not exists offer_amount numeric(10,2);
alter table public.pl_messages add column if not exists offer_status text;

-- Synchronise les deux noms de texte déjà utilisés par les différentes versions du site.
create or replace function public.pl_sync_message_text()
returns trigger language plpgsql set search_path=public as $$
begin
  if new.body is null or new.body='' then new.body:=new.content; end if;
  if new.content is null or new.content='' then new.content:=new.body; end if;
  return new;
end; $$;
drop trigger if exists pl_sync_message_text_trigger on public.pl_messages;
create trigger pl_sync_message_text_trigger before insert or update on public.pl_messages
for each row execute function public.pl_sync_message_text();

-- Marquer une conversation comme lue sans donner de droits d'écriture directs au navigateur.
create or replace function public.pl_mark_conversation_read(p_conversation_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid();
begin
 if v_user is null then raise exception 'Vous devez être connecté.'; end if;
 update public.pl_conversations set
   buyer_last_read_at=case when buyer_id=v_user then now() else buyer_last_read_at end,
   seller_last_read_at=case when seller_id=v_user then now() else seller_last_read_at end
 where id=p_conversation_id and (buyer_id=v_user or seller_id=v_user);
 if not found then raise exception 'Conversation introuvable.'; end if;
end; $$;
grant execute on function public.pl_mark_conversation_read(uuid) to authenticated;

-- Enregistrer une offre. Le montant apparaît dans le corps du message ET dans offer_amount.
create or replace function public.pl_send_offer(p_amount numeric,p_conversation_id uuid,p_message text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); v_id uuid; v_text text;
begin
 if v_user is null then raise exception 'Vous devez être connecté.'; end if;
 if p_amount is null or p_amount<=0 then raise exception 'Montant invalide.'; end if;
 if not exists(select 1 from public.pl_conversations where id=p_conversation_id and (buyer_id=v_user or seller_id=v_user)) then raise exception 'Conversation introuvable ou accès refusé.'; end if;
 v_text:='Je vous fais cette offre : '||replace(to_char(p_amount,'FM999999990.00'),'.',',')||' €';
 if coalesce(trim(p_message),'')<>'' and trim(p_message)<>'Je vous fais cette offre.' then v_text:=v_text||' — '||trim(p_message); end if;
 insert into public.pl_messages(conversation_id,sender_id,body,content,offer_amount,offer_status)
 values(p_conversation_id,v_user,v_text,v_text,p_amount,'pending') returning id into v_id;
 update public.pl_conversations set last_message=v_text,last_message_at=now(),updated_at=now() where id=p_conversation_id;
 return v_id;
end; $$;
grant execute on function public.pl_send_offer(numeric,uuid,text) to authenticated;

-- Accepter ou refuser uniquement une offre envoyée par l'autre membre.
create or replace function public.pl_respond_to_offer(p_message_id uuid,p_status text)
returns void language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid();
begin
 if v_user is null then raise exception 'Vous devez être connecté.'; end if;
 if p_status not in ('accepted','rejected') then raise exception 'Réponse invalide.'; end if;
 update public.pl_messages m set offer_status=p_status
 from public.pl_conversations c
 where m.id=p_message_id and c.id=m.conversation_id
   and (c.buyer_id=v_user or c.seller_id=v_user)
   and m.sender_id<>v_user and m.offer_amount is not null
   and coalesce(m.offer_status,'pending')='pending';
 if not found then raise exception 'Offre introuvable ou déjà traitée.'; end if;
end; $$;
grant execute on function public.pl_respond_to_offer(uuid,text) to authenticated;

-- Signalements privés : seul l'auteur du signalement peut ensuite les consulter.
create table if not exists public.pl_reports(
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.pl_conversations(id) on delete cascade,
 reporter_id uuid not null references auth.users(id) on delete cascade,
 reported_user_id uuid not null references auth.users(id) on delete cascade,
 reason text not null,
 details text,
 created_at timestamptz not null default now(),
 status text not null default 'open'
);
alter table public.pl_reports enable row level security;
drop policy if exists pl_reports_read_own on public.pl_reports;
create policy pl_reports_read_own on public.pl_reports for select to authenticated using(reporter_id=auth.uid());
grant select on public.pl_reports to authenticated;

create or replace function public.pl_report_user(p_conversation_id uuid,p_reason text,p_details text default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); v_target uuid; v_id uuid;
begin
 if v_user is null then raise exception 'Vous devez être connecté.'; end if;
 if coalesce(trim(p_reason),'')='' then raise exception 'Choisissez un motif.'; end if;
 select case when buyer_id=v_user then seller_id else buyer_id end into v_target
 from public.pl_conversations where id=p_conversation_id and (buyer_id=v_user or seller_id=v_user);
 if v_target is null then raise exception 'Conversation introuvable.'; end if;
 insert into public.pl_reports(conversation_id,reporter_id,reported_user_id,reason,details)
 values(p_conversation_id,v_user,v_target,trim(p_reason),nullif(trim(p_details),'')) returning id into v_id;
 return v_id;
end; $$;
grant execute on function public.pl_report_user(uuid,text,text) to authenticated;

-- Profil public minimal : ne révèle ni adresse e-mail ni données privées.
create or replace function public.pl_public_profile(p_user_id uuid)
returns table(display_name text,city text)
language sql security definer set search_path=public as $$
 select coalesce(nullif(p.display_name,''),nullif(p.name,''),'Membre Place Locale')::text,
        coalesce(p.city,'')::text
 from public.profiles p where p.id=p_user_id limit 1;
$$;
grant execute on function public.pl_public_profile(uuid) to anon,authenticated;

notify pgrst,'reload schema';
