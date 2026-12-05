import { assertBackupFormat, BACKUP_MAX_SIZE, openBackup, sealBackup } from './backup.js'

const DRIVE = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const FILE_NAME = 'vision-x-private-history.vxb'
const TYPE = 'application/octet-stream'
export const DRIVE_BACKUP_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'

async function request(fetchFn, url, token, init = {}) {
  if (typeof token !== 'string' || !token || /\s/.test(token)) throw new Error('Conecte sua conta Google para acessar o backup.')
  const response = await fetchFn(url, { ...init, credentials: 'omit', cache: 'no-store', redirect: 'error',
    headers: { ...init.headers, Authorization: 'Bearer ' + token } })
  if (response.status === 401 || response.status === 403) throw new Error('A autorização do Google Drive expirou ou não permite acessar o backup.')
  if (!response.ok) throw new Error('O Google Drive não concluiu a operação.')
  return response
}
function filePath(fileId) {
  if (typeof fileId !== 'string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(fileId)) throw new Error('Identificador do backup inválido.')
  return DRIVE + '/' + fileId
}

async function createEncryptedFile({ accessToken, encrypted, signal, fetchFn, name = FILE_NAME }) {
  assertBackupFormat(encrypted)
  const boundary = 'vision-x-' + globalThis.crypto.randomUUID()
  const metadata = JSON.stringify({ name, parents: ['appDataFolder'], mimeType: TYPE })
  const body = new Blob([
    '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + metadata + '\r\n',
    '--' + boundary + '\r\nContent-Type: ' + TYPE + '\r\n\r\n', encrypted, '\r\n--' + boundary + '--\r\n',
  ])
  const response = await request(fetchFn, UPLOAD + '?uploadType=multipart&fields=id,createdTime', accessToken, {
    method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body, signal,
  })
  const metadataResult = await response.json()
  filePath(metadataResult.id)
  return { id: metadataResult.id, createdTime: metadataResult.createdTime }
}

export async function uploadDriveBackup({ accessToken, accountId, payload, recoveryKey, signal, fetchFn = globalThis.fetch }) {
  // The network adapter isn't called until encryption completes; no key/token reuse across accounts.
  const encrypted = await sealBackup({ accountId, payload, recoveryKey })
  return createEncryptedFile({ accessToken, encrypted, signal, fetchFn })
}
export async function listDriveBackups({ accessToken, pageToken, signal, fetchFn = globalThis.fetch }) {
  const query = new URLSearchParams({ spaces: 'appDataFolder', q: "name = '" + FILE_NAME + "' and trashed = false",
    fields: 'nextPageToken,files(id,createdTime,size)', orderBy: 'createdTime desc', pageSize: '30' })
  if (pageToken) query.set('pageToken', pageToken)
  const response = await request(fetchFn, DRIVE + '?' + query, accessToken, { signal })
  return response.json()
}

async function readBounded(response) {
  const size = Number(response.headers.get('content-length'))
  if (!response.body || size > BACKUP_MAX_SIZE) throw new Error('O arquivo de backup excede o tamanho permitido.')
  const reader = response.body.getReader()
  const chunks = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > BACKUP_MAX_SIZE) {
        await reader.cancel().catch(() => {})
        throw new Error('O arquivo de backup excede o tamanho permitido.')
      }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return bytes
}

export async function restoreDriveBackup({ accessToken, fileId, accountId, recoveryKey, signal, fetchFn = globalThis.fetch }) {
  const url = filePath(fileId) + '?alt=media'
  const response = await request(fetchFn, url, accessToken, { signal })
  const encrypted = await readBounded(response)
  return openBackup({ accountId, recoveryKey, encrypted })
}

export async function checkDriveAccess({ accessToken, signal, fetchFn = globalThis.fetch }) {
  const query = new URLSearchParams({ spaces: 'appDataFolder', fields: 'kind', pageSize: '1' })
  const response = await request(fetchFn, DRIVE + '?' + query, accessToken, { signal })
  const { kind } = await response.json()
  if (kind !== 'drive#fileList') throw new Error('O Drive não retornou a confirmação esperada.')
}

const TEST_FILE = 'vision-x-qa-ficticio.vxb'

export async function uploadDriveTestBackup({ accessToken, accountId, payload, recoveryKey, signal, fetchFn = globalThis.fetch }) {
  const encrypted = await sealBackup({ accountId, payload, recoveryKey })
  return createEncryptedFile({ accessToken, encrypted, signal, fetchFn, name: TEST_FILE })
}

export async function restoreDriveTestBackup({ accessToken, fileId, accountId, recoveryKey, signal, fetchFn = globalThis.fetch }) {
  const metadata = await request(fetchFn, filePath(fileId) + '?fields=name,trashed', accessToken, { signal }).then(response => response.json())
  if (metadata.name !== TEST_FILE || metadata.trashed !== false) throw new Error('Este não é um backup fictício do teste.')
  return restoreDriveBackup({ accessToken, fileId, accountId, recoveryKey, signal, fetchFn })
}
