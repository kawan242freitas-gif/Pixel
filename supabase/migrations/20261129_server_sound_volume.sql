alter table public.server_sounds
  add column if not exists volume real not null default 0.8;
