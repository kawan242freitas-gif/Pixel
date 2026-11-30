-- Regra global: o dono do servidor está acima de qualquer cargo.

create or replace function public.is_server_owner(target_server uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.server_members m
    where m.server_id = target_server
      and m.user_id = auth.uid()
      and m.role = 'owner'
  );
$$;

grant execute on function public.is_server_owner(uuid) to authenticated;

create or replace function public.can_manage_server(target_server uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select public.is_server_owner(target_server)
    or exists (
      select 1 from public.server_members m
      where m.server_id = target_server
        and m.user_id = auth.uid()
        and (m.role = 'admin' or exists (
          select 1 from public.member_roles mr
          join public.roles r on r.id = mr.role_id
          where mr.user_id = auth.uid()
            and r.server_id = target_server
            and (coalesce((r.permissions->>'administrator')::boolean, false)
              or coalesce((r.permissions->>'manage_guild')::boolean, false))
        ))
    );
$$;

comment on function public.is_server_owner(uuid) is 'Dono do servidor: ignora hierarquia e permissões de cargo.';
