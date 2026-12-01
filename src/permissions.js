// Permissões padrão do cargo @everyone (equivalente ao comportamento base do Discord).
export const EVERYONE_PERMISSIONS = {
  view_channels: true,
  send_messages: true,
  send_messages_in_threads: true,
  create_public_threads: true,
  embed_links: true,
  attach_files: true,
  add_reactions: true,
  use_external_emojis: true,
  use_external_stickers: true,
  view_message_history: true,
  connect: true,
  speak: true,
  video: true,
  use_soundboard: true,
  use_voice_detection: true,
  create_instant_invite: true,
  change_nickname: true,
}

// Regra global: o dono do servidor está acima de qualquer cargo e nunca é barrado.
export const OWNER_PERMISSIONS = { owner: true, administrator: true }

export function isServerOwner(role) {
  return role === 'owner'
}

export function hasPermission(permissions, key) {
  return !!permissions?.owner || !!permissions?.administrator || !!permissions?.[key]
}

// Mescla @everyone + cargos atribuídos. Cargos superiores sobrescrevem inferiores.
export function mergeRolePermissions(roles, assignedRoleIds) {
  const merged = {}
  const assigned = assignedRoleIds instanceof Set ? assignedRoleIds : new Set(assignedRoleIds || [])
  const ordered = [...roles].sort((a, b) => (a.position || 0) - (b.position || 0))
  for (const role of ordered) {
    if (!role.is_everyone && !assigned.has(role.id)) continue
    for (const [key, value] of Object.entries(role.permissions || {})) {
      if (value) merged[key] = true
      else if (role.is_everyone || assigned.has(role.id)) delete merged[key]
    }
  }
  return merged
}

// Bits de permissão do Discord indexados pela chave usada pelo Vision X.
export const DISCORD_PERMISSION_BITS = {
  create_instant_invite: 1n,
  kick_members: 2n,
  ban_members: 4n,
  administrator: 8n,
  manage_channels: 16n,
  add_reactions: 64n,
  priority_speaker: 256n,
  video: 512n,
  view_channels: 1024n,
  send_messages: 2048n,
  send_tts_messages: 4096n,
  manage_messages: 8192n,
  embed_links: 16384n,
  attach_files: 32768n,
  view_message_history: 65536n,
  mention_everyone: 131072n,
  use_external_emojis: 262144n,
  use_external_stickers: 137438953472n,
  connect: 1048576n,
  speak: 2097152n,
  mute_members: 4194304n,
  deafen_members: 8388608n,
  move_members: 16777216n,
  use_voice_detection: 33554432n,
  change_nickname: 67108864n,
  manage_nicknames: 134217728n,
  manage_roles: 268435456n,
  manage_expressions: 1073741824n,
  manage_events: 8589934592n,
  manage_threads: 17179869184n,
  create_public_threads: 34359738368n,
  create_private_threads: 68719476736n,
  send_messages_in_threads: 274877906944n,
  moderate_members: 1099511627776n,
  use_soundboard: 4398046511104n,
  create_expressions: 8796093022208n,
  create_events: 17592186044416n,
  use_external_sounds: 35184372088832n,
  send_voice_messages: 70368744177664n,
  create_polls: 562949953421312n,
}

// Chaves sem bit equivalente direto no Discord ficam sempre desligadas.
const EXTRA_PERMISSIONS = ['pin_messages', 'ignore_slowmode', 'set_voice_status']

export function toBitInt(value) {
  try { return BigInt(value ?? 0) } catch { return 0n }
}

export function permissionBit(key) {
  return DISCORD_PERMISSION_BITS[key] || 0n
}

export function overwriteState(allow, deny, key) {
  const bit = permissionBit(key)
  const a = toBitInt(allow)
  const d = toBitInt(deny)
  if ((a & bit) !== 0n) return 'allow'
  if ((d & bit) !== 0n) return 'deny'
  return 'inherit'
}

export function setOverwriteState(allow, deny, key, state) {
  const bit = permissionBit(key)
  let a = toBitInt(allow)
  let d = toBitInt(deny)
  a &= ~bit
  d &= ~bit
  if (state === 'allow') a |= bit
  if (state === 'deny') d |= bit
  return { allow: a.toString(), deny: d.toString() }
}

// Converte um par allow/deny de overwrites do Discord em um mapa de permissões.
// inherit não é representado aqui; use overwriteState para UI tri-state.
export function permissionsFromMasks(allow, deny) {
  const maskAllow = toBitInt(allow)
  const maskDeny = toBitInt(deny)
  const result = {}
  for (const [key, bit] of Object.entries(DISCORD_PERMISSION_BITS)) {
    if ((maskAllow & bit) !== 0n) result[key] = true
    else if ((maskDeny & bit) !== 0n) result[key] = false
  }
  for (const key of EXTRA_PERMISSIONS) if (!(key in result)) result[key] = false
  return result
}

export const ALL_PERMISSION_BITS = Object.values(DISCORD_PERMISSION_BITS).reduce((acc, bit) => acc | bit, 0n)

function applyOverwrite(effective, entry) {
  const allow = toBitInt(entry?.allow)
  const deny = toBitInt(entry?.deny)
  for (const [key, bit] of Object.entries(DISCORD_PERMISSION_BITS)) {
    if ((allow & bit) !== 0n) effective[key] = true
    else if ((deny & bit) !== 0n) effective[key] = false
  }
}

