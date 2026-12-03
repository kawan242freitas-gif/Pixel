-- Suporte a stories de imagem, vídeo e enquete com votação sincronizada.
alter table public.stories add column if not exists kind text not null default 'image';
alter table public.stories add column if not exists poll_options jsonb not null default '[]'::jsonb;
alter table public.stories add column if not exists poll_votes jsonb not null default '{}'::jsonb;

alter table public.stories drop constraint if exists stories_kind_check;
alter table public.stories add constraint stories_kind_check check (kind in ('image', 'video', 'poll'));

create or replace function public.vote_story(target_story_id uuid, selected_option integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  story_row public.stories;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select * into story_row from public.stories where id = target_story_id and expires_at > now();
  if story_row.id is null or story_row.kind <> 'poll' then raise exception 'story is unavailable'; end if;
  if selected_option < 0 or selected_option >= jsonb_array_length(story_row.poll_options) then raise exception 'invalid poll option'; end if;
  update public.stories
    set poll_votes = coalesce(story_row.poll_votes, '{}'::jsonb) || jsonb_build_object(auth.uid()::text, selected_option)
    where id = target_story_id;
end;
$$;

grant execute on function public.vote_story(uuid, integer) to authenticated;
