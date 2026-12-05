-- Execute uma vez no SQL Editor de um projeto Supabase novo.

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  display_name text not null,
  account_type text not null default 'email' check (account_type in ('email', 'beta')),
  membership_plan text not null default 'free' check (membership_plan in ('free', 'plus', 'pro')),
  membership_activated_at timestamptz,
  avatar_url text,
  banner_url text,
  pronouns text check (pronouns is null or char_length(pronouns) <= 32),
  profile_tag text check (profile_tag is null or char_length(profile_tag) <= 12),
  bio text check (bio is null or char_length(bio) <= 300),
  status text not null default 'online' check (status in ('online','idle','dnd','invisible')),
  custom_status text check (char_length(custom_status) <= 128),
  custom_status_emoji text check (char_length(custom_status_emoji) <= 16),
  custom_status_expires_at timestamptz,
  music_video_id text check (music_video_id is null or music_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  music_provider text not null default 'youtube' check (music_provider in ('youtube', 'spotify')),
  music_spotify_id text check (music_spotify_id is null or music_spotify_id ~ '^[A-Za-z0-9]{10,40}$'),
  music_title text,
  music_channel text,
  music_image_url text,
  music_external_url text,
  music_progress_seconds integer not null default 0 check (music_progress_seconds between 0 and 86400),
  music_is_playing boolean not null default false,
  music_start_seconds integer not null default 0 check (music_start_seconds between 0 and 86400),
  music_clip_seconds integer not null default 30 check (music_clip_seconds between 1 and 30),
  music_duration_seconds integer check (music_duration_seconds is null or music_duration_seconds between 1 and 86400),
  music_lyrics_override text check (music_lyrics_override is null or char_length(music_lyrics_override) <= 12000),
  activity_name text check (activity_name is null or char_length(activity_name) <= 80),
  activity_details text check (activity_details is null or char_length(activity_details) <= 120),
  activity_started_at timestamptz,
  activity_updated_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.user_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null check (char_length(device_id) between 8 and 80),
  device_name text not null check (char_length(device_name) between 1 and 160),
  device_type text not null check (device_type in ('desktop', 'browser', 'mobile')),
  platform text not null default '',
  browser text not null default '',
  first_login_at timestamptz not null default now(),
  last_login_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  primary key (user_id, device_id)
);

create table public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  conversation_key text generated always as (
    case when sender_id::text < recipient_id::text
      then sender_id::text || ':' || recipient_id::text
      else recipient_id::text || ':' || sender_id::text
    end
  ) stored,
  check (sender_id <> recipient_id)
);

create index direct_messages_sender_created_idx on public.direct_messages(sender_id, created_at desc);
create index direct_messages_recipient_created_idx on public.direct_messages(recipient_id, created_at desc);
create index direct_messages_conversation_history_idx on public.direct_messages(conversation_key, created_at desc);
create index direct_messages_conversation_unread_idx on public.direct_messages(conversation_key, recipient_id, read_at) where read_at is null;

create or replace function public.get_direct_conversation_summaries()
returns table (peer_id uuid, last_message_id uuid, last_content text, last_created_at timestamptz, unread_count bigint)
language sql stable security invoker set search_path = public
as $$
  with ranked as (
    select dm.id, dm.content, dm.created_at, dm.sender_id, dm.recipient_id,
      row_number() over (partition by dm.conversation_key order by dm.created_at desc) as position,
      count(*) filter (where dm.recipient_id = auth.uid() and dm.read_at is null) over (partition by dm.conversation_key) as unread
    from public.direct_messages dm
    where auth.uid() in (dm.sender_id, dm.recipient_id)
  )
  select case when sender_id = auth.uid() then recipient_id else sender_id end, id, content, created_at, unread
  from ranked where position = 1 order by created_at desc;
$$;
grant execute on function public.get_direct_conversation_summaries() to authenticated;

create table public.friendships (
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);

create table public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.servers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  icon_url text,
  icon_color text not null default '#5865f2' check (icon_color in ('#5865f2','#0ea5e9','#14b8a6','#22c55e','#f59e0b','#f43f5e','#a855f7','#64748b')),
  owner_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.server_members (
  server_id uuid not null references public.servers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member')),
  joined_at timestamptz not null default now(),
  primary key (server_id, user_id)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  position integer not null default 0
);

