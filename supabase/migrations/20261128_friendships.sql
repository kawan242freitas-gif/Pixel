create table if not exists public.friendships (
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);

alter table public.friendships enable row level security;

drop policy if exists "friends read their friendships" on public.friendships;
create policy "friends read their friendships" on public.friendships for select to authenticated
using (auth.uid() in (user_a, user_b));

drop policy if exists "users create their friendships" on public.friendships;
create policy "users create their friendships" on public.friendships for insert to authenticated
with check (auth.uid() in (user_a, user_b));

drop policy if exists "friends remove their friendships" on public.friendships;
create policy "friends remove their friendships" on public.friendships for delete to authenticated
using (auth.uid() in (user_a, user_b));

grant select, insert, delete on public.friendships to authenticated;

create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

alter table public.user_blocks enable row level security;

drop policy if exists "users read their blocks" on public.user_blocks;
create policy "users read their blocks" on public.user_blocks for select to authenticated
using (auth.uid() = blocker_id);

drop policy if exists "users create their blocks" on public.user_blocks;
create policy "users create their blocks" on public.user_blocks for insert to authenticated
with check (auth.uid() = blocker_id);

drop policy if exists "users remove their blocks" on public.user_blocks;
create policy "users remove their blocks" on public.user_blocks for delete to authenticated
using (auth.uid() = blocker_id);

grant select, insert, delete on public.user_blocks to authenticated;
