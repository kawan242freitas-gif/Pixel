import test from 'node:test'
import assert from 'node:assert/strict'
import { decodedVideoFrames, presenceVideoState, selectCallStage, sortCallParticipants } from './callStage.js'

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

test('ignores remote video when peer presence reports neither camera nor screen active', () => {
  const phantom = { id: 'phantom', stream: stream('live', false), videoReady: true, videoActive: false }
  assert.equal(selectCallStage({ remote: [phantom], sharingIds: new Set() }), null)
})

test('reads camera and screen flags from presence sessions when supported', () => {
  assert.equal(presenceVideoState([]), undefined)
  assert.equal(presenceVideoState([{ muted: false }]), undefined)
  assert.deepEqual(presenceVideoState([{ muted: false, camera: false, screen: false }]), { camera: false, screen: false })
  assert.deepEqual(presenceVideoState([{ muted: false, camera: false, screen: true }]), { camera: false, screen: true })
})

test('counts decoded inbound video frames from WebRTC stats', () => {
  const emptyStats = new Map([['audio', { type: 'inbound-rtp', kind: 'audio', framesDecoded: 100 }]])
  const zeroVideoStats = new Map([['video', { type: 'inbound-rtp', kind: 'video', framesDecoded: 0, frameWidth: 0 }]])
  const liveVideoStats = new Map([['video', { type: 'inbound-rtp', kind: 'video', framesDecoded: 24, frameWidth: 1280 }]])
  assert.equal(decodedVideoFrames(emptyStats), 0)
  assert.equal(decodedVideoFrames(zeroVideoStats), 0)
  assert.equal(decodedVideoFrames(liveVideoStats), 24)
})

test('keeps the screen sharer first and the remaining call order stable', () => {
  const participants = [
    { user_id: 'later', joined_at: '2026-11-28T12:01:00Z' },
    { user_id: 'screen', joined_at: '2026-11-28T12:02:00Z', sharing_screen: true },
    { user_id: 'first', joined_at: '2026-11-28T12:00:00Z' },
  ]
  assert.deepEqual(sortCallParticipants(participants).map((peer) => peer.user_id), ['screen', 'first', 'later'])
})
