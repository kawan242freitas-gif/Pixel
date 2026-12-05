// Spotify Authorization Code with PKCE for the browser client.
(() => {
  const tokenKey = 'polcord.spotify.token'
  const verifierKey = 'polcord.spotify.pkce.verifier'
  const stateKey = 'polcord.spotify.pkce.state'
  const returnPathKey = 'polcord.spotify.return-path'
  const scopes = ['user-read-currently-playing', 'user-read-playback-state']
  const clientId = () => {
    const parentValue = window.parent !== window ? window.parent.__POLCORD_SPOTIFY_CLIENT_ID : ''
    const value = String(window.__POLCORD_SPOTIFY_CLIENT_ID || parentValue || '').trim()
    return value.startsWith('%') ? '' : value
  }
  const redirectUri = () => `${location.origin}/spotify/callback`
  const readAuthValue = key => sessionStorage.getItem(key) || localStorage.getItem(key)
  const saveAuthValue = (key, value) => { sessionStorage.setItem(key, value); localStorage.setItem(key, value) }
  const removeAuthValue = key => { sessionStorage.removeItem(key); localStorage.removeItem(key) }
  const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
  const random = size => {
    const bytes = new Uint8Array(size)
    crypto.getRandomValues(bytes)
    return encode(bytes)
  }
  const readToken = () => {
    try {
      const token = JSON.parse(localStorage.getItem(tokenKey) || 'null')
      return token && token.accessToken ? token : null
    } catch { return null }
  }
  const saveToken = token => localStorage.setItem(tokenKey, JSON.stringify(token))

  async function startAuth() {
    if (window.parent !== window && window.parent.PolcordSpotify?.startAuth) return window.parent.PolcordSpotify.startAuth()
    if (!clientId()) throw new Error('Configure VITE_SPOTIFY_CLIENT_ID antes de conectar o Spotify.')
    const verifier = random(64)
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
    const state = random(24)
    saveAuthValue(verifierKey, verifier)
    saveAuthValue(stateKey, state)
    saveAuthValue(returnPathKey, `${location.pathname}${location.search}${location.hash}`)
    const url = new URL('https://accounts.spotify.com/authorize')
    url.search = new URLSearchParams({
      client_id: clientId(),
      response_type: 'code',
      redirect_uri: redirectUri(),
      code_challenge_method: 'S256',
      code_challenge: encode(digest),
      state,
      scope: scopes.join(' '),
      show_dialog: 'true',
    }).toString()
    if (window.polcordDesktop?.isDesktop) {
      const authWindow = window.open(url.toString(), 'polcord-spotify-auth', 'popup,width=480,height=740')
      if (authWindow) return
    }
    location.assign(url)
  }

  async function completeAuth() {
    const params = new URLSearchParams(location.search)
    if (params.get('error')) throw new Error('A conexão com o Spotify foi cancelada.')
    const code = params.get('code')
    const state = params.get('state')
    const expectedState = readAuthValue(stateKey)
    const verifier = readAuthValue(verifierKey)
    if (!code || !state || state !== expectedState || !verifier) throw new Error('Não foi possível validar a conexão com o Spotify.')
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId(),
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri(),
        code_verifier: verifier,
      }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data.access_token) throw new Error('O Spotify não autorizou a conexão.')
    saveToken({ accessToken: data.access_token, refreshToken: data.refresh_token || '', expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000 })
    const returnPath = readAuthValue(returnPathKey) || '/'
    removeAuthValue(verifierKey)
    removeAuthValue(stateKey)
    removeAuthValue(returnPathKey)
    return returnPath
  }

  async function refreshToken(token) {
    if (!token.refreshToken || !clientId()) return null
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId(), grant_type: 'refresh_token', refresh_token: token.refreshToken }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data.access_token) return null
    const next = { accessToken: data.access_token, refreshToken: data.refresh_token || token.refreshToken, expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000 }
    saveToken(next)
    return next
  }

  async function api(path, retry = true) {
    let token = readToken()
    if (!token) throw new Error('Conecte sua conta do Spotify primeiro.')
    if (token.expiresAt && token.expiresAt < Date.now() + 30000) token = await refreshToken(token)
    if (!token) throw new Error('A sessão do Spotify expirou. Conecte novamente.')
    const response = await fetch(`https://api.spotify.com/v1${path}`, { headers: { Authorization: `Bearer ${token.accessToken}` } })
    if (response.status === 401 && retry) {
      const next = await refreshToken(token)
      if (next) return api(path, false)
    }
    if (response.status === 204) return null
    if (!response.ok) throw new Error('Não foi possível consultar o Spotify agora.')
    return response.json()
  }

  async function currentPlayback() {
    const data = await api('/me/player')
    const item = data?.item
    if (!item?.id || !item?.name) return null
    return {
      provider: 'spotify',
      spotifyId: item.id,
      title: item.name,
      channel: (item.artists || []).map(artist => artist.name).join(', ') || 'Spotify',
      imageUrl: item.album?.images?.[0]?.url || '',
      externalUrl: item.external_urls?.spotify || '',
      progressSeconds: Math.max(0, Math.floor(Number(data.progress_ms || 0) / 1000)),
      durationSeconds: Math.max(1, Math.floor(Number(item.duration_ms || 0) / 1000)),
      startSeconds: 0,
      clipSeconds: 30,
      lyricsOverride: '',
      isPlaying: Boolean(data.is_playing),
    }
  }

  window.PolcordSpotify = { hasClientId: () => Boolean(clientId()), isConnected: () => Boolean(readToken()), startAuth, completeAuth, currentPlayback, disconnect: () => localStorage.removeItem(tokenKey), redirectUri }
})()
