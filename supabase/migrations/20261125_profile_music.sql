alter table public.profiles
  add column if not exists music_video_id text,
  add column if not exists music_title text,
  add column if not exists music_channel text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_music_video_id_format') then
    alter table public.profiles add constraint profiles_music_video_id_format
      check (music_video_id is null or music_video_id ~ '^[A-Za-z0-9_-]{11}$');
  end if;
end $$;
