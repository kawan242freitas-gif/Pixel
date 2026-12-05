// Spotify Authorization Code with PKCE for the browser client.
(() => {
  const tokenKey = 'polcord.spotify.token.'
  const pendingKey = 'polcord.spotify.pkce.'
  const authLifetimeMs = 10 * 60_000
  let activeAccount = ''
  const parentClient = () => {
    try { return window.parent !== window ? window.parent.PolcordSpotify : null }
    catch { return null }
  }
  const accountId = () => parentClient()?.accountId() || activeAccount
  const stored = (storage, key) => {
    try { return JSON.parse(storage.getItem(key) || 'null') }
    catch { return null }
  }
  const localReturnPath = (value) => {
    try {
      const url = new URL(value || '/', location.origin)
      return url.origin === location.origin && url.pathname !== '/spotify/callback' ? url.pathname + url.search + url.hash : '/'
    } catch { return '/' }
  }
  const scopes = ['user-read-currently-playing', 'user-read-playback-state']
  const clientId = () => {
    const parentValue = window.parent !== window ? window.parent.__POLCORD_SPOTIFY_CLIENT_ID : ''
    const value = String(window.__POLCORD_SPOTIFY_CLIENT_ID || parentValue || '').trim()
    return value.startsWith('%') ? '' : value
  }
  const redirectUri = () => `${location.origin}/spotify/callback`
  const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
  const random = size => {
    const bytes = new Uint8Array(size)
    crypto.getRandomValues(bytes)
    return encode(bytes)
  }
  const readToken = (owner) => {
    if (!owner) return null
    const token = stored(localStorage, tokenKey + owner)
    return token?.accountId === owner && token.accessToken ? token : null
  }
  function saveToken(owner, token) {
    localStorage.setItem(tokenKey + owner, JSON.stringify({ ...token, accountId: owner }))
    window.dispatchEvent(new CustomEvent('polcord-spotify-change', { detail: { accountId: owner } }))
  }

  async function startAuth(owner = accountId()) {
    const parent = parentClient()
    if (parent) return parent.startAuth(owner)
    if (!owner || owner !== accountId()) throw new Error('Entre na sua conta do Vision X antes de conectar o Spotify.')
    if (!clientId()) throw new Error('Configure VITE_SPOTIFY_CLIENT_ID antes de conectar o Spotify.')
    const verifier = random(64)
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
    if (owner !== accountId()) throw new Error('A conta do Vision X mudou. Tente novamente.')
    const state = random(24)
    const request = { owner, verifier, expiresAt: Date.now() + authLifetimeMs, returnPath: localReturnPath(location.href) }
    // Popup e aba principal podem ter sessionStorage diferente.
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i)
      if (key?.startsWith(pendingKey) && !(stored(localStorage, key)?.expiresAt > Date.now())) localStorage.removeItem(key)
    }
    localStorage.setItem(pendingKey + state, JSON.stringify(request))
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

  async function completeAuth(owner) {
    const params = new URLSearchParams(location.search)
    if (params.get('error')) throw new Error('A conexão com o Spotify foi cancelada.')
    const code = params.get('code')
    const state = params.get('state')
    const request = /^[A-Za-z0-9_-]{32}$/.test(state || '') ? stored(localStorage, pendingKey + state) : null
    if (!owner || !code || !request?.verifier || request.expiresAt <= Date.now()) throw new Error('Não foi possível validar a conexão com o Spotify. Inicie a conexão novamente.')
    if (request.owner !== owner) throw new Error('A conta do Vision X mudou. Volte para a conta que iniciou a conexão.')
    if (request.consumed) throw new Error('A conexão já foi usada. Inicie novamente.')
    localStorage.setItem(pendingKey + state, JSON.stringify({ ...request, consumed: true }))
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId(),
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri(),
        code_verifier: request.verifier,
      }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data.access_token) throw new Error('O Spotify não autorizou a conexão.')
    if (!stored(localStorage, pendingKey + state)?.consumed) throw new Error('A conexão foi cancelada.')
    localStorage.removeItem(pendingKey + state)
    saveToken(owner, { accessToken: data.access_token, refreshToken: data.refresh_token || '', expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000 })
    return localReturnPath(request.returnPath)
  }

  async function refreshToken(token, owner) {
    if (!token.refreshToken || !clientId()) return null
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId(), grant_type: 'refresh_token', refresh_token: token.refreshToken }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data.access_token) return null
    const next = { accessToken: data.access_token, refreshToken: data.refresh_token || token.refreshToken, expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000 }
    if (owner !== accountId() || readToken(owner)?.accessToken !== token.accessToken) return null
    // Refresh mantém o vínculo, mas não notifica como nova autorização.
    localStorage.setItem(tokenKey + owner, JSON.stringify({ ...next, accountId: owner }))
    return next
  }

  async function api(path, owner, retry = true) {
    if (!owner || owner !== accountId()) throw new Error('A conta do Vision X mudou.')
    let token = readToken(owner)
    if (!token) throw new Error('Conecte sua conta do Spotify primeiro.')
    if (token.expiresAt && token.expiresAt < Date.now() + 30000) token = await refreshToken(token, owner)
    if (!token) throw new Error('A sessão do Spotify expirou. Conecte novamente.')
    const response = await fetch(`https://api.spotify.com/v1${path}`, { headers: { Authorization: `Bearer ${token.accessToken}` } })
    if (response.status === 401 && retry) {
      const next = await refreshToken(token, owner)
      if (next) return api(path, owner, false)
    }
    if (response.status === 204) return null
    if (!response.ok) throw new Error('Não foi possível consultar o Spotify agora.')
    return response.json()
  }

  async function currentPlayback(owner = accountId()) {
    const parent = parentClient()
    if (parent) return parent.currentPlayback(owner)
    const data = await api('/me/player', owner)
    if (owner !== accountId() || !readToken(owner)) return null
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

  window.PolcordSpotify = {
    hasClientId: () => Boolean(clientId()),
    accountId,
    setActiveAccount(owner) {
      activeAccount = typeof owner === 'string' ? owner : ''
      // Instalações antigas tinham um token sem dono. Nunca migre esse vínculo por inferência.
      try { if (activeAccount) localStorage.removeItem('polcord.spotify.token') } catch { /* armazenamento indisponível */ }
    },
    isConnected: (owner = accountId()) => owner === accountId() && Boolean(readToken(owner)),
    startAuth, completeAuth, currentPlayback,
    disconnect(owner = accountId()) {
      if (!owner || owner !== accountId()) return
      localStorage.removeItem(tokenKey + owner)
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i)
        if (key?.startsWith(pendingKey) && stored(localStorage, key)?.owner === owner) localStorage.removeItem(key)
      }
      window.dispatchEvent(new CustomEvent('polcord-spotify-change', { detail: { accountId: owner } }))
    },
    redirectUri,
  }
})()
