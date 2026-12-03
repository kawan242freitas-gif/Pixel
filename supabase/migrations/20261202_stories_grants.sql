-- Permite que usuários autenticados leiam, publiquem e removam as próprias histórias.
grant select, insert, delete on public.stories to authenticated;
