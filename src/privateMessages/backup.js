const encoder = new TextEncoder()
const HEADER = encoder.encode('VXBACKUP\x01')
const NONCE_LENGTH = 12
const TAG_LENGTH = 16
export const BACKUP_MAX_SIZE = 4 * 1024 * 1024
export const BACKUP_MIN_SIZE = HEADER.length + NONCE_LENGTH + TAG_LENGTH
const KEY_FORMAT = /^(?:[a-f0-9]{8}-){7}[a-f0-9]{8}$/i

function randomBytes(length) {
  return globalThis.crypto.getRandomValues(new Uint8Array(length))
}
function joinBytes(...parts) {
  const blob = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0))
  let offset = 0
  for (const part of parts) { blob.set(part, offset); offset += part.byteLength }
  return blob
}
function accountContext(accountId) {
  if (typeof accountId !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(accountId)) {
    throw new Error('Conta Vision X inválida.')
  }
  return joinBytes(HEADER, encoder.encode(accountId.toLowerCase()))
}
export function generateBackupRecoveryKey() {
  const hex = [...randomBytes(32)].map(n => n.toString(16).padStart(2, '0')).join('')
  return hex.match(/.{8}/g).join('-')
}
async function importKey(recoveryKey, usage) {
  if (typeof recoveryKey !== 'string' || !KEY_FORMAT.test(recoveryKey.trim())) throw new Error('Chave de recuperação inválida.')
  const bytes = Uint8Array.from(recoveryKey.trim().replaceAll('-', '').match(/../g), pair => Number.parseInt(pair, 16))
  try { return await globalThis.crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, [usage]) }
  finally { bytes.fill(0) }
}
export function assertBackupFormat(file) {
  if (!(file instanceof Uint8Array) || file.byteLength <= BACKUP_MIN_SIZE || file.byteLength > BACKUP_MAX_SIZE
    || !HEADER.every((x, i) => file[i] === x)) throw new Error('Backup Vision X inválido ou versão não suportada.')
}

export async function sealBackup({ accountId, payload, recoveryKey }) {
  if (!(payload instanceof Uint8Array) || !payload.length || payload.byteLength + BACKUP_MIN_SIZE > BACKUP_MAX_SIZE) {
    throw new Error('O backup experimental aceita até 4 MB de histórico cifrado.')
  }
  const aad = accountContext(accountId)
  const plaintext = payload.slice()
  try {
    const key = await importKey(recoveryKey, 'encrypt')
    const iv = randomBytes(NONCE_LENGTH)
    const ciphertext = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, key, plaintext))
    return joinBytes(HEADER, iv, ciphertext)
  } finally { plaintext.fill(0) }
}

export async function openBackup({ accountId, encrypted, recoveryKey }) {
  assertBackupFormat(encrypted)
  const aad = accountContext(accountId)
  const file = encrypted.slice()
  const key = await importKey(recoveryKey, 'decrypt')
  try {
    return new Uint8Array(await globalThis.crypto.subtle.decrypt({
      name: 'AES-GCM', iv: file.subarray(HEADER.length, HEADER.length + NONCE_LENGTH), additionalData: aad, tagLength: 128,
    }, key, file.subarray(HEADER.length + NONCE_LENGTH)))
  } catch { throw new Error('Não foi possível restaurar: confira a chave, a conta ou a integridade do backup.') }
}