create table public.channels (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  name text not null check (char_length(name) between 1 and 80),
  type text not null default 'text' check (type in ('text','voice')),
  position integer not null default 0,
  is_private boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 4000),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index messages_channel_time on public.messages(channel_id, created_at desc);

create table public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create table public.server_invites (
  code text primary key default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  server_id uuid not null references public.servers(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  max_uses integer check (max_uses is null or max_uses > 0),
  uses integer not null default 0
);

create table public.call_peers (
  channel_id uuid not null references public.channels(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  heartbeat_at timestamptz not null default now(),
  mic_muted boolean not null default false,
  deafened boolean not null default false,
  sharing_screen boolean not null default false,
  primary key(channel_id, user_id)
);
create table public.call_moderation (
  channel_id uuid not null references public.channels(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  muted_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);
create table public.call_signals (
  id bigint generated always as identity primary key,
  channel_id uuid not null references public.channels(id) on delete cascade,
  from_user uuid not null references public.profiles(id) on delete cascade,
  to_user uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('offer','answer','ice')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index call_signals_recipient on public.call_signals(to_user, id desc);

create or replace function public.is_server_member(target_server uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.server_members where server_id = target_server and user_id = auth.uid());
$$;
create or replace function public.can_manage_server(target_server uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.server_members where server_id = target_server and user_id = auth.uid() and role in ('owner','admin'));
$$;
create or replace function public.is_server_owner(target_server uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.servers where id = target_server and owner_id = auth.uid());
$$;
create or replace function public.can_read_channel(target_channel uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.channels c
    where c.id = target_channel and public.is_server_member(c.server_id)
      and (not c.is_private or public.can_manage_server(c.server_id))
  );
$$;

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

create or replace function public.on_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, username, display_name, account_type)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'username',''), split_part(new.email,'@',1), 'usuário'),
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name',''), split_part(new.email,'@',1), 'Usuário'),
    case when new.raw_user_meta_data ->> 'is_beta' = 'true' then 'beta' else 'email' end
  );
  return new;
end;
$$;

