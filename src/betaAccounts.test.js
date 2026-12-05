import test from 'node:test'
import assert from 'node:assert/strict'
import { betaAccountAction, betaAuthCredentials, betaUserFromUsername, readBetaAccounts } from './betaAccounts.js'

test('recovers a local beta account by username without credentials', () => {
  const account = betaUserFromUsername('  Beta Tester  ')
  assert.equal(account.id, 'beta-beta-tester')
  assert.equal(account.display_name, 'Beta Tester')
  assert.deepEqual(betaAccountAction('Beta Tester', [account]), { user: account, created: false })
})

test('does not accept unknown beta accounts or short usernames', () => {
  assert.equal(betaAccountAction('A', [], true).error, 'Use pelo menos 2 caracteres no nome de usuário.')
  assert.equal(betaAccountAction('Beta Tester', [], false).error, 'Conta beta não encontrada. Crie essa conta primeiro.')
})

test('reads only local beta entries and tolerates invalid storage', () => {
  const storage = { getItem: () => JSON.stringify([{ id: 'beta-one', username: 'One' }, null, { id: 'missing-name' }]) }
  assert.deepEqual(readBetaAccounts(storage), [{ id: 'beta-one', username: 'One' }])
  assert.deepEqual(readBetaAccounts({ getItem: () => '{' }), [])
})

test('maps username-only beta access to stable Supabase credentials', () => {
  const first = betaAuthCredentials(' Beta Tester ')
  const second = betaAuthCredentials('Beta Tester')
  assert.equal(first.email, 'beta+beta-tester@beta.visionx.test')
  assert.equal(first.password, second.password)
  assert.equal(first.user.username, 'Beta Tester')
  assert.equal(betaAuthCredentials('A').error, 'Use pelo menos 2 caracteres no nome de usuário.')
})
