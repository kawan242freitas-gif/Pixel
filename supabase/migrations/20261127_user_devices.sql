create table if not exists public.user_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null check (char_length(device_id) between 8 and 80),
  device_name text not null check (char_length(device_name) between 1 and 160),
  device_type text not null check (device_type in ('desktop', 'browser', 'mobile')),
  platform text not null default '',
  browser text not null default '',
  first_login_at timestamptz not null default now(),
  last_login_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  primary key (user_id, device_id)
);

alter table public.user_devices enable row level security;

drop policy if exists "users read own devices" on public.user_devices;
create policy "users read own devices" on public.user_devices for select using (auth.uid() = user_id);
drop policy if exists "users register own devices" on public.user_devices;
create policy "users register own devices" on public.user_devices for insert with check (auth.uid() = user_id);
drop policy if exists "users update own devices" on public.user_devices;
create policy "users update own devices" on public.user_devices for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update on public.user_devices to authenticated;
