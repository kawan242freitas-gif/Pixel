export const DIRECT_PAGE_SIZE = 500

// Apply the limit only after choosing the newest messages; reverse for display.
export function selectRecentDirectMessages(query, limit = DIRECT_PAGE_SIZE) {
  return query.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit)
}

export function summarizeRecentDirectMessages(newestFirst, userId) {
  const peers = new Map()
  for (const row of newestFirst) {
    const peerId = row.sender_id === userId ? row.recipient_id : row.sender_id
    if (!peers.has(peerId)) peers.set(peerId, {
      peer_id: peerId, last_message_id: row.id, last_content: row.content,
      last_created_at: row.created_at, unread_count: 0,
    })
    if (row.recipient_id === userId && !row.read_at) peers.get(peerId).unread_count += 1
  }
  return [...peers.values()]
}

export function directExpressionAsset(expression, allowedOrigin) {
  const bucket = expression.type === 'sticker' ? 'server-stickers' : 'server-emojis'
  const fallback = expression.storagePath ? { bucket, path: expression.storagePath, url: '' } : null
  try {
    const url = new URL(expression.url)
    const prefix = `/storage/v1/object/sign/${bucket}/`
    if (!allowedOrigin || url.origin !== allowedOrigin || url.username || url.password || !url.pathname.startsWith(prefix)) return fallback
    const path = decodeURIComponent(url.pathname.slice(prefix.length))
    return path ? { bucket, path, url: url.href } : fallback
  } catch { return fallback }
}

export function parseDirectContent(value) {
  const text = String(value ?? '')
  const pattern = /\[\[polcord-expression\|(sticker|emoji)\|([^|\]\r\n]*)\|([^|\]\r\n]+)(?:\|([^|\]\r\n]*))?\]\]/g
  const parts = []
  let offset = 0
  for (const match of text.matchAll(pattern)) {
    try {
      const [, type, rawUrl, rawName, rawStorage] = match
      const expression = { type, url: decodeURIComponent(rawUrl), name: decodeURIComponent(rawName), storagePath: decodeURIComponent(rawStorage || '') }
      if (!expression.name || (!expression.url && !expression.storagePath)) continue
      if (match.index > offset) parts.push({ text: text.slice(offset, match.index) })
      parts.push({ expression })
      offset = match.index + match[0].length
    } catch { /* Token inválido deve ser exibido como texto, não travar a conversa. */ }
  }
  if (offset < text.length) parts.push({ text: text.slice(offset) })
  return parts
}

export function updateDirectDraft(drafts, peerId, next, expected) {
  if (!peerId) return drafts
  const previous = drafts[peerId] ?? ''
  if (expected !== undefined && previous !== expected) return drafts
  const value = typeof next === 'function' ? next(previous) : next
  if (value === previous) return drafts
  const result = { ...drafts }
  if (value) result[peerId] = value
  else delete result[peerId]
  return result
}
