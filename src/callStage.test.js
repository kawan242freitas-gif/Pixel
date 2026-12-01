import test from 'node:test'
import assert from 'node:assert/strict'
import { selectCallStage, sortCallParticipants } from './callStage.js'

const stream = (readyState = 'live', muted = false) => ({ getVideoTracks: () => [{ readyState, muted }] })

test('prioritizes a shared screen and returns only one call stage', () => {
  const remoteCamera = { id: 'camera', stream: stream() }
  const remoteScreen = { id: 'screen', stream: stream() }
  const stage = selectCallStage({ remote: [remoteCamera, remoteScreen], sharingIds: new Set(['screen']) })
  assert.deepEqual(stage, { stream: remoteScreen.stream, ownerId: 'screen' })
})

test('ignores ended video tracks', () => {
  assert.equal(selectCallStage({ remote: [{ id: 'ended', stream: stream('ended') }] }), null)
})

test('drops a frozen track when the remote stops sharing', () => {
  assert.equal(selectCallStage({ remote: [{ id: 'stopped', stream: stream('live', true) }], sharingIds: new Set(['stopped']) }), null)
})

test('ignores remote video that never produced frames after a reload', () => {
  const black = { id: 'black', stream: stream(), videoReady: false }
  assert.equal(selectCallStage({ remote: [black], sharingIds: new Set(['black']) }), null)
})

test('keeps the screen sharer first and the remaining call order stable', () => {
  const participants = [
    { user_id: 'later', joined_at: '2026-11-28T12:01:00Z' },
    { user_id: 'screen', joined_at: '2026-11-28T12:02:00Z', sharing_screen: true },
    { user_id: 'first', joined_at: '2026-11-28T12:00:00Z' },
  ]
  assert.deepEqual(sortCallParticipants(participants).map((peer) => peer.user_id), ['screen', 'first', 'later'])
})
