alter table public.profiles add column if not exists music_clip_seconds integer not null default 30 check (music_clip_seconds between 1 and 30);
