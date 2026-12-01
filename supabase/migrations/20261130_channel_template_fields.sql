-- Campos extras para preservar os dados de um modelo de servidor importado.
alter table public.channels add column if not exists topic text;
alter table public.channels add column if not exists permission_overwrites jsonb not null default '[]'::jsonb;
