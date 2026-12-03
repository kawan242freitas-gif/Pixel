create table if not exists public.message_pins (
  message_id uuid primary key references public.messages(id) on delete cascade,
  channel_id uuid not null references public.channels(id) on delete cascade,
  pinned_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists message_pins_channel_created on public.message_pins(channel_id, created_at desc);
alter table public.message_pins enable row level security;

drop policy if exists "message_pins_read" on public.message_pins;
create policy "message_pins_read" on public.message_pins for select to authenticated using (public.can_read_channel(channel_id));
drop policy if exists "message_pins_create" on public.message_pins;
create policy "message_pins_create" on public.message_pins for insert to authenticated with check (
  pinned_by = auth.uid() and exists (
    select 1 from public.messages m
    where m.id = message_id and m.channel_id = channel_id
      and (m.author_id = auth.uid() or public.can_manage_server((select c.server_id from public.channels c where c.id = channel_id)))
  )
);
drop policy if exists "message_pins_remove" on public.message_pins;
create policy "message_pins_remove" on public.message_pins for delete to authenticated using (
  pinned_by = auth.uid() or public.can_manage_server((select c.server_id from public.channels c where c.id = channel_id))
);

grant select, insert, delete on public.message_pins to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_pins') then
    alter publication supabase_realtime add table public.message_pins;
  end if;
end $$;
