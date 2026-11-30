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
