import { assertBackupFormat, BACKUP_MAX_SIZE, openBackup, sealBackup } from './backup.js'

const DRIVE = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const FILE_NAME = 'vision-x-private-history.vxb'
const TYPE = 'application/octet-stream'
export const DRIVE_BACKUP_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'

async function request(fetchFn, url, token, init = {}) {
  if (typeof token !== 'string' || !token || /\s/.test(token)) throw new Error('Conecte sua conta Google para acessar o backup.')
  let response
  try {
    response = await fetchFn(url, { ...init, credentials: 'omit', cache: 'no-store', redirect: 'error',
      headers: { ...init.headers, Authorization: 'Bearer ' + token } })
  } catch (error) {
    if (init.signal?.aborted || error?.name === 'AbortError' || error?.name === 'TimeoutError') {
      throw new Error('A operação com o Google Drive foi interrompida. Tente novamente.')
    }
    throw new Error('Não foi possível conectar ao Google Drive. Confira sua internet e tente novamente.')
  }
  if (response.status === 401 || response.status === 403) {
    throw Object.assign(new Error('A autorização do Google Drive expirou ou não permite acesso. Conecte de novo.'), { code: 'DRIVE_AUTH' })
  }
  if (!response.ok) throw new Error('O Google Drive não concluiu a operação.')
  return response
}
function filePath(fileId) {
  if (typeof fileId !== 'string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(fileId)) throw new Error('Identificador do backup inválido.')
  return DRIVE + '/' + fileId
}

async function accountTag(accountId) {
  if (typeof accountId !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(accountId)) throw new Error('Conta Vision X inválida.')
  const bytes = new TextEncoder().encode('vision-x-drive:v1:' + accountId.toLowerCase())
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  return Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')
}

async function createEncryptedFile({ accessToken, encrypted, signal, fetchFn, name = FILE_NAME, tag }) {
  assertBackupFormat(encrypted)
  const boundary = 'vision-x-' + globalThis.crypto.randomUUID()
  const metadata = JSON.stringify({ name, parents: ['appDataFolder'], mimeType: TYPE, ...(tag ? { appProperties: { vxOwner: tag } } : {}) })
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
  return createEncryptedFile({ accessToken, encrypted, signal, fetchFn, tag:await accountTag(accountId) })
}
export async function listDriveBackups({ accessToken, accountId, pageToken, signal, fetchFn = globalThis.fetch }) {
  const query = new URLSearchParams({ spaces: 'appDataFolder', q: "name = '" + FILE_NAME + "' and trashed = false",
    fields: 'nextPageToken,files(id,createdTime,size,appProperties)', orderBy: 'createdTime desc', pageSize: '30' })
  if (pageToken) query.set('pageToken', pageToken)
  const response = await request(fetchFn, DRIVE + '?' + query, accessToken, { signal })
  const result = await response.json()
  const tag = accountId ? await accountTag(accountId) : null
  return {
    ...result,
    files: (result.files || []).filter(file => !tag || !file.appProperties?.vxOwner || file.appProperties.vxOwner === tag)
      .map(({ appProperties, ...file }) => ({ ...file, ...(tag && !appProperties?.vxOwner ? { legacy:true } : {}) })),
  }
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
  } catch (error) {
    if (error?.name === 'TypeError' || error?.name === 'AbortError' || error?.name === 'TimeoutError') {
      throw new Error('O download do Google Drive foi interrompido. Tente novamente.')
    }
    throw error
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



