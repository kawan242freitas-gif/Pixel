-- Permite enviar o ícone do servidor na pasta avatars/<server_id>/...
-- A política antiga só aceitava pastas com o id do usuário (foto de perfil).
drop policy if exists "avatars_server_upload" on storage.objects;
create policy "avatars_server_upload" on storage.objects for insert to authenticated
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and public.can_manage_server(((storage.foldername(name))[1])::uuid)
);
