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
