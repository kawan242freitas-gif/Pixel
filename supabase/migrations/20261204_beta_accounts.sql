-- Contas beta/login alternativo são usuários reais do Supabase Auth.
-- O endereço sintético só serve para manter o fluxo sem e-mail na UI.
alter table public.profiles
  add column if not exists account_type text not null default 'email';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_account_type_format') then
    alter table public.profiles add constraint profiles_account_type_format
      check (account_type in ('email', 'beta'));
  end if;
end $$;

create or replace function public.on_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, username, display_name, account_type)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'username',''), split_part(new.email,'@',1), 'usuário'),
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name',''), split_part(new.email,'@',1), 'Usuário'),
    case when new.raw_user_meta_data ->> 'is_beta' = 'true' then 'beta' else 'email' end
  );
  return new;
end;
$$;
