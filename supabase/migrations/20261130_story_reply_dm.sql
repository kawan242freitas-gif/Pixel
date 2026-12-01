-- Resposta de status enviada como mensagem direta com menção ao story.
alter table public.direct_messages add column if not exists story_reply jsonb;
