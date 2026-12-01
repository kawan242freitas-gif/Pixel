import { supabase } from './supabase'

// Bits of permissão do Discord -> chaves usadas pelos cargos do Vision X.
const DISCORD_BITS = [
  [1n, 'create_instant_invite'],
  [2n, 'kick_members'],
  [4n, 'ban_members'],
  [8n, 'administrator'],
  [16n, 'manage_channels'],
  [64n, 'add_reactions'],
  [256n, 'priority_speaker'],
  [512n, 'video'],
  [1024n, 'view_channels'],
  [2048n, 'send_messages'],
  [4096n, 'send_tts_messages'],
  [8192n, 'manage_messages'],
  [16384n, 'embed_links'],
  [32768n, 'attach_files'],
  [65536n, 'view_message_history'],
  [131072n, 'mention_everyone'],
  [262144n, 'use_external_emojis'],
  [1048576n, 'connect'],
  [2097152n, 'speak'],
  [4194304n, 'mute_members'],
  [8388608n, 'deafen_members'],
  [16777216n, 'move_members'],
  [33554432n, 'use_voice_detection'],
  [67108864n, 'change_nickname'],
  [134217728n, 'manage_nicknames'],
  [268435456n, 'manage_roles'],
  [1073741824n, 'manage_expressions'],
  [8589934592n, 'manage_events'],
  [17179869184n, 'manage_threads'],
  [34359738368n, 'create_public_threads'],
  [68719476736n, 'create_private_threads'],
  [137438953472n, 'use_external_stickers'],
  [274877906944n, 'send_messages_in_threads'],
  [1099511627776n, 'moderate_members'],
  [4398046511104n, 'use_soundboard'],
  [8796093022208n, 'create_expressions'],
  [17592186044416n, 'create_events'],
  [35184372088832n, 'use_external_sounds'],
  [70368744177664n, 'send_voice_messages'],
  [562949953421312n, 'create_polls'],
]

// Chaves que não têm bit equivalente no Discord ficam desligadas.
const EXTRA_KEYS = ['pin_messages', 'ignore_slowmode', 'set_voice_status']

function asBigInt(value) {
  try { return BigInt(value == null ? 0 : value) } catch { return 0n }
}

export function templateCode(input) {
  const raw = String(input || '').trim()
  if (!raw) return ''
  const match = raw.match(/(?:discord\.new|discord\.com\/template)\/([A-Za-z0-9_-]+)/i) || raw.match(/^([A-Za-z0-9_-]{6,32})$/)
  return match ? match[1] : ''
}

export function mapDiscordPermissions(value) {
  const bits = asBigInt(value)
  const result = {}
  for (const [bit, key] of DISCORD_BITS) result[key] = (bits & bit) !== 0n
  result.pin_messages = (bits & 8192n) !== 0n
  for (const key of EXTRA_KEYS) if (!(key in result)) result[key] = false
  return result
}

function roleColor(value) {
  const color = Number(value) || 0
  return color ? `#${color.toString(16).padStart(6, '0')}` : '#99aab5'
}

export async function fetchDiscordTemplate(input) {
  const code = templateCode(input)
  if (!code) throw new Error('Informe um link de modelo do Discord, como discord.new/MeVcaUgjmEWM.')
  const response = await fetch(`/api/discord-template?code=${encodeURIComponent(code)}`)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'Não foi possível carregar o modelo.')
  return data
}

// Canais padrão que modelos de importação não devem criar: são aplicados apenas
// a servidores criados pelo usuário, não a modelos importados.
const IGNORED_TEMPLATE_CHANNELS = new Set(['geral', 'aviso', 'sala de estar'])

function isIgnoredTemplateChannel(name) {
  return IGNORED_TEMPLATE_CHANNELS.has(String(name || '').trim().toLowerCase())
}

// Replica cargos, permissões, categorias e canais do modelo dentro de um servidor já criado.
export async function applyDiscordTemplate(guild, serverId) {
  if (!guild || !serverId || !supabase) return { roles: 0, categories: 0, channels: 0 }
  const discordRoles = Array.isArray(guild.roles) ? guild.roles : []
  const discordChannels = Array.isArray(guild.channels) ? guild.channels : []

  let roles = 0
  for (const role of discordRoles) {
    const { error } = await supabase.from('roles').insert({
      server_id: serverId,
      name: String(role?.name || 'Cargo').slice(0, 100),
      color: roleColor(role?.color),
      position: Number(role?.position) || 0,
      permissions: mapDiscordPermissions(role?.permissions),
      hoist: !!role?.hoist,
      mentionable: !!role?.mentionable,
      is_everyone: String(role?.id) === '0' || /everyone/i.test(String(role?.name || '')),
    })
    if (!error) roles += 1
  }

  const categoryIds = new Map()
  for (const channel of discordChannels) {
    if (Number(channel?.type) !== 4) continue
    const { data, error } = await supabase.from('categories').insert({
      server_id: serverId,
      name: String(channel?.name || 'Categoria').slice(0, 100),
      position: Number(channel?.position) || 0,
    }).select('id').single()
    if (!error && data?.id) categoryIds.set(String(channel.id), data.id)
  }

  let channels = 0
  for (const channel of discordChannels) {
    if (Number(channel?.type) === 4) continue
    if (isIgnoredTemplateChannel(channel?.name)) continue
    const overwrites = Array.isArray(channel?.permission_overwrites) ? channel.permission_overwrites : []
    const everyoneDeniesView = overwrites.some((entry) => String(entry?.id) === '0'
      && Number(entry?.type) === 0 && (asBigInt(entry?.deny) & 1024n) !== 0n)
    const { error } = await supabase.from('channels').insert({
      server_id: serverId,
      category_id: categoryIds.get(String(channel?.parent_id)) || null,
      name: String(channel?.name || 'canal').slice(0, 100),
      type: Number(channel?.type) === 2 ? 'voice' : 'text',
      position: Number(channel?.position) || 0,
      is_private: everyoneDeniesView,
      topic: typeof channel?.topic === 'string' ? channel.topic.slice(0, 1000) : null,
      permission_overwrites: overwrites,
    })
    if (!error) channels += 1
  }

  return { roles, categories: categoryIds.size, channels }
}
