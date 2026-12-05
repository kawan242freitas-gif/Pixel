-- Uma chave canônica permite localizar histórico, prévia e não lidas com o mesmo índice.
-- Ela não pode ser UNIQUE por linha: uma conversa naturalmente possui várias mensagens.
alter table public.direct_messages
  add column if not exists conversation_key text generated always as (
    case when sender_id::text < recipient_id::text
      then sender_id::text || ':' || recipient_id::text
      else recipient_id::text || ':' || sender_id::text
    end
  ) stored;

create index if not exists direct_messages_conversation_history_idx
  on public.direct_messages (conversation_key, created_at desc);

create index if not exists direct_messages_conversation_unread_idx
  on public.direct_messages (conversation_key, recipient_id, read_at)
  where read_at is null;

create or replace function public.get_direct_conversation_summaries()
returns table (
  peer_id uuid,
  last_message_id uuid,
  last_content text,
  last_created_at timestamptz,
  unread_count bigint
)
as $function$
  with ranked as (
    select dm.id,
      dm.content,
      dm.created_at,
      dm.sender_id,
      dm.recipient_id,
      row_number() over (partition by dm.conversation_key order by dm.created_at desc) as position,
      count(*) filter (where dm.recipient_id = auth.uid() and dm.read_at is null)
        over (partition by dm.conversation_key) as unread
    from public.direct_messages dm
    where auth.uid() in (dm.sender_id, dm.recipient_id)
  )
  select case when sender_id = auth.uid() then recipient_id else sender_id end,
    id,
    content,
    created_at,
    unread
  from ranked
  where position = 1
  order by created_at desc;
$function$
language sql
stable
security invoker
set search_path = public;

grant execute on function public.get_direct_conversation_summaries() to authenticated;
