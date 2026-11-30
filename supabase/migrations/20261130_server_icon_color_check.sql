-- A paleta de cores do servidor foi ampliada; aceita qualquer hexadecimal.
alter table public.servers drop constraint if exists servers_icon_color_check;
alter table public.servers add constraint servers_icon_color_check
  check (icon_color is null or icon_color ~ '^#[0-9a-fA-F]{6}$');
