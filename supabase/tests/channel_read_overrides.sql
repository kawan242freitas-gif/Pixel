-- Run with psql as the schema owner on a disposable Supabase database after migration.
-- This test uses only temporary auth data and always ends with ROLLBACK.
begin;
insert into auth.users(id, email)
select u, u::text || '@qa.example'
from unnest(array[
 '10000000-0000-4000-8000-000000000001'::uuid, '10000000-0000-4000-8000-000000000002',
 '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004'
]) as u;
insert into public.servers(id, name, owner_id)
values ('20000000-0000-4000-8000-000000000001', 'QA canal restrito', '10000000-0000-4000-8000-000000000001');
insert into public.server_members (server_id,user_id,role)
values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','member'),
       ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','member');
insert into public.roles(id, server_id, name)
values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','QA autorizado');
insert into public.member_roles(server_id,user_id,role_id)
values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001');
insert into public.channels(id,server_id,name,type,is_private,permission_overwrites)
values
 ('40000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','restrito','text',true,
  '[{"id":"0","type":0,"deny":"1024"},{"id":"30000000-0000-4000-8000-000000000001","type":0,"allow":"1024"},{"id":"10000000-0000-4000-8000-000000000004","type":1,"allow":"1024"}]'),
 ('40000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','excecao','text',true,
  '[{"id":"30000000-0000-4000-8000-000000000001","type":0,"allow":"1024"},{"id":"10000000-0000-4000-8000-000000000002","type":1,"deny":"1024"},{"id":"10000000-0000-4000-8000-000000000003","type":1,"allow":"1024"}]'),
 ('40000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001','aberto','text',false,'[]'),
 ('40000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','legado','text',true,'[]'),
 ('40000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000001','mascara-invalida','text',true,
  '[{"id":"10000000-0000-4000-8000-000000000002","type":1,"allow":"inválido"}]');
insert into public.messages(channel_id, author_id, content)
values ('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','mensagem sintética de QA');

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$
begin
  if not exists(select 1 from public.channels where id = '40000000-0000-4000-8000-000000000001')
     or not exists(select 1 from public.messages where channel_id = '40000000-0000-4000-8000-000000000001')
  then raise exception 'cargo autorizado não vê canal ou mensagem'; end if;
  if exists(select 1 from public.channels where id in (
    '40000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000005'))
  then raise exception 'negação individual, canal legado ou máscara inválida não protegidos'; end if;
  if not exists(select 1 from public.channels where id = '40000000-0000-4000-8000-000000000003')
  then raise exception 'canal público não aparece'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$
begin
  if exists(select 1 from public.channels where id = '40000000-0000-4000-8000-000000000001')
     or exists(select 1 from public.messages where channel_id = '40000000-0000-4000-8000-000000000001')
  then raise exception 'membro sem cargo vê canal ou mensagem'; end if;
  if not exists(select 1 from public.channels where id = '40000000-0000-4000-8000-000000000002')
  then raise exception 'exceção individual não liberou o canal'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
do $$
begin
  if exists(select 1 from public.channels where id = '40000000-0000-4000-8000-000000000001')
  then raise exception 'usuário de fora vê canal apesar de não ser membro'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$
begin
  if not exists(select 1 from public.channels where id = '40000000-0000-4000-8000-000000000004')
  then raise exception 'dono perdeu acesso ao canal legado'; end if;
end $$;
reset role;
delete from public.member_roles where user_id = '10000000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$
begin
  if exists(select 1 from public.channels where id = '40000000-0000-4000-8000-000000000001')
  then raise exception 'remoção do cargo deixou autorização ativa'; end if;
end $$;
rollback;
