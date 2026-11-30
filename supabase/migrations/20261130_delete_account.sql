-- Exclusão completa da conta: dados do perfil, servidores criados e usuário de autenticação.
create or replace function public.delete_user_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Convites criados pelo usuário em servidores de terceiros (nos próprios servidores
  -- eles são removidos pelo cascade ao excluir o servidor).
  delete from public.server_invites
  where created_by = auth.uid()
    and server_id not in (select id from public.servers where owner_id = auth.uid());

  -- Servidores criados por ele: categorias, canais, mensagens, cargos, membros etc.
  -- são removidos em cascata.
  delete from public.servers where owner_id = auth.uid();

  -- Perfil e todo o resto (amizades, mensagens, reações, presença, dispositivos...)
  -- são removidos em cascata pela chave estrangeira para auth.users.
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_user_account() from public;
grant execute on function public.delete_user_account() to authenticated;
