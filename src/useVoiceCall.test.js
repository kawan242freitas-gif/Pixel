import test from 'node:test'
import assert from 'node:assert/strict'
import { isPeerJoinEvent } from './voiceCallReconnect.js'

test('treats a reloaded call session as a new peer join', () => {
  assert.equal(isPeerJoinEvent('UPDATE', { joined_at: '2026-11-28T12:01:00Z' }, { joined_at: '2026-11-28T12:00:00Z' }), true)
})

test('does not reconnect peers for heartbeat-only updates', () => {
  const joinedAt = '2026-11-28T12:00:00Z'
  assert.equal(isPeerJoinEvent('UPDATE', { joined_at: joinedAt, heartbeat_at: '2026-11-28T12:01:00Z' }, { joined_at: joinedAt, heartbeat_at: '2026-11-28T12:00:00Z' }), false)
})

test('ignores updates whose old row has no joined_at (Supabase replica identity)', () => {
  assert.equal(isPeerJoinEvent('UPDATE', { joined_at: '2026-11-28T12:00:00Z', heartbeat_at: '2026-11-28T12:01:00Z' }, { user_id: 'peer' }), false)
})
