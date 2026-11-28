import test from 'node:test'
import assert from 'node:assert/strict'
import { adjacentStory, readStoryInteractions, saveStoryInteractions } from './storyInteractions.js'

const people = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

test('navigates stories in both directions and loops at the ends', () => {
  assert.equal(adjacentStory(people, people[0], 1).id, 'b')
  assert.equal(adjacentStory(people, people[0], -1).id, 'c')
  assert.equal(adjacentStory(people, people[2], 1).id, 'a')
})

test('persists story likes and comments per account', () => {
  const values = new Map()
  const storage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) }
  const interactions = { story: { liked: true, comments: [{ id: '1', text: 'Legal!' }] } }
  saveStoryInteractions('user', interactions, storage)
  assert.deepEqual(readStoryInteractions('user', storage), interactions)
  assert.deepEqual(readStoryInteractions('other', storage), {})
})
