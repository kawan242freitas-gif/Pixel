-- Torna pronome, tag e bio visíveis nos previews públicos dos membros.
alter table public.profiles
  add column if not exists pronouns text,
  add column if not exists profile_tag text,
  add column if not exists bio text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_pronouns_length') then
    alter table public.profiles add constraint profiles_pronouns_length
      check (pronouns is null or char_length(pronouns) <= 32);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_profile_tag_length') then
    alter table public.profiles add constraint profiles_profile_tag_length
      check (profile_tag is null or char_length(profile_tag) <= 12);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_bio_length') then
    alter table public.profiles add constraint profiles_bio_length
      check (bio is null or char_length(bio) <= 300);
  end if;
end $$;
