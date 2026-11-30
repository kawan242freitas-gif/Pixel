const defaults = ['❤️', '😂', '🔥', '👍']
const RECENT_KEY = 'polcord.recent-emojis'

export function readRecentEmojis() {
  try {
    const value = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    return Array.isArray(value) ? value.filter((emoji) => typeof emoji === 'string') : []
  } catch { return [] }
}

export function rememberEmoji(emoji) {
  if (!emoji) return
  const next = [emoji, ...readRecentEmojis().filter((item) => item !== emoji)].slice(0, 4)
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)) } catch { /* sem armazenamento */ }
}

export function quickReactionEmojis(messages, limit = 4, recent = []) {
  const counts = new Map()
  for (const message of messages) for (const reaction of message.reactions || []) counts.set(reaction.emoji, (counts.get(reaction.emoji) || 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([emoji]) => emoji)
    .concat(recent, defaults).filter((emoji, index, items) => items.indexOf(emoji) === index).slice(0, limit)
}

export function groupMessageReactions(reactions = []) {
  const groups = new Map()
  for (const reaction of reactions) {
    const group = groups.get(reaction.emoji) || { emoji: reaction.emoji, users: [] }
    group.users.push(reaction.user_id)
    groups.set(reaction.emoji, group)
  }
  return [...groups.values()]
}
