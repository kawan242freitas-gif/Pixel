alter table public.servers
  add column if not exists icon_color text not null default '#5865f2';

alter table public.servers
  drop constraint if exists servers_icon_color_check;

alter table public.servers
  add constraint servers_icon_color_check
  check (icon_color in ('#5865f2','#0ea5e9','#14b8a6','#22c55e','#f59e0b','#f43f5e','#a855f7','#64748b'));
