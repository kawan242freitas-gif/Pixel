alter table public.profiles
  add column if not exists music_progress_seconds integer not null default 0,
  add column if not exists music_is_playing boolean not null default false;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_music_progress_range') then
    alter table public.profiles add constraint profiles_music_progress_range
      check (music_progress_seconds between 0 and 86400);
  end if;
end $$;
