-- Sincroniza o banner de cada perfil entre dispositivos e membros.
alter table public.profiles add column if not exists banner_url text;
