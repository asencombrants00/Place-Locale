begin;
grant select on public.pl_avis_testeurs to authenticated;
create policy pl_avis_lecture_admin on public.pl_avis_testeurs
for select to authenticated using ((select public.is_admin()) is true);
commit;
