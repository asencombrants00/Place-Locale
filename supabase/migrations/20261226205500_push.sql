begin;
set local lock_timeout='3s';
create extension if not exists pg_net with schema extensions;
create table pl_internal.push_config(singleton boolean primary key default true check(singleton),pub text not null,secret_id uuid not null);
create table pl_internal.push_devices(id uuid primary key default gen_random_uuid(),member uuid not null references auth.users on delete cascade,endpoint text not null unique,registered timestamptz not null default now(),attempt timestamptz,status_code int);
create index push_devices_member on pl_internal.push_devices(member);
create table pl_internal.push_tickets(ticket uuid primary key default gen_random_uuid(),device uuid references pl_internal.push_devices on delete cascade,issued timestamptz default now());
alter table pl_internal.push_config enable row level security;
alter table pl_internal.push_devices enable row level security;
alter table pl_internal.push_tickets enable row level security;
revoke all on pl_internal.push_config,pl_internal.push_devices,pl_internal.push_tickets from public,anon,authenticated;
create function public.pl_push_init(p_public text,p_private jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if length(p_public)<>87 or p_private->>'crv' is distinct from 'P-256' or not (p_private?'d') then raise invalid_parameter_value;end if;
 insert into pl_internal.push_config(pub,secret_id) values(p_public,vault.create_secret(p_private::text,'place_local_push_v1'));
end$$;
create function public.pl_push_take(p_ticket uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare dev uuid;
begin
 delete from pl_internal.push_tickets where ticket=p_ticket and issued>now()-interval '2 minutes' returning device into dev;
 if not found then return null;end if;
 if dev is null then
 if not exists(select from pl_internal.push_config) then return jsonb_build_object('init',true);end if;
 return null;
 end if;
 return (select jsonb_build_object('to',d.endpoint,'device',dev,'pub',k.pub,'priv',s.decrypted_secret::jsonb) from pl_internal.push_devices d cross join pl_internal.push_config k join vault.decrypted_secrets s on s.id=k.secret_id where d.id=dev and pl_internal.eligible(d.member));
end$$;
create function public.pl_push_result(p_device uuid,p_status integer) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_status in (404,410) then delete from pl_internal.push_devices where id=p_device;
 else update pl_internal.push_devices set status_code=p_status where id=p_device;end if;
end$$;
create function public.pl_push_choice(p_action text default 'read',p_endpoint text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare m uuid:=auth.uid();
begin
 if not pl_internal.eligible(m) then raise insufficient_privilege;end if;
 if p_action='enable' then
 if not exists(select from pl_internal.push_config) or length(p_endpoint)>1700 or p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com)/[a-zA-Z0-9_:/-]{20,}$' then raise invalid_parameter_value;end if;
 perform pg_advisory_xact_lock(hashtext(m::text));
 if (select count(*) from pl_internal.push_devices where member=m)>=5 then raise exception 'Limite de cinq appareils';end if;
 insert into pl_internal.push_devices(member,endpoint) values(m,p_endpoint) on conflict(endpoint) do nothing;
 elsif p_action='disable' then delete from pl_internal.push_devices where member=m and endpoint=p_endpoint;
 elsif p_action='clear' then delete from pl_internal.push_devices where member=m;
 elsif p_action<>'read' then raise invalid_parameter_value;
 end if;
 return jsonb_build_object('key',(select pub from pl_internal.push_config),'active',exists(select from pl_internal.push_devices where member=m and endpoint=p_endpoint),'n',(select count(*) from pl_internal.push_devices where member=m));
end$$;
create function pl_internal.queue_push(dev uuid) returns bigint language plpgsql security definer set search_path='' as $$
declare t uuid;
begin
 delete from pl_internal.push_tickets where issued<now()-interval '2 minutes';
 insert into pl_internal.push_tickets(device) values(dev) returning ticket into t;
 return net.http_post(url:='https://mrxcbtighrkgbcuyyrof.supabase.co/functions/v1/place-push',body:=jsonb_build_object('ticket',t),timeout_milliseconds:=15000);
end$$;
create function pl_internal.push_after() returns trigger language plpgsql security definer set search_path='' as $$
declare dev uuid;
begin
 if new.read_at is not null then return new;end if;
 for dev in update pl_internal.push_devices set attempt=now() where member=new.recipient_id and (attempt is null or attempt<now()-interval '30 minutes') returning id loop
 perform pl_internal.queue_push(dev);
 end loop;
 return new;
exception when others then raise warning 'place push unavailable %',sqlstate;return new;
end$$;
revoke all on function public.pl_push_take(uuid),public.pl_push_result(uuid,integer),public.pl_push_init(text,jsonb),public.pl_push_choice(text,text),pl_internal.queue_push(uuid),pl_internal.push_after() from public,anon,authenticated;
grant execute on function public.pl_push_init(text,jsonb),public.pl_push_take(uuid),public.pl_push_result(uuid,integer) to service_role;
grant execute on function public.pl_push_choice(text,text) to authenticated;
create trigger pl_notify_device after insert on public.pl_notifications for each row execute function pl_internal.push_after();
commit;
