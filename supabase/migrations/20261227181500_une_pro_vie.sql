alter table public.pl_journal add column front_slot smallint unique check(front_slot between 1 and 5);
grant select(front_slot) on public.pl_journal to anon,authenticated;
create function public.pl_front_page(slots text[]) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.is_admin() is not true or cardinality(slots) is distinct from 5 then raise exception 'Accès ou sélection incorrecte'; end if;
 lock table public.pl_journal in share row exclusive mode;
 if (select count(*) from public.pl_journal where slug=any(slots)) <> cardinality(array_remove(slots,null)) then raise exception 'Sélection invalide ou dupliquée'; end if;
 update public.pl_journal set front_slot=null where front_slot is not null;
 update public.pl_journal set front_slot=array_position(slots,slug) where slug=any(slots);
end $$;
revoke all on function public.pl_front_page from public,anon;
grant execute on function public.pl_front_page to authenticated;

create function public.pl_valid_gallery(files text[]) returns boolean language sql immutable set search_path='' as $$
 select cardinality(files)<=5 and not exists(select from unnest(files) f where f is null or f !~ '^[a-f0-9-]{36}\.webp$')
$$;
alter table public.pl_directory add column gallery text[] not null default '{}' check(public.pl_valid_gallery(gallery));
create table public.pl_manual_pro (
 id uuid primary key default gen_random_uuid(), creator uuid not null default auth.uid(),
 name text not null check(length(trim(name)) between 2 and 100),
 siret text not null unique check(siret ~ '^[0-9]{14}$'),
 trade text not null check(trade in ('debarras','depannage','plomberie','electricite','magasin','ressourcerie')),
 town text not null check(length(trim(town)) between 1 and 90),code text not null check(code ~ '^(01|03|07|15|26|38|42|43|63|69|73|74)[0-9]{3}$'),
 bio text not null check(length(trim(bio)) between 15 and 3000),
 tel text not null default '' check(tel ~ '^[+ 0-9().-]{0,25}$'),
 gallery text[] not null default '{}' check(public.pl_valid_gallery(gallery)),
 visible boolean not null default true, edited timestamptz not null default now()
);
alter table public.pl_manual_pro enable row level security;
revoke all on public.pl_manual_pro from public,anon,authenticated;
grant select,insert,update,delete on public.pl_manual_pro to authenticated;
create policy manage_manual on public.pl_manual_pro for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy admin_directory_pic on storage.objects for insert to authenticated with check(bucket_id='annuaire' and (storage.foldername(name))[1]='manual' and (select public.is_admin()));

create function public.pl_new_directory() returns trigger language plpgsql security definer set search_path='' as $$
declare info jsonb;
begin
 if new.account_type='professionnel' and new.approval_status='approved' and new.email_verified and (new.professional_paid_at is not null or new.is_ambassador) and new.siret ~ '^[0-9]{14}$' then
 select raw_app_meta_data->'directory' into info from auth.users where id=new.id;
 if info is not null then
 insert into public.pl_directory(owner_id,name,trade,code,town,bio,state)
 values(new.id,info->>'name',info->>'trade',info->>'code',info->>'town',info->>'bio','approved')
 on conflict(owner_id) do nothing;
 insert into public.pl_directory_billing(owner_id) values(new.id) on conflict do nothing;
 end if;
 end if;
 return new;
end $$;
revoke all on function public.pl_new_directory from public,anon,authenticated;
create trigger pl_auto_directory after insert or update of professional_paid_at,approval_status,is_ambassador,email_verified on public.profiles for each row execute function public.pl_new_directory();

create function public.pl_directory_edit(n text,t text,c text,city text,description text,phone text,picture text,files text[]) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and account_type='professionnel' and approval_status='approved' and (professional_paid_at is not null or is_ambassador) and siret ~ '^[0-9]{14}$') then raise exception 'Compte pro requis'; end if;
 if exists(select from unnest(array_remove(array_append(files,picture),null)) f where not exists(select from storage.objects where bucket_id='annuaire' and name=auth.uid()::text||'/'||f)) then raise exception 'Photo non disponible';end if;
 insert into public.pl_directory(owner_id,name,trade,code,town,bio,tel,avatar,gallery,state)
 values(auth.uid(),n,t,c,city,description,phone,picture,files,'approved')
 on conflict(owner_id) do update set name=n,trade=t,code=c,town=city,bio=description,tel=phone,avatar=picture,gallery=files,edited=now(),state=case when pl_directory.state in ('rejected','pending') then 'pending' else 'approved' end;
 insert into public.pl_directory_billing(owner_id) values(auth.uid()) on conflict do nothing;
end $$;
revoke all on function public.pl_directory_edit from public,anon;
grant execute on function public.pl_directory_edit to authenticated;
revoke execute on function public.pl_directory_save from authenticated;
drop function public.pl_directory_public();
create function public.pl_directory_public() returns table(id uuid,name text,trade text,code text,town text,bio text,tel text,avatar text,siret text,boosted boolean,edited timestamptz,gallery text[])
language sql stable security definer set search_path='' as $$
 with members as (
 select d.id,d.name,d.trade,d.code,d.town,d.bio,d.tel,d.owner_id::text||'/'||d.avatar as avatar,p.siret::text as siret,coalesce(b.boost_until>now(),false) as boosted,d.edited,array(select d.owner_id::text||'/'||f from unnest(d.gallery) f) as gallery
 from public.pl_directory d join public.profiles p on d.owner_id=p.id left join public.pl_directory_billing b on b.owner_id=p.id
 where d.state='approved' and p.approval_status='approved' and p.account_type='professionnel' and (p.professional_paid_at is not null or p.is_ambassador))
 select * from members
 union all select m.id,m.name,m.trade,m.code,m.town,m.bio,m.tel,'manual/'||m.gallery[1],m.siret,false,m.edited,array(select 'manual/'||f from unnest(m.gallery) f)
 from public.pl_manual_pro m where m.visible and not exists(select from members a where a.siret=m.siret)
 order by 10 desc,2,1
$$;
revoke all on function public.pl_directory_public from public;
grant execute on function public.pl_directory_public to authenticated,anon,service_role;
create or replace function public.pl_directory_review(target uuid,decision text,revision timestamptz) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.pl_directory set state=decision,edited=now() where owner_id=target and edited=revision and
 ((public.is_admin() and decision in ('approved','rejected')) or (decision='hidden' and target=auth.uid() and state='approved'));
 if not found then raise exception 'Fiche indisponible ou modifiée'; end if;
end $$;
