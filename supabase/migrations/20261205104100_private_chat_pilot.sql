-- Staging only. Existing messages/direct_messages are untouched.
create table public.private_pilot_devices (
  id uuid primary key,
  account_id uuid not null references public.profiles(id) on delete cascade,
  encryption_key jsonb not null,
  signing_key jsonb not null,
  revoked_at timestamptz
);
create index private_pilot_devices_account on public.private_pilot_devices(account_id) where revoked_at is null;

create table public.private_pilot_inbox (
  message_id uuid not null,
  sender_device uuid not null references public.private_pilot_devices(id) on delete cascade,
  recipient_device uuid not null references public.private_pilot_devices(id) on delete cascade,
  kind text not null check (kind in ('dm','channel')),
  scope_id uuid not null,
  envelope text not null check (length(envelope) <= 40000 and envelope ~ '^[A-Za-z0-9_-]+\.\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  expires_at timestamptz not null default now() + interval '7 days',
  primary key(sender_device, message_id, recipient_device)
);
create index private_pilot_inbox_recipient on public.private_pilot_inbox(recipient_device, expires_at);
create index private_pilot_inbox_expiry on public.private_pilot_inbox(expires_at);
alter table public.private_pilot_devices enable row level security;
alter table public.private_pilot_inbox enable row level security;
revoke all on public.private_pilot_devices, public.private_pilot_inbox from public, anon, authenticated;

create function public.private_pilot_scope_ok(actor uuid, target uuid, mode text, scope uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when mode = 'dm' then actor <> scope and target in (actor, scope)
      and exists (select 1 from public.friendships f where f.user_a = least(actor, scope) and f.user_b = greatest(actor, scope))
      and not exists (select 1 from public.user_blocks b
        where (b.blocker_id = actor and b.blocked_id = scope) or (b.blocker_id = scope and b.blocked_id = actor))
    when mode = 'channel' then exists (
      select 1 from public.channels c
      join public.server_members a on a.server_id = c.server_id and a.user_id = actor
      join public.server_members b on b.server_id = c.server_id and b.user_id = target
      where c.id = scope and c.type = 'text' and not c.is_private
      and coalesce(to_jsonb(c)->'permission_overwrites', '[]'::jsonb) = '[]'::jsonb
    )
    else false end;
$$;
revoke all on function public.private_pilot_scope_ok(uuid,uuid,text,uuid) from public, anon, authenticated;

create function public.private_pilot_register(device uuid, enc jsonb, sig jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); k jsonb;
begin
  if actor is null or device is null then raise exception 'Dispositivo inválido' using errcode='42501'; end if;
  foreach k in array array[enc,sig] loop
    if k is null or jsonb_typeof(k) <> 'object' or
      (k - array['kty','crv','x','y']) <> '{}'::jsonb or
      k->>'kty' is distinct from 'EC' or k->>'crv' is distinct from 'P-256' or
      coalesce(k->>'x','') !~ '^[A-Za-z0-9_-]{43}$' or coalesce(k->>'y','') !~ '^[A-Za-z0-9_-]{43}$' then
      raise exception 'Chave pública inválida';
    end if;
  end loop;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 0));
  if exists (select 1 from public.private_pilot_devices d where d.id=device and d.account_id=actor and d.revoked_at is null and d.encryption_key=enc and d.signing_key=sig) then return; end if;
  if (select count(*) from public.private_pilot_devices d where d.account_id=actor and d.revoked_at is null) >= 4 then raise exception 'Limite de aparelhos atingido'; end if;
  insert into public.private_pilot_devices(id,account_id,encryption_key,signing_key) values (device,actor,enc,sig);
end;
$$;

create function public.private_pilot_roster(mode text, scope uuid)
returns table(id uuid, account_id uuid, encryption_key jsonb, signing_key jsonb)
language sql stable security definer set search_path = '' as $$
  select d.id,d.account_id,d.encryption_key,d.signing_key from public.private_pilot_devices d
  where d.revoked_at is null and auth.uid() is not null and public.private_pilot_scope_ok(auth.uid(),d.account_id,mode,scope)
  order by d.id limit 33;
$$;

create function public.private_pilot_send(device uuid, msg uuid, mode text, scope uuid, packets jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); expected uuid[]; received uuid[];
begin
  if actor is null or not exists(select 1 from public.private_pilot_devices d where d.id=device and d.account_id=actor and d.revoked_at is null)
    or not public.private_pilot_scope_ok(actor,actor,mode,scope) then raise exception 'Conversa indisponível' using errcode='42501'; end if;
  if packets is null or jsonb_typeof(packets) <> 'array' or jsonb_array_length(packets) not between 1 and 32 then raise exception 'Grupo inválido'; end if;
  select array_agg(d.id order by d.id) into expected from public.private_pilot_roster(mode,scope) d where d.id<>device;
  select array_agg(v.recipient order by v.recipient) into received from jsonb_to_recordset(packets) v(recipient uuid,envelope text);
  if expected is distinct from received or (mode='dm' and not exists (select 1 from public.private_pilot_roster(mode,scope) d where d.account_id=scope)) then
    raise exception 'Os aparelhos da sala mudaram ou um contato ainda não ativou o piloto. Atualize a lista.';
  end if;
  insert into public.private_pilot_inbox(message_id,sender_device,recipient_device,kind,scope_id,envelope)
    select msg,device,v.recipient,mode,scope,v.envelope from jsonb_to_recordset(packets) v(recipient uuid,envelope text)
    on conflict do nothing;
end;
$$;

create function public.private_pilot_pull(device uuid)
returns table(message_id uuid, sender_device uuid, sender_account uuid, encryption_key jsonb, signing_key jsonb, kind text, scope_id uuid, envelope text)
language sql stable security definer set search_path = '' as $$
  select m.message_id, m.sender_device, s.account_id, s.encryption_key, s.signing_key, m.kind, m.scope_id, m.envelope
  from public.private_pilot_inbox m join public.private_pilot_devices d on d.id=m.recipient_device
  join public.private_pilot_devices s on s.id=m.sender_device
  where d.id=device and d.account_id=auth.uid() and d.revoked_at is null and s.revoked_at is null
    and m.expires_at>now() and public.private_pilot_scope_ok(s.account_id,d.account_id,m.kind,m.scope_id)
  order by m.expires_at,m.message_id limit 50;
$$;

create function public.private_pilot_ack(device uuid, sender uuid, msg uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.private_pilot_inbox m using public.private_pilot_devices d
  where d.id=device and d.account_id=auth.uid() and d.revoked_at is null and m.recipient_device=d.id
    and m.sender_device=sender and m.message_id=msg;
$$;

create function public.private_pilot_revoke(device uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.private_pilot_devices d set revoked_at=now() where d.id=device and d.account_id=auth.uid() and d.revoked_at is null;
  if found then delete from public.private_pilot_inbox m where m.recipient_device=device or m.sender_device=device; end if;
end;
$$;

revoke all on function public.private_pilot_register(uuid,jsonb,jsonb), public.private_pilot_roster(text,uuid),
 public.private_pilot_send(uuid,uuid,text,uuid,jsonb), public.private_pilot_pull(uuid), public.private_pilot_ack(uuid,uuid,uuid),
 public.private_pilot_revoke(uuid) from public, anon;
grant execute on function public.private_pilot_register(uuid,jsonb,jsonb), public.private_pilot_roster(text,uuid),
 public.private_pilot_send(uuid,uuid,text,uuid,jsonb), public.private_pilot_pull(uuid), public.private_pilot_ack(uuid,uuid,uuid),
 public.private_pilot_revoke(uuid) to authenticated;
