import test from 'node:test'
import assert from 'node:assert/strict'
import { serializePosts } from './postMediaStorage.js'

test('keeps post metadata but leaves persisted media out of localStorage', () => {
  const file = new Blob(['video'], { type: 'video/mp4' })
  const posts = [{ id: 'p1', text: 'Legenda', attachment: { kind: 'video', name: 'video.mp4', mediaKey: 'p1', url: 'blob:temporary', file } }]
  const stored = JSON.parse(serializePosts(posts))
  assert.equal(stored[0].text, 'Legenda')
  assert.deepEqual(stored[0].attachment, { kind: 'video', name: 'video.mp4', mediaKey: 'p1' })
  assert.equal(posts[0].attachment.url, 'blob:temporary')
})

test('preserves legacy media URLs until they can be moved to IndexedDB', () => {
  const stored = JSON.parse(serializePosts([{ id: 'old', attachment: { kind: 'image', url: 'data:image/png;base64,aA==' } }]))
  assert.equal(stored[0].attachment.url, 'data:image/png;base64,aA==')
})