// Resolve permissões efetivas no canal. Overwrites: @everyone, depois cargos (allow vence deny entre cargos), depois membro.
export function resolveChannelPermissions({ overwrites, assignedRoleIds, serverRoles, basePermissions, isOwner, memberId }) {
  if (isOwner) return { owner: true, administrator: true }
  const entries = Array.isArray(overwrites) ? overwrites : []
  const byId = new Map(entries.map((entry) => [String(entry?.id ?? ''), entry]))
  const effective = { ...(basePermissions || {}) }

  const everyone = byId.get('0')
  if (everyone) applyOverwrite(effective, everyone)

  const assigned = assignedRoleIds instanceof Set ? assignedRoleIds : new Set(assignedRoleIds || [])
  const roles = (Array.isArray(serverRoles) ? serverRoles : [])
    .filter((role) => !role.is_everyone && assigned.has(String(role.id)))
    .sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0))
  let roleAllow = 0n
  let roleDeny = 0n
  for (const role of roles) {
    const entry = byId.get(String(role.id))
    if (!entry) continue
    roleAllow |= toBitInt(entry.allow)
    roleDeny |= toBitInt(entry.deny)
  }
  if (roleAllow || roleDeny) applyOverwrite(effective, { allow: roleAllow, deny: roleDeny })

  const member = memberId ? byId.get(String(memberId)) : null
  if (member) applyOverwrite(effective, member)
  return effective
}

export function upsertOverwrite(overwrites, id, type, patch) {
  const list = Array.isArray(overwrites) ? overwrites.map((e) => ({ ...e })) : []
  const key = String(id)
  let entry = list.find((e) => String(e?.id) === key)
  if (!entry) {
    entry = { id: key, type: Number(type) === 1 ? 1 : 0, allow: '0', deny: '0' }
    list.push(entry)
  }
  if (patch && typeof patch === 'object') Object.assign(entry, patch)
  entry.allow = toBitInt(entry.allow).toString()
  entry.deny = toBitInt(entry.deny).toString()
  return list
}

export function removeOverwrite(overwrites, id) {
  const key = String(id)
  return (Array.isArray(overwrites) ? overwrites : []).filter((e) => String(e?.id) !== key)
}

// Catálogo estilo Discord, agrupado.
export const CHANNEL_PERMISSION_GROUPS = [
  {
    title: 'Permissões gerais do canal',
    items: [
      { key: 'view_channels', label: 'Ver canal' },
      { key: 'manage_channels', label: 'Gerenciar canal' },
      { key: 'manage_roles', label: 'Gerenciar permissões' },
      { key: 'create_instant_invite', label: 'Criar convite' },
    ],
  },
  {
    title: 'Permissões de membro',
    items: [
      { key: 'kick_members', label: 'Expulsar membros' },
      { key: 'ban_members', label: 'Banir membros' },
      { key: 'moderate_members', label: 'Moderar membros' },
    ],
  },
  {
    title: 'Permissões de mensagens de texto',
    items: [
      { key: 'send_messages', label: 'Enviar mensagens' },
      { key: 'send_messages_in_threads', label: 'Enviar mensagens em tópicos' },
      { key: 'create_public_threads', label: 'Criar tópicos públicos' },
      { key: 'create_private_threads', label: 'Criar tópicos privados' },
      { key: 'embed_links', label: 'Inserir links' },
      { key: 'attach_files', label: 'Anexar arquivos' },
      { key: 'add_reactions', label: 'Adicionar reações' },
      { key: 'use_external_emojis', label: 'Usar emojis externos' },
      { key: 'use_external_stickers', label: 'Usar figurinhas externas' },
      { key: 'mention_everyone', label: 'Mencionar @everyone, @here e todos os cargos' },
      { key: 'manage_messages', label: 'Gerenciar mensagens' },
      { key: 'read_message_history', label: 'Ver histórico de mensagens' },
      { key: 'send_tts_messages', label: 'Enviar mensagens de texto para fala' },
      { key: 'send_voice_messages', label: 'Enviar mensagens de voz' },
    ],
  },
  {
    title: 'Permissões de voz',
    items: [
      { key: 'connect', label: 'Conectar' },
      { key: 'speak', label: 'Falar' },
      { key: 'video', label: 'Vídeo' },
      { key: 'use_voice_detection', label: 'Usar detecção de voz' },
      { key: 'priority_speaker', label: 'Voz prioritária' },
      { key: 'mute_members', label: 'Silenciar membros' },
      { key: 'deafen_members', label: 'Ensurdecer membros' },
      { key: 'move_members', label: 'Mover membros' },
      { key: 'use_soundboard', label: 'Usar soundboard' },
      { key: 'use_external_sounds', label: 'Usar sons externos' },
    ],
  },
  {
    title: 'Permissões avançadas',
    items: [
      { key: 'administrator', label: 'Administrador' },
    ],
  },
].map((group) => ({
  ...group,
  items: group.items
    .filter((item) => DISCORD_PERMISSION_BITS[item.key] || item.key === 'read_message_history')
    .map((item) => ({ ...item, key: item.key === 'read_message_history' ? 'view_message_history' : item.key, bit: DISCORD_PERMISSION_BITS[item.key === 'read_message_history' ? 'view_message_history' : item.key] || 0n })),
}))

// Catálogo plano legado (usado por importações existentes).
export const CHANNEL_PERMISSION_CATALOG = CHANNEL_PERMISSION_GROUPS.flatMap((g) => g.items).filter((item, index, arr) => arr.findIndex((x) => x.key === item.key) === index)
