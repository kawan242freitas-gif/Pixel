alter table public.profiles
  add column if not exists activity_name text,
  add column if not exists activity_details text,
  add column if not exists activity_started_at timestamptz,
  add column if not exists activity_updated_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_activity_name_limit') then
    alter table public.profiles add constraint profiles_activity_name_limit
      check (activity_name is null or char_length(activity_name) <= 80);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_activity_details_limit') then
    alter table public.profiles add constraint profiles_activity_details_limit
      check (activity_details is null or char_length(activity_details) <= 120);
  end if;
end $$;