create or replace function public.activate_membership(p_plan text)
returns table (membership_plan text, membership_activated_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Faça login para adquirir um plano'; end if;
  if p_plan not in ('plus', 'pro') then raise exception 'Plano inválido'; end if;
  update public.profiles
    set membership_plan = p_plan,
        membership_activated_at = coalesce(membership_activated_at, now())
  where id = auth.uid();
  if not found then raise exception 'Perfil não encontrado'; end if;
  return query select p.membership_plan, p.membership_activated_at
    from public.profiles p where p.id = auth.uid();
end;
$$;
create trigger profile_on_signup after insert on auth.users
for each row execute function public.on_new_user();

create or replace function public.on_new_server() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.server_members(server_id,user_id,role) values(new.id,new.owner_id,'owner');
  insert into public.channels(server_id,name,type,position)
  values (new.id,'geral','text',0),(new.id,'avisos','text',1),(new.id,'Sala de estar','voice',2);
  return new;
end;
$$;
create trigger server_defaults after insert on public.servers
for each row execute function public.on_new_server();

create or replace function public.protect_server_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.owner_id is distinct from old.owner_id then raise exception 'Transferência de propriedade não disponível'; end if;
  return new;
end;
$$;
create trigger protect_server_owner before update on public.servers
for each row execute function public.protect_server_owner();

create or replace function public.protect_message_identity() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.author_id is distinct from old.author_id or new.channel_id is distinct from old.channel_id then
    raise exception 'Autor e canal não podem ser alterados';
  end if;
  new.edited_at = now();
  return new;
end;
$$;
create trigger protect_message_identity before update on public.messages
for each row execute function public.protect_message_identity();

create or replace function public.join_server_by_code(invite_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
  inserted_count integer;
begin
  if auth.uid() is null then raise exception 'Faça login para usar convites'; end if;
  select server_id into target from public.server_invites
  where code = invite_code and (expires_at is null or expires_at > now())
    and (max_uses is null or uses < max_uses)
  for update;
  if target is null then raise exception 'Convite inválido ou expirado'; end if;
  insert into public.server_members(server_id,user_id) values(target,auth.uid()) on conflict do nothing;
  get diagnostics inserted_count = row_count;
  if inserted_count > 0 then
    update public.server_invites set uses = uses + 1 where code = invite_code;
  end if;
  return target;
end;
$$;

alter table public.profiles enable row level security;
alter table public.user_devices enable row level security;
alter table public.direct_messages enable row level security;
alter table public.friendships enable row level security;
alter table public.user_blocks enable row level security;
alter table public.servers enable row level security;
alter table public.server_members enable row level security;
alter table public.categories enable row level security;
alter table public.channels enable row level security;
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;
alter table public.server_invites enable row level security;
alter table public.call_peers enable row level security;
alter table public.call_moderation enable row level security;
alter table public.call_signals enable row level security;

create policy "profiles_read" on public.profiles for select to authenticated using (true);
create policy "profiles_update_self" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "users read own devices" on public.user_devices for select to authenticated using (auth.uid() = user_id);
create policy "users register own devices" on public.user_devices for insert to authenticated with check (auth.uid() = user_id);
create policy "users update own devices" on public.user_devices for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "participants read direct messages" on public.direct_messages for select to authenticated using (auth.uid() in (sender_id, recipient_id));
create policy "users send direct messages" on public.direct_messages for insert to authenticated with check (auth.uid() = sender_id);
create policy "recipients mark direct messages read" on public.direct_messages for update to authenticated using (auth.uid() = recipient_id) with check (auth.uid() = recipient_id);
create policy "friends read their friendships" on public.friendships for select to authenticated using (auth.uid() in (user_a, user_b));
create policy "users create their friendships" on public.friendships for insert to authenticated with check (auth.uid() in (user_a, user_b));
create policy "friends remove their friendships" on public.friendships for delete to authenticated using (auth.uid() in (user_a, user_b));
create policy "users read their blocks" on public.user_blocks for select to authenticated using (auth.uid() = blocker_id);
create policy "users create their blocks" on public.user_blocks for insert to authenticated with check (auth.uid() = blocker_id);
create policy "users remove their blocks" on public.user_blocks for delete to authenticated using (auth.uid() = blocker_id);

create policy "servers_read_members" on public.servers for select to authenticated using (owner_id = auth.uid() or public.is_server_member(id));
create policy "servers_create" on public.servers for insert to authenticated with check (owner_id = auth.uid());
create policy "servers_update_managers" on public.servers for update to authenticated using (public.can_manage_server(id)) with check (public.can_manage_server(id));
create policy "servers_delete_owner" on public.servers for delete to authenticated using (owner_id = auth.uid());

create policy "members_read" on public.server_members for select to authenticated using (public.is_server_member(server_id));
create policy "members_add_by_manager" on public.server_members for insert to authenticated with check (public.can_manage_server(server_id) and role = 'member');
create policy "members_update_by_owner" on public.server_members for update to authenticated using (public.is_server_owner(server_id) and role <> 'owner') with check (public.is_server_owner(server_id) and role in ('admin','member'));
create policy "members_leave_or_kick" on public.server_members for delete to authenticated using (role <> 'owner' and (user_id = auth.uid() or public.is_server_owner(server_id)));

create policy "categories_read" on public.categories for select to authenticated using (public.is_server_member(server_id));
create policy "categories_manage" on public.categories for all to authenticated using (public.can_manage_server(server_id)) with check (public.can_manage_server(server_id));
create policy "channels_read" on public.channels for select to authenticated using (public.can_read_channel(id));
create policy "channels_manage" on public.channels for all to authenticated using (public.can_manage_server(server_id)) with check (public.can_manage_server(server_id));

create policy "messages_read" on public.messages for select to authenticated using (public.can_read_channel(channel_id));
create policy "messages_create" on public.messages for insert to authenticated with check (
  author_id = auth.uid() and public.can_read_channel(channel_id)
  and exists(select 1 from public.channels where id = channel_id and type = 'text')
);
create policy "messages_edit" on public.messages for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "messages_delete" on public.messages for delete to authenticated using (author_id = auth.uid() or exists(
  select 1 from public.channels c where c.id = channel_id and public.can_manage_server(c.server_id)
));

create policy "message_reactions_read" on public.message_reactions for select to authenticated using (
  exists (select 1 from public.messages m where m.id = message_id and public.can_read_channel(m.channel_id))
);
create policy "message_reactions_create" on public.message_reactions for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.messages m where m.id = message_id and public.can_read_channel(m.channel_id))
);
create policy "message_reactions_remove" on public.message_reactions for delete to authenticated using (user_id = auth.uid());

