import test from 'node:test'
import assert from 'node:assert/strict'
import { clearQueryCaches, createSignedUrlCached, directConversationKey, fetchInvitePreviewCached, fetchProfilesCached } from './queryCache.js'

test('uses one stable conversation key regardless of message direction', () => {
  assert.equal(directConversationKey('user-b', 'user-a'), 'user-a:user-b')
  assert.equal(directConversationKey('user-a', 'user-b'), 'user-a:user-b')
})

test('reuses profile, invite and signed-media queries while cached', async () => {
  clearQueryCaches()
  const calls = { profiles: 0, invites: 0, media: 0 }
  const client = {
    from(table) {
      if (table === 'profiles') return { select: () => ({ in: async () => { calls.profiles += 1; return { data: [{ id: 'p1' }], error: null } } }) }
      throw new Error(`unexpected table: ${table}`)
    },
    rpc: async () => { calls.invites += 1; return { data: [{ code: 'abc', server_id: 's1' }], error: null } },
    storage: { from: () => ({ createSignedUrl: async () => { calls.media += 1; return { data: { signedUrl: 'signed' }, error: null } } }) },
  }
  assert.deepEqual((await fetchProfilesCached(client, ['p1'])).data, [{ id: 'p1' }])
  assert.deepEqual((await fetchProfilesCached(client, ['p1'])).data, [{ id: 'p1' }])
  assert.equal((await fetchInvitePreviewCached(client, 'abc')).server_id, 's1')
  assert.equal((await fetchInvitePreviewCached(client, 'abc')).server_id, 's1')
  assert.equal(await createSignedUrlCached(client, 'chat-attachments', 'a.png'), 'signed')
  assert.equal(await createSignedUrlCached(client, 'chat-attachments', 'a.png'), 'signed')
  assert.deepEqual(calls, { profiles: 1, invites: 1, media: 1 })
})
