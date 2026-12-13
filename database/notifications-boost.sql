-- Migration additive, à appliquer après sauvegarde.
begin;
create table if not exists public.pl_notifications (
 id uuid primary key default gen_random_uuid(),
 recipient_id uuid not null references auth.users(id) on delete cascade,
 actor_id uuid not null references auth.users(id) on delete cascade,
 listing_id uuid not null references public.listings(id) on delete cascade,
 kind text not null check (kind = 'favorite'),
 created_at timestamptz not null default now(),
 read_at timestamptz,
 unique(recipient_id, actor_id, listing_id, kind)
);
alter table public.pl_notifications enable row level security;
revoke all on public.pl_notifications from public, anon, authenticated;
grant select on public.pl_notifications to authenticated;
grant update(read_at) on public.pl_notifications to authenticated;
create policy pl_notifications_read_own on public.pl_notifications for select to authenticated using ((select auth.uid())=recipient_id);
create policy pl_notifications_mark_own on public.pl_notifications for update to authenticated using ((select auth.uid())=recipient_id) with check ((select auth.uid())=recipient_id);
create index if not exists pl_notifications_recipient_idx on public.pl_notifications(recipient_id,created_at desc);
create schema if not exists pl_private;
create or replace function pl_private.notify_favorite() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is distinct from new.user_id then return new; end if;
 insert into public.pl_notifications(recipient_id,actor_id,listing_id,kind)
 select l.seller_id,new.user_id,l.id,'favorite' from public.listings l
 where l.id=new.listing_id and l.seller_id<>new.user_id and l.status='published'
 on conflict (recipient_id,actor_id,listing_id,kind) do nothing;
 return new;
end;
$$;
revoke all on function pl_private.notify_favorite() from public,anon,authenticated;
create trigger pl_notify_favorite after insert on public.favorites for each row execute function pl_private.notify_favorite();
insert into public.boost_options(name,price_cents,duration_days,active)
select 'Boost de publication',299,7,true where not exists (select 1 from public.boost_options where name='Boost de publication');
commit;
