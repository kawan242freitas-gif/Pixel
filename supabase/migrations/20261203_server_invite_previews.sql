create or replace function public.get_server_invite_preview(invite_code text)
returns table (
  code text,
  server_id uuid,
  name text,
  icon_url text,
  icon_color text,
  banner_url text,
  member_count integer,
  online_count integer,
  created_at timestamptz,
  is_member boolean
)
language sql
security definer
set search_path = public
as $$
  select i.code,
    s.id,
    s.name,
    s.icon_url,
    s.icon_color,
    to_jsonb(s)->>'banner_url',
    (select count(*)::integer from public.server_members sm where sm.server_id = s.id),
    (select count(*)::integer from public.server_members sm join public.profiles p on p.id = sm.user_id where sm.server_id = s.id and p.status = 'online'),
    s.created_at,
    exists(select 1 from public.server_members mine where mine.server_id = s.id and mine.user_id = auth.uid())
  from public.server_invites i
  join public.servers s on s.id = i.server_id
  where i.code = invite_code
    and (i.expires_at is null or i.expires_at > now())
    and (i.max_uses is null or i.uses < i.max_uses);
$$;

grant execute on function public.get_server_invite_preview(text) to authenticated;
