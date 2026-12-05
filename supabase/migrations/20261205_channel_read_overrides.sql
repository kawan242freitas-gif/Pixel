-- Keep all read policies (channels, messages, attachments and calls) on the
-- same authorization decision. Existing memberships and manager access remain intact.
create or replace function public.can_read_channel(target_channel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when not public.is_server_member(c.server_id) then false
      when public.can_manage_server(c.server_id) then true
      else coalesce(
        rule.member_allow,
        rule.roles_allow,
        rule.roles_deny,
        rule.everyone_allow,
        not c.is_private
      )
    end
    from public.channels c
    cross join lateral (
      select
        (array_agg(rule_state.allowed order by rule_state.position desc) filter
          (where rule_state.kind = '1' and rule_state.subject = auth.uid()::text))[1] as member_allow,
        case when bool_or(rule_state.allowed) filter (where rule_state.assigned) then true end as roles_allow,
        case when bool_or(not rule_state.allowed) filter (where rule_state.assigned) then false end as roles_deny,
        (array_agg(rule_state.allowed order by rule_state.position desc) filter
          (where rule_state.kind = '0' and rule_state.subject = '0'))[1] as everyone_allow
      from (
        select entry->>'id' subject, entry->>'type' kind, position,
          case
            when (mask.allow_bits & 1024) <> 0 then true
            when (mask.deny_bits & 1024) <> 0 then false
          end as allowed,
          (entry->>'type' = '0' and exists (
            select 1
            from public.member_roles mr join public.roles r on r.id = mr.role_id
            where mr.user_id = auth.uid() and mr.server_id = c.server_id
              and r.server_id = c.server_id and not r.is_everyone
              and r.id::text = entry->>'id'
          )) as assigned
        from jsonb_array_elements(
          case when jsonb_typeof(c.permission_overwrites) = 'array' then c.permission_overwrites else '[]'::jsonb end
        ) with ordinality as overwrites(entry, position)
        cross join lateral (
          select
            case when entry->>'allow' ~ '^[0-9]{1,19}$'
              then mod((entry->>'allow')::numeric, 2048)::bigint else 0 end as allow_bits,
            case when entry->>'deny' ~ '^[0-9]{1,19}$'
              then mod((entry->>'deny')::numeric, 2048)::bigint else 0 end as deny_bits
        ) mask
      ) rule_state
      where rule_state.allowed is not null
    ) rule
    where c.id = target_channel
  ), false);
$$;

revoke execute on function public.can_read_channel(uuid) from public;
grant execute on function public.can_read_channel(uuid) to authenticated;
