-- Corrige a política de upload: a verificação antiga usava o nome do canal no lugar do id da pasta.
-- can_read_channel já garante que o canal existe e que o usuário pode acessá-lo.
drop policy if exists "chat_attachments_upload" on storage.objects;
create policy "chat_attachments_upload" on storage.objects for insert to authenticated
with check (
  bucket_id = 'chat-attachments'
  and (storage.foldername(name))[2] = (auth.uid())::text
  and public.can_read_channel(((storage.foldername(name))[1])::uuid)
);
