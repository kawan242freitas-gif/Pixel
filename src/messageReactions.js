const defaults = ['❤️', '😂', '🔥', '👍']

export function quickReactionEmojis(messages, limit = 4) {
  const counts = new Map()
  for (const message of messages) for (const reaction of message.reactions || []) counts.set(reaction.emoji, (counts.get(reaction.emoji) || 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([emoji]) => emoji)
    .concat(defaults).filter((emoji, index, items) => items.indexOf(emoji) === index).slice(0, limit)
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