create policy "invites_read_members" on public.server_invites for select to authenticated using (public.is_server_member(server_id));
create policy "invites_create_members" on public.server_invites for insert to authenticated with check (created_by = auth.uid() and public.is_server_member(server_id));
create policy "invites_delete_managers" on public.server_invites for delete to authenticated using (public.can_manage_server(server_id));

create policy "call_peers_read" on public.call_peers for select to authenticated using (public.can_read_channel(channel_id));
create policy "call_peers_join" on public.call_peers for insert to authenticated with check (user_id = auth.uid() and public.can_read_channel(channel_id));
create policy "call_peers_heartbeat" on public.call_peers for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_read_channel(channel_id));
create policy "call_peers_leave" on public.call_peers for delete to authenticated using (user_id = auth.uid());
create policy "call_moderation_read" on public.call_moderation for select to authenticated using (public.can_read_channel(channel_id));
create policy "call_signals_read" on public.call_signals for select to authenticated using (to_user = auth.uid() and public.can_read_channel(channel_id));
create policy "call_signals_send" on public.call_signals for insert to authenticated with check (
  from_user = auth.uid() and public.can_read_channel(channel_id)
  and exists(select 1 from public.call_peers p where p.channel_id = call_signals.channel_id and p.user_id = to_user)
);

revoke all on function public.join_server_by_code(text) from public, anon;
revoke all on function public.set_call_moderation_mute(uuid, uuid, boolean) from public, anon;
revoke all on function public.activate_membership(text) from public, anon;
grant execute on function public.join_server_by_code(text) to authenticated;
grant execute on function public.set_call_moderation_mute(uuid, uuid, boolean) to authenticated;
grant execute on function public.activate_membership(text) to authenticated;
grant execute on function public.is_server_member(uuid) to authenticated;
grant execute on function public.can_manage_server(uuid) to authenticated;
grant execute on function public.is_server_owner(uuid) to authenticated;
grant execute on function public.can_read_channel(uuid) to authenticated;
grant select, insert, update, delete on public.profiles, public.user_devices, public.direct_messages, public.servers, public.server_members,
  public.categories, public.channels, public.messages, public.server_invites,
  public.call_peers, public.call_signals to authenticated;
grant select, insert, delete on public.message_reactions to authenticated;
grant select, insert, delete on public.friendships to authenticated;
grant select, insert, delete on public.user_blocks to authenticated;
grant select, insert, delete on public.stories to authenticated;
revoke all on public.call_moderation from public, anon, authenticated;
grant select on public.call_moderation to authenticated;
grant usage on sequence public.call_signals_id_seq to authenticated;

alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.message_reactions;
alter publication supabase_realtime add table public.profiles;
alter publication supabase_realtime add table public.direct_messages;
alter publication supabase_realtime add table public.call_peers;
alter publication supabase_realtime add table public.call_moderation;
alter publication supabase_realtime add table public.call_signals;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 10485760, array['image/png','image/jpeg','image/gif'])
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
create policy "avatars_public_read" on storage.objects for select to public using (bucket_id = 'avatars');
create policy "avatars_self_upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
);

