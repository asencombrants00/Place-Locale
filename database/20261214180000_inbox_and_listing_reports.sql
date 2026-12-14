-- Même règle pour le menu mobile et la messagerie.
create function public.pl_unread_counts()
returns table(conversation_id uuid, unread_count bigint)
language sql stable security definer set search_path='' as $$
  select c.id,count(*)
  from public.pl_conversations c join public.pl_messages m on m.conversation_id=c.id
  where (c.buyer_id=(select auth.uid()) and c.buyer_hidden_at is null
         and m.sender_id=c.seller_id and (c.buyer_last_read_at is null or m.created_at>c.buyer_last_read_at))
     or (c.seller_id=(select auth.uid()) and c.seller_hidden_at is null
         and m.sender_id=c.buyer_id and (c.seller_last_read_at is null or m.created_at>c.seller_last_read_at))
  group by c.id
$$;

create function public.pl_mark_conversation_read(p_conversation_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.pl_conversations set
    buyer_last_read_at=case when buyer_id=auth.uid() then now() else buyer_last_read_at end,
    seller_last_read_at=case when seller_id=auth.uid() then now() else seller_last_read_at end
  where id=p_conversation_id and auth.uid() in (buyer_id,seller_id);
  if not found then raise exception 'Conversation indisponible'; end if;
end $$;

create function public.pl_sync_inbox_read()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.buyer_hidden_at is distinct from old.buyer_hidden_at and new.buyer_hidden_at is not null then
    new.buyer_last_read_at:=now();
  end if;
  if new.seller_hidden_at is distinct from old.seller_hidden_at and new.seller_hidden_at is not null then
    new.seller_last_read_at:=now();
  end if;
  update public.pl_notifications n set read_at=now()
    where n.conversation_id=new.id and n.read_at is null and n.kind in ('message_received','offer_received')
    and ((n.recipient_id=new.buyer_id and n.created_at<=new.buyer_last_read_at)
      or (n.recipient_id=new.seller_id and n.created_at<=new.seller_last_read_at));
  return new;
end $$;
revoke all on function public.pl_sync_inbox_read() from public,anon,authenticated;
create trigger sync_inbox_read before update of buyer_hidden_at,seller_hidden_at,buyer_last_read_at,seller_last_read_at
on public.pl_conversations for each row execute function public.pl_sync_inbox_read();

create or replace function public.pl_admin_list_listings()
returns table(id uuid,title text,price numeric,status text,created_at timestamptz,seller_id uuid,city text)
language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'Accès refusé'; end if;
  return query select l.id,l.title,l.price,l.status,l.created_at,l.seller_id,l.city
  from public.listings l where l.status not in ('removed','deleted') order by l.created_at desc limit 200;
end $$;

-- Pièces jointes privées, insérées avec le signalement dans une seule transaction.
create table public.pl_report_photos(
  report_id uuid references public.reports(id) on delete cascade,
  position smallint check(position between 1 and 3),
  jpeg bytea not null check(octet_length(jpeg) between 32 and 400000 and substr(jpeg,1,3)=decode('ffd8ff','hex')),
  primary key(report_id,position)
);
alter table public.pl_report_photos enable row level security;
revoke all on public.pl_report_photos from public,anon,authenticated;
create function public.pl_report_listing(p_listing_id uuid,p_reason text,p_details text,p_photos text[] default '{}')
returns uuid language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid();
  rid uuid;
  owner_id uuid;
begin
  if u is null then raise exception 'Connexion nécessaire'; end if;
  p_details:=regexp_replace(p_details,'^[[:space:]]+|[[:space:]]+$','','g');
  if coalesce(length(p_details),0) not between 50 and 1500 or coalesce(length(trim(p_reason)),0) not between 3 and 100
    or cardinality(p_photos)>3 then raise exception 'Signalement invalide'; end if;
  select seller_id into owner_id from public.listings where id=p_listing_id and status='published';
  if not found or owner_id=u then raise exception 'Annonce indisponible'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,0));
  if (select count(*) from public.reports where reporter_id=u and created_at>now()-interval '1 hour')>=10 then
    raise exception 'Trop de signalements. Réessayez plus tard.';
  end if;
  if exists(select from public.reports r where r.reporter_id=u and r.listing_id=p_listing_id and r.status<>'closed'
    and not exists(select from public.pl_report_threads t where t.report_id=r.id)) then
    raise exception 'Vous avez déjà signalé cette annonce.';
  end if;
  insert into public.reports(reporter_id,reported_user_id,listing_id,reason,details)
    values(u,owner_id,p_listing_id,trim(p_reason),p_details) returning id into rid;
  insert into public.pl_report_photos select rid,i::smallint,decode(photo,'base64')
    from unnest(p_photos) with ordinality as a(photo,i);
  return rid;
end $$;
revoke insert on public.reports from public,anon,authenticated;

create function public.pl_admin_report_media()
returns table(report_id uuid,photo_count bigint,has_thread boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'Accès refusé'; end if;
  return query select r.id,count(p.position),t.report_id is not null
    from public.reports r left join public.pl_report_photos p on p.report_id=r.id
    left join public.pl_report_threads t on t.report_id=r.id group by r.id,t.report_id;
end $$;
create function public.pl_admin_photos(p_report_id uuid)
returns setof text language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'Accès refusé'; end if;
  return query select replace(encode(jpeg,'base64'),chr(10),'') from public.pl_report_photos
    where report_id=p_report_id order by position;
end $$;
revoke all on function public.pl_unread_counts(), public.pl_mark_conversation_read(uuid),
  public.pl_report_listing(uuid,text,text,text[]),public.pl_admin_report_media(),public.pl_admin_photos(uuid) from public,anon;
grant execute on function public.pl_unread_counts(), public.pl_mark_conversation_read(uuid),
  public.pl_report_listing(uuid,text,text,text[]),public.pl_admin_report_media(),public.pl_admin_photos(uuid) to authenticated;

-- La vérification par mail ne vaut que pour la session qui a ouvert le lien.
alter table public.pl_admin_email_challenges add column verified_session text;
CREATE OR REPLACE FUNCTION public.pl_admin_complete_email_challenge()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := (SELECT auth.uid());
  v_challenge public.pl_admin_email_challenges%ROWTYPE;
  v_email_factor_recent boolean;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Connexion nécessaire.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = v_user) THEN
    RAISE EXCEPTION 'Accès réservé au compte propriétaire.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_challenge
  FROM public.pl_admin_email_challenges c
  WHERE c.user_id = v_user AND c.verified_at IS NULL AND c.expires_at > now()
  ORDER BY c.created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(coalesce((SELECT auth.jwt() -> 'amr'), '[]'::jsonb)) AS method
    WHERE method ->> 'method' IN ('otp', 'magiclink')
      AND to_timestamp(NULLIF(method ->> 'timestamp', '')::double precision) >= v_challenge.created_at
  ) INTO v_email_factor_recent;
  IF NOT v_email_factor_recent THEN RETURN false; END IF;
  UPDATE public.pl_admin_email_challenges
  SET verified_session = auth.jwt()->>'session_id', verified_at = now(), expires_at = now() + interval '1 hour'
  WHERE id = v_challenge.id AND user_id = v_user;
  RETURN true;
END;
$function$
;
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.admin_users a where a.user_id=auth.uid())
 and (coalesce(auth.jwt()->>'aal'='aal2',false) or exists(
   select from public.pl_admin_email_challenges c where c.user_id=auth.uid()
   and c.verified_at is not null and c.expires_at>now() and c.verified_session=auth.jwt()->>'session_id'
 ))
$$;
