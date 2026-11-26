create table public.call_moderation (
  channel_id uuid not null references public.channels(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  muted_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

alter table public.call_moderation enable row level security;
create policy "call_moderation_read" on public.call_moderation
  for select to authenticated using (public.can_read_channel(channel_id));
revoke all on public.call_moderation from public, anon, authenticated;
grant select on public.call_moderation to authenticated;

create or replace function public.set_call_moderation_mute(target_channel uuid, target_user uuid, should_mute boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  target_server uuid;
  actor_role text;
  target_role text;
begin
  if auth.uid() is null then raise exception 'Faça login para moderar a chamada'; end if;

  select c.server_id into target_server from public.channels c
  where c.id = target_channel and c.type = 'voice';
  if target_server is null then raise exception 'Canal de voz não encontrado'; end if;

  select m.role into actor_role from public.server_members m
  where m.server_id = target_server and m.user_id = auth.uid();
  select m.role into target_role from public.server_members m
  where m.server_id = target_server and m.user_id = target_user;
  if actor_role is null or target_role is null or
     (case actor_role when 'owner' then 3 when 'admin' then 2 else 1 end) <=
     (case target_role when 'owner' then 3 when 'admin' then 2 else 1 end) then
    raise exception 'Cargo insuficiente para moderar este usuário';
  end if;

  if should_mute then
    if not exists(select 1 from public.call_peers p where p.channel_id = target_channel and p.user_id = target_user) then
      raise exception 'O usuário não está nesta chamada';
    end if;
    insert into public.call_moderation(channel_id, user_id, muted_by)
    values(target_channel, target_user, auth.uid())
    on conflict (channel_id, user_id) do update
      set muted_by = excluded.muted_by, created_at = now();
  else
    delete from public.call_moderation where channel_id = target_channel and user_id = target_user;
  end if;
end;
$$;

revoke all on function public.set_call_moderation_mute(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_call_moderation_mute(uuid, uuid, boolean) to authenticated;
alter publication supabase_realtime add table public.call_moderation;
