-- Figurinhas são mensagens com anexo do tipo sticker, renderizadas em 160x160 no chat.
alter table public.messages drop constraint if exists messages_attachment_check;
alter table public.messages add constraint messages_attachment_check
  check ((
    attachment_path is null
  ) or (
    kind = 'text'
    and attachment_name is not null
    and attachment_kind in ('photo', 'document', 'sticker')
    and attachment_mime is not null
    and attachment_size >= 1
    and attachment_size <= 10485760
  ));
