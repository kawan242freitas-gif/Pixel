import test from 'node:test'
import assert from 'node:assert/strict'
import { groupMessageReactions, quickReactionEmojis } from './messageReactions.js'

test('orders quick reactions by channel usage and fills four defaults', () => {
  const messages = [{ reactions: [{ emoji: '🔥' }, { emoji: '😂' }, { emoji: '🔥' }] }]
  assert.deepEqual(quickReactionEmojis(messages), ['🔥', '😂', '❤️', '👍'])
})

test('groups reactions by emoji', () => {
  assert.deepEqual(groupMessageReactions([{ emoji: '❤️', user_id: 'a' }, { emoji: '❤️', user_id: 'b' }]), [{ emoji: '❤️', users: ['a', 'b'] }])
})
