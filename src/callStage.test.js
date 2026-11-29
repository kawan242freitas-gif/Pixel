import test from 'node:test'
import assert from 'node:assert/strict'
import { selectCallStage } from './callStage.js'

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
