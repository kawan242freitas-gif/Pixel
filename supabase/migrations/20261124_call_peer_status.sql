alter table public.call_peers
  add column mic_muted boolean not null default false,
  add column deafened boolean not null default false,
  add column sharing_screen boolean not null default false;
