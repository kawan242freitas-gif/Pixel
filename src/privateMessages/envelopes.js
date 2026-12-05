import { CompactEncrypt, CompactSign, base64url, calculateJwkThumbprint, compactDecrypt, compactVerify, exportJWK, generateKeyPair, importJWK } from 'jose'
export const ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i
const enc = new TextEncoder()
const dec = new TextDecoder('utf-8', { fatal: true })
const KEY_ALG = 'ECDH-ES'
const SIGN_ALG = 'ES256'
const CONTENT_ALG = 'A256GCM'
const TYPE = 'vision-x-pilot-v1'

export function chatContext(kind, from, scope) {
  if (![from, scope].every(value => typeof value === 'string' && ID.test(value))) throw new Error('Conversa inválida.')
  if (kind === 'dm' && from !== scope) return 'dm:' + [from, scope].sort().join(':')
  if (kind === 'channel') return 'channel:' + scope
  throw new Error('Conversa inválida.')
}
async function publicJwk(key) {
  const { kty, crv, x, y } = await exportJWK(key)
  return { kty, crv, x, y }
}
export async function newIdentity(accountId) {
  const [encryption, signing] = await Promise.all([generateKeyPair(KEY_ALG, { crv: 'P-256' }), generateKeyPair(SIGN_ALG)])
  return { id: crypto.randomUUID(), account_id: accountId, encryption_key: await publicJwk(encryption.publicKey),
    signing_key: await publicJwk(signing.publicKey), decryption: encryption.privateKey, signing: signing.privateKey }
}
export async function fingerprint(device) {
  const components = await Promise.all([calculateJwkThumbprint(device.encryption_key), calculateJwkThumbprint(device.signing_key)])
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify([TYPE,device.account_id,device.id,...components]))))
  return base64url.encode(digest)
}
export async function sealMessage(identity, recipient, message) {
  const payload = { ...message, from: identity.id, author: identity.account_id, to: recipient.id }
  const signature = await new CompactSign(enc.encode(JSON.stringify(payload))).setProtectedHeader({ alg: SIGN_ALG, typ: TYPE }).sign(identity.signing)
  const key = await importJWK(recipient.encryption_key, KEY_ALG)
  return new CompactEncrypt(enc.encode(signature)).setProtectedHeader({ alg: KEY_ALG, enc: CONTENT_ALG, typ: TYPE }).encrypt(key)
}
export async function openMessage(identity, sender, row) {
  if (typeof row.envelope !== 'string' || row.envelope.length > 40000) throw new Error('Mensagem cifrada inválida.')
  const outer = await compactDecrypt(row.envelope, identity.decryption, { keyManagementAlgorithms: [KEY_ALG], contentEncryptionAlgorithms: [CONTENT_ALG] })
  if (outer.protectedHeader.typ !== TYPE) throw new Error('Formato cifrado desconhecido.')
  const key = await importJWK(sender.signing_key, SIGN_ALG)
  const inner = await compactVerify(dec.decode(outer.plaintext), key, { algorithms: [SIGN_ALG] })
  if (inner.protectedHeader.typ !== TYPE) throw new Error('Assinatura desconhecida.')
  const p = JSON.parse(dec.decode(inner.payload))
  const expected = chatContext(row.kind, sender.account_id, row.scope_id)
  if (p.id !== row.message_id || p.from !== sender.id || p.author !== sender.account_id || p.to !== identity.id || p.chat !== expected
    || typeof p.text !== 'string' || !p.text.length || p.text.length > 4000 || !Number.isSafeInteger(p.sentAt)) throw new Error('Mensagem não pertence a este aparelho ou conversa.')
  return { id: p.id, sender: p.author, recipient: row.scope_id, kind: row.kind, text: p.text, sentAt: p.sentAt }
}
