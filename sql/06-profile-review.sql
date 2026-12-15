alter table public.pl_avatars alter column jpeg drop not null, add column preset smallint not null default 0 check(preset between 0 and 5);
revoke insert,update,delete on public.pl_avatars from authenticated,anon;
create table public.pl_photo_review(
 user_id uuid primary key references auth.users(id) on delete cascade,
 ticket uuid not null default gen_random_uuid() unique,
 jpeg text check(octet_length(jpeg) between 100 and 110000 and jpeg like '/9j/%' and jpeg !~ '[^a-zA-Z0-9+/=]' and right(encode(decode(jpeg,'base64'),'hex'),4)='ffd9'),
 submitted timestamptz not null default now()
);
alter table public.pl_photo_review enable row level security;
revoke all on public.pl_photo_review from public,anon,authenticated;
grant select(user_id,ticket,submitted,jpeg) on public.pl_photo_review to authenticated;
create policy review_self on public.pl_photo_review for select to authenticated using (user_id=(select auth.uid()) and (select public.pl_active()));
create function public.pl_set_picture(p_preset integer,p_jpeg text default null,p_signup uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if p_signup is not null then
   if auth.role() is distinct from 'service_role' then raise exception 'Interdit';end if;
   u:=p_signup;
 elsif u is null or not public.pl_active() then raise exception 'Compte indisponible'; end if;
 if p_preset is null or p_preset not between 0 and 5 then raise exception 'Avatar invalide';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,14));
 if p_jpeg is null or p_signup is not null then
   insert into public.pl_avatars(user_id,preset,jpeg) values(u,p_preset,null)
   on conflict(user_id) do update set preset=excluded.preset,jpeg=null;
 end if;
 delete from public.pl_photo_review where user_id=u;
 if p_jpeg is not null then insert into public.pl_photo_review(user_id,jpeg) values(u,p_jpeg);end if;
end $$;
create function public.pl_photo_queue() returns table(ticket uuid,jpeg text,submitted timestamptz) language plpgsql security definer set search_path='' as $$
begin
 if public.is_admin() is not true then raise exception 'Accès interdit' using errcode='42501';end if;
 return query select q.ticket,q.jpeg,q.submitted from public.pl_photo_review q join auth.users u on u.id=q.user_id where q.jpeg is not null and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now()) order by q.submitted limit 20;
end $$;
create function public.pl_review_picture(p_ticket uuid,p_accept boolean) returns void language plpgsql security definer set search_path='' as $$
declare u uuid; pic text;
begin
 if public.is_admin() is not true then raise exception 'Accès interdit' using errcode='42501';end if;
 select user_id into u from public.pl_photo_review where ticket=p_ticket;
 if not found then raise exception 'Demande remplacée';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,14));
 delete from public.pl_photo_review where ticket=p_ticket and jpeg is not null returning jpeg into pic;
 if not found then raise exception 'Demande remplacée'; end if;
 if p_accept then
   insert into public.pl_avatars(user_id,jpeg) values(u,pic) on conflict(user_id) do update set jpeg=excluded.jpeg;
 else
   insert into public.pl_photo_review(user_id,jpeg) values(u,null);
 end if;
end $$;
revoke all on function public.pl_set_picture(integer,text,uuid),public.pl_photo_queue(),public.pl_review_picture(uuid,boolean) from public,anon;
grant execute on function public.pl_set_picture(integer,text,uuid) to authenticated,service_role;
grant execute on function public.pl_photo_queue(),public.pl_review_picture(uuid,boolean) to authenticated;
