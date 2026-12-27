create extension if not exists pg_cron;
create table public.pl_directory (
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 id uuid not null unique default gen_random_uuid(),
 name text not null check(length(trim(name)) between 2 and 100),
 trade text not null check(trade in ('debarras','depannage','plomberie','electricite','magasin','ressourcerie')),
 town text not null check(length(trim(town)) between 1 and 90),
 code text not null check(code ~ '^(01|03|07|15|26|38|42|43|63|69|73|74)[0-9]{3}$'),
 bio text not null check(length(trim(bio)) between 15 and 3000),
 tel text not null default '' check(tel ~ '^[+ 0-9().-]{0,25}$'),
 avatar text check(avatar ~ '^[a-f0-9-]{36}\.webp$'),
 state text not null default 'pending' check(state in ('pending','approved','rejected','hidden')),
 edited timestamptz not null default now()
);
create table public.pl_directory_billing(
 owner_id uuid primary key references public.pl_directory(owner_id) on delete cascade,
 sub text unique, paid_until timestamptz, cancelling boolean not null default false,
 boost_until timestamptz, pending text unique, kind text, pending_until timestamptz,
 checked timestamptz, reserved uuid, reserved_until timestamptz
);
create table public.pl_directory_receipts(
 session_id text primary key,owner_id uuid references public.pl_directory(owner_id) on delete set null,kind text not null,
 cents integer not null, created timestamptz not null default now()
);
alter table public.pl_directory enable row level security;
alter table public.pl_directory_billing enable row level security;
alter table public.pl_directory_receipts enable row level security;
revoke all on public.pl_directory,public.pl_directory_billing,public.pl_directory_receipts from anon,authenticated;
grant all on public.pl_directory,public.pl_directory_billing,public.pl_directory_receipts to service_role;
grant select on public.pl_directory to authenticated;
grant select(owner_id,paid_until,cancelling,boost_until) on public.pl_directory_billing to authenticated;
create policy own_directory on public.pl_directory for select to authenticated using (owner_id=(select auth.uid()) or (select public.is_admin()));
create policy own_plan on public.pl_directory_billing for select to authenticated using(owner_id=(select auth.uid()));

create function public.pl_directory_save(n text,t text,c text,city text,description text,phone text,picture text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and lower(account_type)='professionnel' and approval_status='approved' and (professional_paid_at is not null or is_ambassador) and siret is not null) then raise exception 'Compte professionnel validé requis'; end if;
 if picture is not null and not exists(select 1 from storage.objects where bucket_id='annuaire' and name=auth.uid()::text||'/'||picture) then raise exception 'Photo non disponible';end if;
 insert into public.pl_directory(owner_id,name,trade,code,town,bio,tel,avatar)
 values(auth.uid(),n,t,c,city,description,phone,picture)
 on conflict(owner_id) do update set name=n,trade=t,code=c,town=city,bio=description,tel=phone,avatar=picture,edited=now(),state='pending';
 insert into public.pl_directory_billing(owner_id) values(auth.uid()) on conflict do nothing;
end $$;
create function public.pl_directory_review(target uuid,decision text,revision timestamptz) returns void language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(((coalesce(public.is_admin(),false) and decision in ('approved','rejected')) or (decision='hidden' and target=auth.uid())),false) then raise exception 'Accès refusé';end if;
 update public.pl_directory set state=decision,edited=now() where owner_id=target and edited=revision;
 if not found then raise exception 'Fiche modifiée, rechargez la liste'; end if;
end $$;
create function public.pl_directory_public() returns table(id uuid,name text,trade text,code text,town text,bio text,tel text,avatar text,siret text,boosted boolean,edited timestamptz)
language sql stable security definer set search_path='' as $$
 select d.id,d.name,d.trade,d.code,d.town,d.bio,d.tel,case when d.avatar is not null then d.owner_id::text||'/'||d.avatar end,p.siret::text,coalesce(b.boost_until>now(),false),d.edited
 from public.pl_directory d join public.profiles p on d.owner_id=p.id join public.pl_directory_billing b on b.owner_id=p.id
 where d.state='approved' and p.approval_status='approved' and lower(p.account_type)='professionnel' and (p.professional_paid_at is not null or p.is_ambassador) and b.paid_until>now()
 order by 10 desc,d.name,d.id
$$;
revoke all on function public.pl_directory_save,public.pl_directory_review,public.pl_directory_public from public,anon,authenticated;
grant execute on function public.pl_directory_save,public.pl_directory_review to authenticated;
grant execute on function public.pl_directory_public to authenticated,anon;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('annuaire','annuaire',true,1500000,array['image/webp']);
create policy directory_pic on storage.objects for insert to authenticated with check(bucket_id='annuaire' and (storage.foldername(name))[1]=auth.uid()::text and exists(select from public.profiles where id=auth.uid() and account_type='professionnel' and approval_status='approved'));

create function public.pl_directory_settle(who uuid,ref text,k text,amount integer,subscription text,until_at timestamptz,ending boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 perform from public.pl_directory_billing where owner_id=who and pending=ref and kind=k for update;
 if not found then return;end if;
 if not ((k='month' and amount=490 and subscription is not null and until_at is not null) or (k='week' and amount=599) or (k='boost' and amount=1690)) then raise exception 'Montant incorrect'; end if;
 insert into public.pl_directory_receipts(session_id,owner_id,kind,cents) values(ref,who,k,amount);
 if k='month' then
 update public.pl_directory_billing set sub=subscription,paid_until=until_at,cancelling=ending where owner_id=who;
 else
 update public.pl_directory_billing set boost_until=greatest(now(),boost_until)+case when k='week' then interval '7 days' else interval '1 month' end where owner_id=who;
 end if;
 update public.pl_directory_billing set pending=null,pending_until=null,kind=null,checked=now() where owner_id=who;
end $$;
revoke all on function public.pl_directory_settle from public,anon,authenticated;
grant execute on function public.pl_directory_settle to service_role;

create schema if not exists pl_billing_private;
revoke all on schema pl_billing_private from public,anon,authenticated;
create table pl_billing_private.sync_nonce(value uuid primary key,valid_until timestamptz not null);
create function public.pl_directory_take_nonce(token uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 delete from pl_billing_private.sync_nonce where value=token and valid_until>now();
 return found;
end $$;
revoke all on function public.pl_directory_take_nonce from public,anon,authenticated;
grant execute on function public.pl_directory_take_nonce to service_role;
select cron.schedule('directory_checkouts','*/5 * * * *',$job$
do $cron$
declare ticket uuid:=gen_random_uuid();
begin
 delete from pl_billing_private.sync_nonce where valid_until<now();
 if exists(select from public.pl_directory_billing where pending is not null or (sub is not null and (paid_until<now()+interval '15 minutes' or checked<now()-interval '6 hours'))) then
 insert into pl_billing_private.sync_nonce values(ticket,now()+interval '2 minutes');
 perform net.http_post(url:='https://mrxcbtighrkgbcuyyrof.supabase.co/functions/v1/directory-checkout',headers:='{"Content-Type":"application/json"}'::jsonb,body:=jsonb_build_object('ticket',ticket),timeout_milliseconds:=45000);
 end if;
end $cron$;
$job$);

create function public.pl_protect_directory_plan() returns trigger language plpgsql set search_path='' as $$
begin
 if old.pending is not null or (old.sub is not null and not old.cancelling) then raise exception 'Résiliez le renouvellement annuaire et terminez les paiements avant suppression.';end if;
 return old;
end $$;
create trigger protect_directory_plan before delete on public.pl_directory_billing for each row execute function public.pl_protect_directory_plan();

