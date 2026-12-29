begin;
create table public.pl_avis_testeurs (
 id uuid primary key,
 recu_le timestamptz not null default now(),
 pseudo text check (length(pseudo)<=60),
 reponses jsonb not null check (
   jsonb_typeof(reponses)='object' and octet_length(reponses::text)<=24000
   and reponses ?& array['appareil','vente','recherche','priorite','retour']
 )
);
alter table public.pl_avis_testeurs enable row level security;
revoke all on public.pl_avis_testeurs from public, anon, authenticated;
grant insert (id,pseudo,reponses) on public.pl_avis_testeurs to anon,authenticated;
create policy recevoir on public.pl_avis_testeurs for insert to anon,authenticated with check (true);
commit;
