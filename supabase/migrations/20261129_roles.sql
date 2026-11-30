create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  color text not null default '#99aab5',
  position integer not null default 0,
  permissions jsonb not null default '{}'::jsonb,
  hoist boolean not null default false,
  mentionable boolean not null default false,
  icon_url text,
  is_everyone boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists roles_everyone_unique on public.roles(server_id) where is_everyone;
create index if not exists roles_server_position on public.roles(server_id, position desc);

create table if not exists public.member_roles (
  server_id uuid not null references public.servers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

create index if not exists member_roles_server on public.member_roles(server_id, user_id);

alter table public.roles enable row level security;
alter table public.member_roles enable row level security;
grant select, insert, update, delete on public.roles, public.member_roles to authenticated;

drop policy if exists "roles_read" on public.roles;
create policy "roles_read" on public.roles for select to authenticated
  using (public.is_server_member(server_id));
drop policy if exists "roles_manage" on public.roles;
create policy "roles_manage" on public.roles for all to authenticated
  using (public.can_manage_server(server_id)) with check (public.can_manage_server(server_id));

drop policy if exists "member_roles_read" on public.member_roles;
create policy "member_roles_read" on public.member_roles for select to authenticated
  using (public.is_server_member(server_id));
drop policy if exists "member_roles_manage" on public.member_roles;
create policy "member_roles_manage" on public.member_roles for all to authenticated
  using (public.can_manage_server(server_id)) with check (public.can_manage_server(server_id));

create or replace function public.can_manage_server(target_server uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.server_members m
    where m.server_id = target_server and m.user_id = auth.uid()
      and (m.role in ('owner', 'admin') or exists (
        select 1 from public.member_roles mr
        join public.roles r on r.id = mr.role_id
        where mr.user_id = auth.uid() and r.server_id = target_server
          and (coalesce((r.permissions->>'administrator')::boolean, false)
            or coalesce((r.permissions->>'manage_guild')::boolean, false))
      ))
  );
$$;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'roles') then
    alter publication supabase_realtime add table public.roles;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'member_roles') then
    alter publication supabase_realtime add table public.member_roles;
  end if;
end $$;
