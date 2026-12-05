alter table public.direct_messages add column if not exists attachment_path text;
alter table public.direct_messages add column if not exists attachment_name text;
alter table public.direct_messages add column if not exists attachment_mime text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('direct-attachments', 'direct-attachments', false, 10485760, array[
  'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf',
  'text/plain', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
]) on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "direct_attachments_read" on storage.objects;
create policy "direct_attachments_read" on storage.objects for select to authenticated using (
  bucket_id = 'direct-attachments' and auth.uid()::text in ((storage.foldername(name))[1], (storage.foldername(name))[2])
);
drop policy if exists "direct_attachments_upload" on storage.objects;
create policy "direct_attachments_upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'direct-attachments' and (storage.foldername(name))[1] = auth.uid()::text
);
drop policy if exists "direct_attachments_remove" on storage.objects;
create policy "direct_attachments_remove" on storage.objects for delete to authenticated using (
  bucket_id = 'direct-attachments' and (storage.foldername(name))[1] = auth.uid()::text
);
