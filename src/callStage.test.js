import test from 'node:test'
import assert from 'node:assert/strict'
import { selectCallStage, sortCallParticipants } from './callStage.js'

const stream = (readyState = 'live') => ({ getVideoTracks: () => [{ readyState }] })

test('prioritizes a shared screen and returns only one call stage', () => {
  const remoteCamera = { id: 'camera', stream: stream() }
  const remoteScreen = { id: 'screen', stream: stream() }
  const stage = selectCallStage({ remote: [remoteCamera, remoteScreen], sharingIds: new Set(['screen']) })
  assert.deepEqual(stage, { stream: remoteScreen.stream, ownerId: 'screen' })
})

test('ignores ended video tracks', () => {
  assert.equal(selectCallStage({ remote: [{ id: 'ended', stream: stream('ended') }] }), null)
})

test('keeps the screen sharer first and the remaining call order stable', () => {
  const participants = [
    { user_id: 'later', joined_at: '2026-11-28T12:01:00Z' },
    { user_id: 'screen', joined_at: '2026-11-28T12:02:00Z', sharing_screen: true },
    { user_id: 'first', joined_at: '2026-11-28T12:00:00Z' },
  ]
  assert.deepEqual(sortCallParticipants(participants).map((peer) => peer.user_id), ['screen', 'first', 'later'])
})
