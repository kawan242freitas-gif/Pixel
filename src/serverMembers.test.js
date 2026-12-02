import test from 'node:test'
import assert from 'node:assert/strict'
import { activeServerMembers, removeServerMember, upsertServerMember } from './serverMembers.js'

test('adds a newly joined member with profile without duplicates', () => {
  const initial = [{ user_id: 'u1', role: 'owner', profiles: { id: 'u1', display_name: 'Owner' } }]
  const added = upsertServerMember(initial, { user_id: 'u2', role: 'member', profiles: { id: 'u2', display_name: 'Novo' } })
  assert.equal(added.length, 2)
  assert.equal(added[1].profiles.display_name, 'Novo')

  const updated = upsertServerMember(added, { user_id: 'u2', role: 'admin' })
  assert.equal(updated.length, 2)
  assert.equal(updated[1].role, 'admin')
  assert.equal(updated[1].profiles.display_name, 'Novo')
})

test('removes a member immediately when they leave', () => {
  const initial = [
    { user_id: 'u1', role: 'owner' },
    { user_id: 'u2', role: 'member' },
  ]
  const next = removeServerMember(initial, 'u2')
  assert.deepEqual(next.map((m) => m.user_id), ['u1'])
})

test('excludes soft-deleted unavailable accounts from the active member list', () => {
  const members = [
    { user_id: 'u1', profiles: { id: 'u1', is_unavailable: false } },
    { user_id: 'u2', profiles: { id: 'u2', is_unavailable: true } },
  ]
  assert.deepEqual(activeServerMembers(members).map((m) => m.user_id), ['u1'])
})
