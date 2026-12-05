alter table public.profiles
  add column if not exists membership_plan text not null default 'free',
  add column if not exists membership_activated_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_membership_plan_format') then
    alter table public.profiles add constraint profiles_membership_plan_format
      check (membership_plan in ('free', 'plus', 'pro'));
  end if;
end $$;

create or replace function public.activate_membership(p_plan text)
returns table (membership_plan text, membership_activated_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Faça login para adquirir um plano';
  end if;
  if p_plan not in ('plus', 'pro') then
    raise exception 'Plano inválido';
  end if;

  update public.profiles
    set membership_plan = p_plan,
        membership_activated_at = coalesce(membership_activated_at, now())
  where id = auth.uid();

  if not found then
    raise exception 'Perfil não encontrado';
  end if;

  return query
    select p.membership_plan, p.membership_activated_at
    from public.profiles p
    where p.id = auth.uid();
end;
$$;

revoke all on function public.activate_membership(text) from public, anon;
grant execute on function public.activate_membership(text) to authenticated;
