create or replace function pl_internal.pl_nightly_privacy() returns void
language plpgsql security definer set search_path='' as $$
declare d date:=pl_internal.today();
begin
 -- The existing archive_counts trigger aggregates visits before removal.
 delete from pl_internal.audience where day<d;
 if exists(select from pl_internal.funnel where day<d-1) then
 perform pg_advisory_xact_lock(2811301);
 insert into pl_internal.funnel_history select day,kind,label,count(*) from pl_internal.funnel where day<d-1 group by day,kind,label on conflict do nothing;
 insert into pl_internal.funnel_history select f.day,'abandoned','',count(*) from pl_internal.funnel f where f.day<d-1 and kind='start' and not exists(select from pl_internal.funnel b where b.day=f.day and b.visitor=f.visitor and b.kind='done') group by f.day on conflict do nothing;
 delete from pl_internal.funnel where day<d-1;
 delete from pl_internal.funnel_history where day<d-366;
 end if;

 delete from pl_internal.daily_totals where day<d-29;
 delete from pl_internal.daily_ads where day<d-29;
 delete from pl_internal.daily_segments where day<d-29;
 delete from pl_internal.issue_totals where day<d-29;
 delete from pl_internal.ad_daily where day<d-1;
 delete from pl_internal.funnel_history where day<d-366;
 delete from pl_internal.market_activity where day<d-366;
 delete from pl_internal.geo_totals where day<d-366;
 delete from pl_internal.push_tickets where issued<now()-interval '2 minutes';
 delete from public.pl_admin_email_challenges where expires_at<now()-interval '1 day';
 delete from pl_desk.cases where kind='aide' and created<now()-interval '60 days';
end $$;
revoke all on function pl_internal.pl_nightly_privacy() from public,anon,authenticated;
select cron.schedule('pl_privacy_maintenance','15 3 * * *','select pl_internal.pl_nightly_privacy()');

create or replace function public.pl_privacy_review() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if public.is_admin() is not true then raise insufficient_privilege; end if;
 return jsonb_build_object(
 'accounts',(select count(*) from auth.users u where coalesce(last_sign_in_at,created_at)<now()-interval '2 years' and not exists(select from public.admin_users a where a.user_id=u.id)),
 'threads',(select count(*) from public.pl_conversations where coalesce(last_message_at,updated_at,created_at)<now()-interval '2 years'),
 'last_run',(select max(r.end_time) from cron.job_run_details r join cron.job j using(jobid) where j.jobname='pl_privacy_maintenance' and r.status='succeeded'),
 'enabled',exists(select from cron.job where jobname='pl_privacy_maintenance' and active));
end $$;
revoke all on function public.pl_privacy_review() from public,anon;
grant execute on function public.pl_privacy_review() to authenticated;
