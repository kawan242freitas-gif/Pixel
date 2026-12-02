-- Garante replica identity full para eventos DELETE/UPDATE filtrados no Realtime.
alter table public.server_members replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'server_members'
  ) then
    alter publication supabase_realtime add table public.server_members;
  end if;
end $$;
