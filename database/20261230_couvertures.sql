begin;
create table pl_internal.member_covers(
 member uuid primary key references public.profiles(id) on delete cascade,
 theme smallint not null default 0 check(theme between 0 and 3),
 jpeg text, pending text, ticket uuid unique, submitted timestamptz,
 check ((pending is null)=(ticket is null)),
 check (length(jpeg)<=380000 and length(pending)<=380000)
);
alter table pl_internal.member_covers enable row level security;
revoke all on pl_internal.member_covers from public,anon,authenticated;

create function public.pl_cover(target uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('theme',coalesce(c.theme,0),'jpeg',c.jpeg,'waiting',coalesce(c.ticket is not null and auth.uid()=p.id,false))
 from public.profiles p left join pl_internal.member_covers c on c.member=p.id
 where p.id=target and (p.approval_status='approved' or auth.uid()=target)
 and pl_internal.eligible(target) and not pl_internal.blocked(auth.uid(),target)
$$;

create function public.pl_save_cover(theme_no integer,picture text) returns void language plpgsql security definer set search_path='' as $$
declare m uuid:=auth.uid();
begin
 if not pl_internal.eligible(m) then raise insufficient_privilege;end if;
 if picture is null then
  if theme_no is null or theme_no not between 0 and 3 then raise invalid_parameter_value;end if;
  insert into pl_internal.member_covers(member,theme) values(m,theme_no)
  on conflict(member) do update set theme=excluded.theme,jpeg=null,pending=null,ticket=null,submitted=null;
 else
  if length(picture) not between 100 and 380000 or left(picture,4)<>'/9j/' or picture !~ '^[A-Za-z0-9+/]+={0,2}$' then raise invalid_parameter_value;end if;
  if right(encode(substring(decode(picture,'base64') from 1),'hex'),4)<>'ffd9' then raise invalid_parameter_value;end if;
  insert into pl_internal.member_covers(member,pending,ticket,submitted) values(m,picture,gen_random_uuid(),now())
  on conflict(member) do update set pending=excluded.pending,ticket=excluded.ticket,submitted=excluded.submitted;
 end if;
end$$;

create function public.pl_cover_queue() returns table(ticket uuid,jpeg text,submitted timestamptz)
language plpgsql security definer set search_path='' as $$
begin
 if public.is_admin() is not true then raise insufficient_privilege;end if;
 return query select c.ticket,c.pending,c.submitted from pl_internal.member_covers c
 where c.ticket is not null and pl_internal.eligible(c.member) order by c.submitted limit 12;
end$$;

create function public.pl_decide_cover(p_ticket uuid,p_accept boolean) returns void language plpgsql security definer set search_path='' as $$
declare m uuid;
begin
 if public.is_admin() is not true or p_accept is null then raise insufficient_privilege;end if;
 update pl_internal.member_covers set jpeg=case when p_accept then pending else jpeg end,pending=null,ticket=null,submitted=null
 where ticket=p_ticket and pending is not null returning member into m;
 if not found then raise exception 'Demande remplacée';end if;
 insert into public.pl_notifications(recipient_id,kind,title,body,link) values(m,'listing_status',
 case when p_accept then 'Couverture publiée' else 'Couverture refusée' end,
 case when p_accept then 'Votre nouvelle couverture est visible sur votre profil.' else 'Vous pouvez choisir une autre couverture.' end,
 'profil.html?id='||m);
end$$;

create function public.pl_save_bio(description_text text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not pl_internal.eligible(auth.uid()) then raise insufficient_privilege;end if;
 if description_text is null or char_length(description_text)>50 then raise invalid_parameter_value;end if;
 insert into pl_internal.member_bios(member,bio) values(auth.uid(),trim(description_text))
 on conflict(member) do update set bio=excluded.bio;
end$$;
revoke all on function public.pl_save_bio(text) from public,anon,authenticated;
grant execute on function public.pl_save_bio(text) to authenticated;
revoke all on function public.pl_cover(uuid) from public,anon,authenticated;
grant execute on function public.pl_cover(uuid) to anon,authenticated;
revoke all on function public.pl_save_cover(integer,text) from public,anon,authenticated;
grant execute on function public.pl_save_cover(integer,text) to authenticated;
revoke all on function public.pl_cover_queue() from public,anon,authenticated;
grant execute on function public.pl_cover_queue() to authenticated;
revoke all on function public.pl_decide_cover(uuid,boolean) from public,anon,authenticated;
grant execute on function public.pl_decide_cover(uuid,boolean) to authenticated;
commit;