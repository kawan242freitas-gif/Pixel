alter table public.profiles
  add column if not exists music_provider text not null default 'youtube',
  add column if not exists music_spotify_id text,
  add column if not exists music_image_url text,
  add column if not exists music_external_url text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_music_provider_format') then
    alter table public.profiles add constraint profiles_music_provider_format
      check (music_provider in ('youtube', 'spotify'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_music_spotify_id_format') then
    alter table public.profiles add constraint profiles_music_spotify_id_format
      check (music_spotify_id is null or music_spotify_id ~ '^[A-Za-z0-9]{10,40}$');
  end if;
end $$;
