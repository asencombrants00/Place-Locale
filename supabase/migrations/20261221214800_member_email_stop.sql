create function public.pl_admin_stop_mail(p_member uuid,p_expected_email text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform pl_internal.require_owner();
 if not exists(select from auth.users where id=p_member and email=p_expected_email and deleted_at is null) then return false;end if;
 update pl_internal.reminders set first_at=null,back_at=null where member=p_member;
 update pl_internal.member_options set mail=false,agreed_at=null where member=p_member;
 return true;
end $$;
revoke all on function public.pl_admin_stop_mail(uuid,text) from public,anon;
grant execute on function public.pl_admin_stop_mail(uuid,text) to authenticated;
