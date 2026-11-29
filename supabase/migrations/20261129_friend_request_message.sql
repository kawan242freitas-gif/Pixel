alter table public.friend_requests
  add column if not exists message text;

alter table public.friend_requests
  add constraint friend_requests_message_length check (char_length(coalesce(message, '')) <= 120);
