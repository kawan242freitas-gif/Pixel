-- One short-lived presenter reservation per cinema channel, enforced atomically.
create table public.cinema_hosts (
  channel_id uuid primary key references public.channels(id) on delete cascade,
  user_id uuid not null,
  session_token uuid not null,
  expires_at timestamptz not null,
  foreign key(channel_id, user_id) references public.call_peers(channel_id, user_id) on delete cascade
);
alter table public.cinema_hosts enable row level security;
revoke all on public.cinema_hosts from public, anon, authenticated;

create function public.cinema_host(target_channel uuid, operation text default 'read', token uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  holder uuid;
begin
  if actor is null or not public.can_read_channel(target_channel) or not exists (
    select 1 from public.channels c where c.id = target_channel
    and (c.type = 'cinema' or (c.type = 'voice' and lower(btrim(c.name)) = 'modo cinema'))
  ) then
    raise exception 'Sala de cinema indisponível' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.call_peers p where p.channel_id = target_channel
    and p.user_id = actor and p.heartbeat_at >= now() - interval '60 seconds'
  ) then
    raise exception 'Entre na chamada do cinema' using errcode = '42501';
  end if;

  if operation = 'claim' and token is not null then
    insert into public.cinema_hosts as h (channel_id, user_id, session_token, expires_at)
    values (target_channel, actor, token, now() + interval '25 seconds')
    on conflict (channel_id) do update
      set user_id = excluded.user_id, session_token = excluded.session_token, expires_at = excluded.expires_at
      where h.expires_at <= now() or (h.user_id = actor and h.session_token = token)
    returning user_id into holder;
    return holder;
  elsif operation = 'renew' and token is not null then
    update public.cinema_hosts
      set expires_at = now() + interval '25 seconds'
      where channel_id = target_channel and user_id = actor and session_token = token and expires_at > now()
      returning user_id into holder;
    return holder;
  elsif operation = 'release' and token is not null then
    delete from public.cinema_hosts
      where channel_id = target_channel and user_id = actor and session_token = token;
    return null;
  elsif operation <> 'read' or operation is null then
    raise exception 'Operação inválida' using errcode = '22023';
  end if;

  select user_id into holder from public.cinema_hosts
    where channel_id = target_channel and expires_at > now();
  return holder;
end;
$$;
revoke all on function public.cinema_host(uuid, text, uuid) from public, anon;
grant execute on function public.cinema_host(uuid, text, uuid) to authenticated;
