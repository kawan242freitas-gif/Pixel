alter table public.servers
  add column if not exists description text,
  add column if not exists features jsonb not null default '[]'::jsonb,
  add column if not exists games jsonb not null default '[]'::jsonb,
  add column if not exists private_profile boolean not null default false,
  add column if not exists tag text,
  add column if not exists tag_badge text,
  add column if not exists tag_color text;

alter table public.servers add constraint servers_tag_length check (tag is null or char_length(tag) <= 4);

create table if not exists public.server_emojis (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 32),
  storage_path text not null unique,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists server_emojis_server_created on public.server_emojis(server_id, created_at desc);
alter table public.server_emojis enable row level security;
grant select, insert, delete on public.server_emojis to authenticated;

drop policy if exists "server_emojis_read" on public.server_emojis;
create policy "server_emojis_read" on public.server_emojis for select to authenticated
  using (public.is_server_member(server_id));
drop policy if exists "server_emojis_add" on public.server_emojis;
create policy "server_emojis_add" on public.server_emojis for insert to authenticated
  with check (uploaded_by = auth.uid() and public.can_manage_server(server_id)
    and storage_path like server_id::text || '/%');
drop policy if exists "server_emojis_remove" on public.server_emojis;
create policy "server_emojis_remove" on public.server_emojis for delete to authenticated
  using (public.can_manage_server(server_id));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('server-emojis', 'server-emojis', false, 2097152,
  array['image/png','image/gif','image/webp','image/jpeg'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "server_emojis_file_read" on storage.objects;
create policy "server_emojis_file_read" on storage.objects for select to authenticated
  using (bucket_id = 'server-emojis'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.is_server_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "server_emojis_file_add" on storage.objects;
create policy "server_emojis_file_add" on storage.objects for insert to authenticated
  with check (bucket_id = 'server-emojis'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.can_manage_server(((storage.foldername(name))[1])::uuid));
drop policy if exists "server_emojis_file_remove" on storage.objects;
create policy "server_emojis_file_remove" on storage.objects for delete to authenticated
  using (bucket_id = 'server-emojis'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.can_manage_server(((storage.foldername(name))[1])::uuid));

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'server_emojis') then
    alter publication supabase_realtime add table public.server_emojis;
  end if;
end $$;
