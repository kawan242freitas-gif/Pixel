-- Exclusão de conta agora é semântica: o perfil fica marcado como indisponível,
-- os dados pessoais são limpos e o histórico de mensagens já enviadas pelo usuário
-- é preservado (a exclusão física do auth.users removia o perfil em cascata e apagava
-- as conversas/mensagens junto).

alter table public.profiles add column if not exists is_unavailable boolean not null default false;

create or replace function public.delete_user_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Convites criados pelo usuário em servidores de terceiros (nos próprios
  -- servidores eles são removidos pelo cascade ao excluir o servidor).
  delete from public.server_invites
  where created_by = auth.uid()
    and server_id not in (select id from public.servers where owner_id = auth.uid());

  -- Relacionamentos e dispositivos são limpos, mas as mensagens já enviadas pelo
  -- usuário permanecem: o perfil só é desativado (is_unavailable), nunca apagado.
  delete from public.user_devices where user_id = auth.uid();

  delete from public.friendships
  where user_a = auth.uid() or user_b = auth.uid();

  delete from public.user_blocks
  where blocker_id = auth.uid() or blocked_id = auth.uid();

  delete from public.friend_requests
  where requester_id = auth.uid() or addressee_id = auth.uid();

  update public.profiles p
  set is_unavailable = true,
      username = 'usuario_excluido_' || left(p.id::text, 8),
      display_name = 'Usuário removido',
      avatar_url = null,
      banner_url = null,
      pronouns = null,
      profile_tag = null,
      bio = null,
      status = 'invisible',
      custom_status = null,
      custom_status_emoji = null,
      custom_status_expires_at = null,
      music_video_id = null,
      music_title = null,
      music_channel = null,
      music_start_seconds = 0,
      music_clip_seconds = 30,
      music_duration_seconds = null,
      music_lyrics_override = null,
      activity_name = null,
      activity_details = null,
      activity_started_at = null,
      activity_updated_at = null
  where p.id = auth.uid();
end;
$$;

revoke all on function public.delete_user_account() from public;
grant execute on function public.delete_user_account() to authenticated;
