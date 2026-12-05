import { betaAuthCredentials } from '../src/betaAccounts.js'

function config(env = process.env) {
  return {
    url: String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, ''),
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY || '',
    anonKey: env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '',
  }
}

async function json(response) {
  return response.json().catch(() => ({}))
}

function headers(key) {
  return { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
}

async function passwordSession(settings, email, password) {
  const response = await fetch(`${settings.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: headers(settings.anonKey),
    body: JSON.stringify({ email, password }),
  })
  return { response, data: await json(response) }
}

async function findUser(settings, email) {
  const response = await fetch(`${settings.url}/auth/v1/admin/users?page=1&per_page=1000`, {
    headers: headers(settings.serviceKey),
  })
  if (!response.ok) return null
  const data = await json(response)
  return (data.users || []).find((user) => user.email?.toLowerCase() === email.toLowerCase()) || null
}

async function confirmBetaUser(settings, userId, credentials, metadata) {
  const response = await fetch(`${settings.url}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PUT',
    headers: headers(settings.serviceKey),
    body: JSON.stringify({ email_confirm: true, password: credentials.password, user_metadata: metadata }),
  })
  return response.ok
}

export function parseBetaAuthBody(body) {
  if (!body) return {}
  if (typeof body === 'string') {
    try { return JSON.parse(body) || {} } catch { return {} }
  }
  return body
}

export default async function handler(request, response) {
  if (request.method !== 'POST') return response.status(405).json({ error: 'Método não permitido.' })

  const body = parseBetaAuthBody(request.body)
  const credentials = betaAuthCredentials(body.username)
  if (credentials.error) return response.status(400).json({ error: credentials.error })

  const settings = config()
  if (!settings.url || !settings.serviceKey || !settings.anonKey) {
    return response.status(503).json({ error: 'O login beta ainda não está configurado no servidor.' })
  }

  const metadata = {
    username: credentials.user.username,
    display_name: credentials.user.display_name,
    is_beta: true,
    beta_account: true,
  }
  let created = false

  try {
    if (body.create === true) {
      const createResponse = await fetch(`${settings.url}/auth/v1/admin/users`, {
        method: 'POST',
        headers: headers(settings.serviceKey),
        body: JSON.stringify({
          email: credentials.email,
          password: credentials.password,
          email_confirm: true,
          user_metadata: metadata,
        }),
      })
      if (createResponse.ok) created = true
      else {
        const error = await json(createResponse)
        const message = String(error.msg || error.message || error.error_description || '').toLowerCase()
        console.error('beta-auth create user failed', {
          status: createResponse.status,
          code: error.code || error.error || 'unknown',
          message: message.slice(0, 160),
        })
        if (!message.includes('already') && !message.includes('exist') && createResponse.status !== 422) {
          return response.status(502).json({
            error: 'Não foi possível criar a conta beta.',
            provider_status: createResponse.status,
            provider_code: error.code || error.error || 'unknown',
          })
        }
      }
    }

    let token = await passwordSession(settings, credentials.email, credentials.password)
    if (!token.response.ok) {
      const existing = await findUser(settings, credentials.email)
      if (existing?.id && await confirmBetaUser(settings, existing.id, credentials, metadata)) {
        token = await passwordSession(settings, credentials.email, credentials.password)
      }
    }
    if (!token.response.ok || !token.data.access_token || !token.data.refresh_token) {
      return response.status(401).json({ error: 'Não foi possível iniciar a sessão beta.' })
    }

    response.setHeader('Cache-Control', 'no-store')
    return response.status(200).json({
      created,
      session: {
        access_token: token.data.access_token,
        refresh_token: token.data.refresh_token,
        expires_in: token.data.expires_in,
        expires_at: token.data.expires_at,
        token_type: token.data.token_type,
        user: token.data.user,
      },
    })
  } catch {
    return response.status(502).json({ error: 'Não foi possível conectar a conta beta agora.' })
  }
}
