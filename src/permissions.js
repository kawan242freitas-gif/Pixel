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

// Converte um par allow/deny de overwrites do Discord em um mapa de permissões.
export function permissionsFromMasks(allow, deny) {
  const maskAllow = toBitInt(allow)
  const maskDeny = toBitInt(deny)
  const result = {}
  for (const [key, bit] of Object.entries(DISCORD_PERMISSION_BITS)) {
    result[key] = (maskAllow & bit) !== 0n && (maskDeny & bit) === 0n
  }
  for (const key of EXTRA_PERMISSIONS) if (!(key in result)) result[key] = false
  return result
}

// Máscara com todos os bits de permissão habilitados.
export const ALL_PERMISSION_BITS = Object.values(DISCORD_PERMISSION_BITS).reduce((acc, bit) => acc | bit, 0n)

// Overwrite padrão de um canal: @everyone com todas as permissões liberadas.
export function everyoneChannelOverwrite() {
  return { id: '0', type: 0, allow: ALL_PERMISSION_BITS, deny: 0n }
}

// Resolve as permissões efetivas de um membro em um canal, considerando os
// overwrites de @everyone e dos cargos atribuídos (do mais específico para o base).
export function resolveChannelPermissions({ overwrites, assignedRoleIds, serverRoles, basePermissions, isOwner }) {
  if (isOwner) return { owner: true, administrator: true }
  const entries = new Map()
  for (const entry of Array.isArray(overwrites) ? overwrites : []) entries.set(String(entry?.id ?? '0'), entry)
  const base = { ...(basePermissions || {}) }
  const resolveTarget = (targetId) => {
    const entry = entries.get(String(targetId))
    if (!entry) return { ...base }
    const permissions = permissionsFromMasks(entry.allow, entry.deny)
    return { ...base, ...permissions }
  }
  const effective = resolveTarget('0')
  const assigned = assignedRoleIds instanceof Set ? assignedRoleIds : new Set(assignedRoleIds || [])
  const roles = Array.isArray(serverRoles) ? serverRoles : []
  const userRoles = roles
    .filter((role) => !role.is_everyone && assigned.has(String(role.id)))
    .sort((a, b) => (Number(b.position) || 0) - (Number(a.position) || 0))
  for (const role of userRoles) {
    const entry = entries.get(String(role.id))
    if (!entry) continue
    const permissions = permissionsFromMasks(entry.allow, entry.deny)
    for (const [key, value] of Object.entries(permissions)) effective[key] = value
  }
  return effective
}

// Catálogo de permissões de canal exibido no editor de permissões.
export const CHANNEL_PERMISSION_CATALOG = [
  { key: 'view_channels', label: 'Visualizar canal', description: 'Permite ver o canal e seus membros.' },
  { key: 'send_messages', label: 'Enviar mensagens', description: 'Permite escrever no canal.' },
  { key: 'send_messages_in_threads', label: 'Enviar mensagens em threads', description: 'Permite escrever dentro de threads.' },
  { key: 'create_public_threads', label: 'Criar threads públicas', description: 'Permite criar threads públicas.' },
  { key: 'create_private_threads', label: 'Criar threads privadas', description: 'Permite criar threads privadas.' },
  { key: 'attach_files', label: 'Anexar arquivos', description: 'Permite enviar fotos e documentos.' },
  { key: 'add_reactions', label: 'Adicionar reações', description: 'Permite reagir às mensagens.' },
  { key: 'embed_links', label: 'Incorporar links', description: 'Permite fixar/enviar mensagens com links.' },
  { key: 'use_external_emojis', label: 'Usar emojis externos', description: 'Permite usar emojis de outros servidores.' },
  { key: 'use_external_stickers', label: 'Usar figurinhas externas', description: 'Permite usar figurinhas de outros servidores.' },
  { key: 'use_soundboard', label: 'Usar som do batalhão', description: 'Permite tocar sons do batalhão.' },
  { key: 'use_voice_detection', label: 'Detectar voz', description: 'Permite usar detecção de fala.' },
  { key: 'connect', label: 'Conectar a chamada', description: 'Permite entrar em canais de voz.' },
  { key: 'speak', label: 'Falar', description: 'Permite transmitir o próprio microfone.' },
  { key: 'video', label: 'Usar vídeo', description: 'Permite usar câmera/compartilhar vídeo.' },
  { key: 'mention_everyone', label: 'Mencionar @everyone', description: 'Permite mencionar todos os membros.' },
  { key: 'manage_messages', label: 'Gerenciar mensagens', description: 'Permite apagar/editar mensagens alheias.' },
  { key: 'moderate_members', label: 'Moderar membros', description: 'Permite moderar membros do canal.' },
  { key: 'manage_channels', label: 'Gerenciar canais', description: 'Permite criar/editar canais.' },
  { key: 'manage_roles', label: 'Gerenciar cargos', description: 'Permite administrar cargos.' },
].map((item) => ({ ...item, bit: DISCORD_PERMISSION_BITS[item.key] }))
