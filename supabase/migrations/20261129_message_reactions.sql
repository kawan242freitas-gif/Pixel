create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

alter table public.message_reactions enable row level security;

create policy "message_reactions_read" on public.message_reactions for select to authenticated using (
  exists (select 1 from public.messages m where m.id = message_id and public.can_read_channel(m.channel_id))
);
create policy "message_reactions_create" on public.message_reactions for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.messages m where m.id = message_id and public.can_read_channel(m.channel_id))
);
create policy "message_reactions_remove" on public.message_reactions for delete to authenticated using (user_id = auth.uid());

grant select, insert, delete on public.message_reactions to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions') then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;
