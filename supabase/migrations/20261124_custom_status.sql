alter table public.profiles
  add column if not exists custom_status text,
  add column if not exists custom_status_emoji text,
  add column if not exists custom_status_expires_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_custom_status_length') then
    alter table public.profiles add constraint profiles_custom_status_length check (char_length(custom_status) <= 128);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_custom_status_emoji_length') then
    alter table public.profiles add constraint profiles_custom_status_emoji_length check (char_length(custom_status_emoji) <= 16);
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles') then
    alter publication supabase_realtime add table public.profiles;
  end if;
end $$;