-- Recursos de anexos e enquetes (ver migração 20261125_chat_attachments_polls.sql)
-- Mensagens com arquivos privados e enquetes votáveis.
alter table public.messages
  add column if not exists kind text not null default 'text',
  add column if not exists attachment_path text,
  add column if not exists attachment_name text,
  add column if not exists attachment_kind text,
  add column if not exists attachment_mime text,
  add column if not exists attachment_size integer;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'messages_kind_check') then
    alter table public.messages add constraint messages_kind_check check (kind in ('text', 'poll'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'messages_attachment_check') then
    alter table public.messages add constraint messages_attachment_check check (
      attachment_path is null or (
        kind = 'text' and attachment_name is not null and attachment_kind in ('photo', 'document')
        and attachment_mime is not null and attachment_size between 1 and 10485760
      )
    );
  end if;
end $$;

create table if not exists public.message_poll_options (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 100),
  position smallint not null check (position between 0 and 4),
  unique (message_id, position),
  unique (id, message_id)
);
create index if not exists message_poll_options_message_id on public.message_poll_options(message_id);

create table if not exists public.message_poll_votes (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  option_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id),
  foreign key (option_id, message_id) references public.message_poll_options(id, message_id) on delete cascade
);
create index if not exists message_poll_votes_option_id on public.message_poll_votes(option_id);
alter table public.message_poll_options enable row level security;
alter table public.message_poll_votes enable row level security;

drop policy if exists "poll_options_read" on public.message_poll_options;
create policy "poll_options_read" on public.message_poll_options for select to authenticated using (
  exists (select 1 from public.messages m where m.id = message_id and public.can_read_channel(m.channel_id))
);
drop policy if exists "poll_options_create" on public.message_poll_options;
create policy "poll_options_create" on public.message_poll_options for insert to authenticated with check (
  exists (select 1 from public.messages m where m.id = message_id and m.author_id = auth.uid()
    and m.kind = 'poll' and public.can_read_channel(m.channel_id))
);
drop policy if exists "poll_votes_read" on public.message_poll_votes;
create policy "poll_votes_read" on public.message_poll_votes for select to authenticated using (
  exists (select 1 from public.messages m where m.id = message_id and public.can_read_channel(m.channel_id))
);
drop policy if exists "poll_votes_create" on public.message_poll_votes;
create policy "poll_votes_create" on public.message_poll_votes for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.messages m where m.id = message_id
    and m.kind = 'poll' and public.can_read_channel(m.channel_id))
);
drop policy if exists "poll_votes_change" on public.message_poll_votes;
create policy "poll_votes_change" on public.message_poll_votes for update to authenticated using (
  user_id = auth.uid() and exists (select 1 from public.messages m where m.id = message_id and public.can_read_channel(m.channel_id))
) with check (
  user_id = auth.uid() and exists (select 1 from public.messages m where m.id = message_id
    and m.kind = 'poll' and public.can_read_channel(m.channel_id))
);
drop policy if exists "poll_votes_remove" on public.message_poll_votes;
create policy "poll_votes_remove" on public.message_poll_votes for delete to authenticated using (user_id = auth.uid());

grant select, insert on public.message_poll_options to authenticated;
grant select, insert, update, delete on public.message_poll_votes to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('chat-attachments', 'chat-attachments', false, 10485760, array[
  'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain', 'application/vnd.oasis.opendocument.text', 'application/rtf'
]) on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "chat_attachments_read" on storage.objects;
create policy "chat_attachments_read" on storage.objects for select to authenticated using (
  bucket_id = 'chat-attachments' and public.can_read_channel(((storage.foldername(name))[1])::uuid)
);
drop policy if exists "chat_attachments_upload" on storage.objects;
create policy "chat_attachments_upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'chat-attachments' and (storage.foldername(name))[2] = auth.uid()::text
  and public.can_read_channel(((storage.foldername(name))[1])::uuid)
  and exists (select 1 from public.channels c where c.id = ((storage.foldername(name))[1])::uuid and c.type = 'text')
);
drop policy if exists "chat_attachments_remove" on storage.objects;
create policy "chat_attachments_remove" on storage.objects for delete to authenticated using (
  bucket_id = 'chat-attachments' and (storage.foldername(name))[2] = auth.uid()::text
);

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_poll_options') then
    alter publication supabase_realtime add table public.message_poll_options;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_poll_votes') then
    alter publication supabase_realtime add table public.message_poll_votes;
  end if;
end $$;

