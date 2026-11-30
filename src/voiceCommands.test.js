import assert from 'node:assert/strict'
import test from 'node:test'
import { isGamerVoiceCommand } from './voiceCommands.js'

test('recognizes the gamer voice command in Portuguese', () => {
  assert.equal(isGamerVoiceCommand('Polcord, Modo Gamer'), true)
  assert.equal(isGamerVoiceCommand('Vision X, Modo Gamer'), true)
  assert.equal(isGamerVoiceCommand('pol cord modo gamer'), true)
  assert.equal(isGamerVoiceCommand('Paul Cord, modo gamer!'), true)
})

test('ignores unrelated speech', () => {
  assert.equal(isGamerVoiceCommand('abrir meus jogos'), false)
  assert.equal(isGamerVoiceCommand('modo gamer'), false)
})
