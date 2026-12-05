import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openScopedSubscription, textComposerAccess } from './chatSession.js'

test('does not bind callbacks to a still-subscribed member channel during server re-entry', () => {
  const registry = new Map()
  const client = {
    channel(topic) {
      if (!registry.has(topic)) registry.set(topic, {
        topic,
        subscribed: false,
        on() {
          if (this.subscribed) throw new Error('cannot add callbacks after subscribe()')
          return this
        },
        subscribe() { this.subscribed = true; return this },
      })
      return registry.get(topic)
    },
  }
  const first = openScopedSubscription(client, 'server-members', 'server').on().subscribe()
  const reopened = openScopedSubscription(client, 'server-members', 'server').on().subscribe()
  assert.notEqual(first.topic, reopened.topic)
  assert.equal(registry.size, 2)
})

test('does not activate any composer action without an authenticated text channel', () => {
  const all = () => true
  const blocked = { writable: false, attach: false, poll: false }
  assert.deepEqual(textComposerAccess({ userId: 'a', hasPermission: all }), blocked)
  assert.deepEqual(textComposerAccess({ userId: 'a', channel: { type: 'voice' }, hasPermission: all }), blocked)
  assert.deepEqual(textComposerAccess({ channel: { type: 'text' }, hasPermission: all }), blocked)
})

test('composer respects channel visibility, chat, file and poll permissions independently', () => {
  const channel = { type: 'text' }
  const userId = 'a'
  const access = (...grants) => textComposerAccess({ channel, userId, hasPermission: key => grants.includes(key) })
  assert.deepEqual(access('send_messages', 'attach_files'), { writable: false, attach: false, poll: false })
  assert.deepEqual(access('view_channels', 'attach_files', 'create_polls'), { writable: false, attach: false, poll: false })
  assert.deepEqual(access('view_channels', 'send_messages', 'create_polls'), { writable: true, attach: false, poll: true })
})
