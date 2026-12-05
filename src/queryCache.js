const profileCache = new Map()
const profileRequests = new Map()
const inviteCache = new Map()
const inviteRequests = new Map()
const signedUrlCache = new Map()
const signedUrlRequests = new Map()
const PROFILE_TTL = 30_000
const INVITE_TTL = 60_000
const SIGNED_URL_TTL = 1_500_000

export function directConversationKey(firstId, secondId) {
  return [String(firstId || ''), String(secondId || '')].sort().join(':')
}

function fresh(entry, ttl) {
  return entry && entry.expiresAt > Date.now()
}

function uniqueIds(ids) {
  return [...new Set((ids || []).filter(Boolean).map(String))]
}

export async function fetchProfilesCached(client, ids, select = '*') {
  const requested = uniqueIds(ids)
  if (!client || !requested.length) return { data: [], error: null }
  const key = `${select}|${requested.sort().join(',')}`
  const now = Date.now()
  const cached = profileCache.get(key)
  if (fresh(cached, PROFILE_TTL)) return { data: cached.data, error: null }
  if (profileRequests.has(key)) return profileRequests.get(key)

  const request = client.from('profiles').select(select).in('id', requested).then(({ data, error }) => {
    if (!error) profileCache.set(key, { data: data || [], expiresAt: now + PROFILE_TTL })
    return { data: data || [], error }
  }).finally(() => profileRequests.delete(key))
  profileRequests.set(key, request)
  return request
}

export async function fetchInvitePreviewCached(client, code) {
  if (!client || !code) return { unavailable: true, code }
  const key = String(code)
  const cached = inviteCache.get(key)
  if (fresh(cached, INVITE_TTL)) return cached.data
  if (inviteRequests.has(key)) return inviteRequests.get(key)
  const request = client.rpc('get_server_invite_preview', { invite_code: key }).then(({ data, error }) => {
    const preview = error || !data?.[0] ? { unavailable: true, code: key } : data[0]
    inviteCache.set(key, { data: preview, expiresAt: Date.now() + INVITE_TTL })
    return preview
  }).finally(() => inviteRequests.delete(key))
  inviteRequests.set(key, request)
  return request
}

export async function fetchInvitePreviewsCached(client, codes) {
  const unique = [...new Set((codes || []).filter(Boolean).map(String))]
  const rows = await Promise.all(unique.map(async (code) => [code, await fetchInvitePreviewCached(client, code)]))
  return Object.fromEntries(rows)
}

export async function createSignedUrlCached(client, bucket, path, expiresIn = 1800) {
  if (!client || !bucket || !path) return null
  const key = `${bucket}:${path}:${expiresIn}`
  const cached = signedUrlCache.get(key)
  if (fresh(cached, SIGNED_URL_TTL)) return cached.data
  if (signedUrlRequests.has(key)) return signedUrlRequests.get(key)
  const request = client.storage.from(bucket).createSignedUrl(path, expiresIn).then(({ data, error }) => {
    const url = error ? null : data?.signedUrl || null
    if (url) signedUrlCache.set(key, { data: url, expiresAt: Date.now() + SIGNED_URL_TTL })
    return url
  }).finally(() => signedUrlRequests.delete(key))
  signedUrlRequests.set(key, request)
  return request
}

export function clearQueryCaches() {
  profileCache.clear()
  inviteCache.clear()
  signedUrlCache.clear()
}
