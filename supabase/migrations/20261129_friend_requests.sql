create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (requester_id, addressee_id)
);

alter table public.friend_requests enable row level security;

drop policy if exists "friend requests read by participants" on public.friend_requests;
create policy "friend requests read by participants" on public.friend_requests for select to authenticated
using (auth.uid() in (requester_id, addressee_id));

drop policy if exists "users send friend requests" on public.friend_requests;
create policy "users send friend requests" on public.friend_requests for insert to authenticated
with check (auth.uid() = requester_id and requester_id <> addressee_id);

drop policy if exists "addressees answer friend requests" on public.friend_requests;
create policy "addressees answer friend requests" on public.friend_requests for update to authenticated
using (auth.uid() = addressee_id and status = 'pending')
with check (status in ('accepted', 'declined'));

drop policy if exists "participants remove friend requests" on public.friend_requests;
create policy "participants remove friend requests" on public.friend_requests for delete to authenticated
using (auth.uid() in (requester_id, addressee_id));

grant select, insert, update, delete on public.friend_requests to authenticated;

create or replace function public.apply_friend_request_answer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'accepted' and old.status = 'pending' then
    insert into public.friendships (user_a, user_b)
    values (least(new.requester_id, new.addressee_id), greatest(new.requester_id, new.addressee_id))
    on conflict do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists friend_request_answer on public.friend_requests;
create trigger friend_request_answer
after update of status on public.friend_requests
for each row execute function public.apply_friend_request_answer();

create or replace function public.clear_friend_requests_after_friendship_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.friend_requests
  where (requester_id = old.user_a and addressee_id = old.user_b)
     or (requester_id = old.user_b and addressee_id = old.user_a);
  return old;
end;
$$;

drop trigger if exists friendship_removed on public.friendships;
create trigger friendship_removed
after delete on public.friendships
for each row execute function public.clear_friend_requests_after_friendship_delete();

revoke all on function public.apply_friend_request_answer() from public, anon, authenticated;
revoke all on function public.clear_friend_requests_after_friendship_delete() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friend_requests'
  ) then
    alter publication supabase_realtime add table public.friend_requests;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friendships'
  ) then
    alter publication supabase_realtime add table public.friendships;
  end if;
end;
$$;
