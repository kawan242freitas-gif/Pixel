alter table public.profiles
  add column if not exists music_start_seconds integer not null default 0,
  add column if not exists music_duration_seconds integer,
  add column if not exists music_lyrics_override text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_music_start_range') then
    alter table public.profiles add constraint profiles_music_start_range
      check (music_start_seconds between 0 and 86400);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_music_duration_range') then
    alter table public.profiles add constraint profiles_music_duration_range
      check (music_duration_seconds is null or music_duration_seconds between 1 and 86400);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_music_lyrics_limit') then
    alter table public.profiles add constraint profiles_music_lyrics_limit
      check (music_lyrics_override is null or char_length(music_lyrics_override) <= 12000);
  end if;
end $$;
