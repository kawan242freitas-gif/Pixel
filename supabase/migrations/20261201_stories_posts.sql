-- Histórias postadas: persisted no banco com expiração de 24h.
create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  media_url text not null,
  caption text,
  storage_path text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);
create index if not exists stories_user_created_idx on public.stories (user_id, created_at desc);
alter table public.stories enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='stories' and policyname='stories_select') then
    create policy stories_select on public.stories for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='stories' and policyname='stories_insert') then
    create policy stories_insert on public.stories for insert to authenticated with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='stories' and policyname='stories_delete') then
    create policy stories_delete on public.stories for delete to authenticated using (auth.uid() = user_id);
  end if;
end $$;
alter table public.stories replica identity full;
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='stories') then
    alter publication supabase_realtime add table public.stories;
  end if;
end $$;

-- Bucket público de imagens de histórias.
insert into storage.buckets (id, name, public) values ('stories', 'stories', true) on conflict (id) do nothing;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='stories_storage_read') then
    create policy stories_storage_read on storage.objects for select using (bucket_id = 'stories');
  end if;
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='stories_storage_insert') then
    create policy stories_storage_insert on storage.objects for insert to authenticated with check (bucket_id = 'stories' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='stories_storage_delete') then
    create policy stories_storage_delete on storage.objects for delete to authenticated using (bucket_id = 'stories' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
end $$;
