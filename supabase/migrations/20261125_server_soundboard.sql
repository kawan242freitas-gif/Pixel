-- Execute no SQL Editor do projeto Supabase do POLCORD.
create table if not exists public.server_sounds (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  emoji text check (char_length(emoji) <= 16),
  storage_path text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists server_sounds_server_created on public.server_sounds(server_id, created_at desc);
alter table public.server_sounds enable row level security;
grant select, insert, delete on public.server_sounds to authenticated;
drop policy if exists "server_sounds_read" on public.server_sounds;
create policy "server_sounds_read" on public.server_sounds for select to authenticated
  using (public.is_server_member(server_id));
drop policy if exists "server_sounds_add" on public.server_sounds;
create policy "server_sounds_add" on public.server_sounds for insert to authenticated
  with check (uploaded_by = auth.uid() and public.can_manage_server(server_id)
    and storage_path like server_id::text || '/%');
drop policy if exists "server_sounds_remove" on public.server_sounds;
create policy "server_sounds_remove" on public.server_sounds for delete to authenticated
  using (public.can_manage_server(server_id));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('server-sounds', 'server-sounds', false, 2097152,
  array['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg','audio/webm'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "server_sounds_file_read" on storage.objects;
create policy "server_sounds_file_read" on storage.objects for select to authenticated
  using (bucket_id = 'server-sounds'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.is_server_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "server_sounds_file_add" on storage.objects;
create policy "server_sounds_file_add" on storage.objects for insert to authenticated
  with check (bucket_id = 'server-sounds'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.can_manage_server(((storage.foldername(name))[1])::uuid));
drop policy if exists "server_sounds_file_remove" on storage.objects;
create policy "server_sounds_file_remove" on storage.objects for delete to authenticated
  using (bucket_id = 'server-sounds'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.can_manage_server(((storage.foldername(name))[1])::uuid));

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'server_sounds') then
    alter publication supabase_realtime add table public.server_sounds;
  end if;
end $$;
