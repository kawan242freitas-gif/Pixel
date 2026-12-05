const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const PHONE_CAMERA_PAIR_MS = 5 * 60_000
const EVENT = 'phone-camera'

export function phoneCameraTopic(userId, pairId) {
  if (!uuidPattern.test(userId || '') || !uuidPattern.test(pairId || '')) throw new Error('Link de câmera inválido.')
  return `visionx-phone-camera:${userId.toLowerCase()}:${pairId.toLowerCase()}`
}

export function phoneCameraLink(origin, pairId) {
  if (!uuidPattern.test(pairId || '')) throw new Error('Link de câmera inválido.')
  const url = new URL('/camera-celular', origin)
  url.hash = pairId
  return url.href
}

export function pairFromHash(hash) {
  const pair = String(hash || '').replace(/^#/, '')
  return uuidPattern.test(pair) ? pair.toLowerCase() : null
}

export function matchesPhoneSignal(message, { role, endpoint, remote }) {
  if (!message || !uuidPattern.test(message.from || '') || message.from === endpoint) return false
  if (message.kind === 'hello') return role === 'desktop' && message.role === 'phone' && !remote
  if (message.role !== (role === 'desktop' ? 'phone' : 'desktop') || message.to !== endpoint) return false
  if (!remote) return role === 'phone' && message.kind === 'offer'
  return message.from === remote && ['offer', 'answer', 'ice', 'stop', 'ping'].includes(message.kind)
}

// Only video travels over this private bridge. Audio stays on the original call.
export function openPhoneCamera({
  client, userId, pairId, role, videoTrack = null,
  onPhone = () => {}, onTrack = () => {}, onStatus = () => {},
}) {
  const endpoint = crypto.randomUUID()
  const topic = phoneCameraTopic(userId, pairId)
  if (role === 'phone' && (!videoTrack || videoTrack.kind !== 'video')) throw new Error('Selecione uma câmera antes de conectar.')
  const channel = client.channel(topic, { config: { private: true, broadcast: { ack: true, self: false } } })
  const pc = new RTCPeerConnection({ iceServers: [] })
  let remote = null
  let control = null
  let offeredPhone = null
  let closed = false
  let subscribed = false
  let settled = false
  let lastPing = Date.now()
  let heartbeat, expiry, rejectReady
  let handshake = Promise.resolve()
  let ice = []
  let localIce = []
  let descriptionSent = false
  const ready = new Promise((resolve, reject) => {
    rejectReady = reject
    channel.on('broadcast', { event: EVENT }, ({ payload }) => {
      handshake = handshake.then(() => message(payload)).catch(() => shut('Não foi possível conectar a câmera. Confira a rede Wi-Fi e tente novamente.'))
    }).subscribe(status => {
      if (closed) return
      if (status === 'SUBSCRIBED') {
        subscribed = true
        settled = true
        resolve()
      } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) {
        subscribed = false
        if (control?.readyState === 'open') return
        const text = 'Não foi possível abrir o canal privado de câmera do Vision X.'
        if (!settled) { settled = true; reject(new Error(text)) }
        shut(text)
      }
    })
  })
  const send = async (kind, data) => {
    await ready
    if (closed) return
    const result = await channel.send({ type: 'broadcast', event: EVENT, payload: { from: endpoint, to: remote, role, kind, data } })
    if (result !== 'ok') throw new Error('Não foi possível sinalizar a câmera.')
  }
  function shut(status, notify = true) {
    if (closed) return
    // Send before marking closed. The remote keepalive also handles a lost stop notice.
    if (notify && remote) {
      if (control?.readyState === 'open') { try { control.send('stop') } catch { /* timeout remoto */ } }
      if (subscribed) void channel.send({
        type: 'broadcast', event: EVENT, payload: { from: endpoint, to: remote, role, kind: 'stop' },
      }).catch(() => {})
    }
    closed = true
    if (!settled) { settled = true; rejectReady(new Error(status)) }
    clearInterval(heartbeat)
    clearTimeout(expiry)
    pc.onconnectionstatechange = null
    pc.ontrack = null
    pc.ondatachannel = null
    if (control) control.onmessage = null
    pc.onicecandidate = null
    pc.close()
    void client.removeChannel(channel)
    onStatus('closed', status)
  }
  async function flushIce() {
    for (const candidate of ice) await pc.addIceCandidate(candidate)
    ice = []
  }
  async function publishDescription(kind) {
    await send(kind, pc.localDescription.toJSON())
    descriptionSent = true
    for (const candidate of localIce) await send('ice', candidate)
    localIce = []
  }
  async function message(payload) {
    if (closed || !matchesPhoneSignal(payload, { role, endpoint, remote })) return
    const { kind, data, from } = payload
    if (kind === 'hello') {
      if (!offeredPhone) { offeredPhone = from; onPhone() }
      return
    }
    lastPing = Date.now()
    if (kind === 'stop') return shut('O outro aparelho encerrou a câmera.', false)
    if (kind === 'offer' && role === 'phone' && !remote && data?.type === 'offer' && typeof data.sdp === 'string') {
      remote = from
      onStatus('connecting')
      await pc.setRemoteDescription(data)
      if (closed) return
      pc.addTrack(videoTrack, new MediaStream([videoTrack]))
      await pc.setLocalDescription(await pc.createAnswer())
      if (closed) return
      await publishDescription('answer')
      await flushIce()
    } else if (kind === 'answer' && role === 'desktop' && data?.type === 'answer' && typeof data.sdp === 'string' && !pc.remoteDescription) {
      await pc.setRemoteDescription(data)
      if (!closed) await flushIce()
    } else if (kind === 'ice' && data?.candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(data)
      else if (ice.length < 64) ice.push(data)
    }
  }
  // After pairing, keepalive travels directly over LAN. Realtime is needed
  // to begin the session, not to keep a working Wi-Fi stream alive.
  function useControl(dataChannel) {
    control = dataChannel
    control.onopen = () => { lastPing = Date.now() }
    control.onmessage = ({ data }) => {
      if (data === 'ping') lastPing = Date.now()
      if (data === 'stop') shut('O outro aparelho encerrou a câmera.', false)
    }
  }
  pc.ondatachannel = ({ channel: dataChannel }) => {
    if (role === 'phone' && !control && dataChannel.label === 'visionx-camera-control') useControl(dataChannel)
  }
  pc.onicecandidate = ({ candidate }) => {
    if (!candidate || closed) return
    if (!descriptionSent) { if (localIce.length < 64) localIce.push(candidate.toJSON()) }
    else void send('ice', candidate.toJSON()).catch(() => {})
  }
  pc.ontrack = ({ track }) => {
    if (role !== 'desktop' || track.kind !== 'video' || !remote || closed) return
    onTrack(track)
  }
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') {
      clearTimeout(expiry)
      onStatus('connected')
    }
    if (['failed', 'closed'].includes(pc.connectionState)) shut('A conexão da câmera caiu. Confira se os aparelhos estão no mesmo Wi-Fi.')
  }
  heartbeat = setInterval(() => {
    if (closed) return
    if (remote && Date.now() - lastPing > 18_000) { shut('O outro aparelho parou de responder.'); return }
    if (control?.readyState === 'open') {
      try { control.send('ping') } catch { /* timeout remoto */ }
    } else if (subscribed && remote) void send('ping').catch(() => {})
    else if (subscribed && role === 'phone') void send('hello').catch(() => {})
  }, 2500)
  expiry = setTimeout(() => shut('O link de câmera expirou. Gere outro no PC.'), PHONE_CAMERA_PAIR_MS)
  async function accept() {
    if (closed || role !== 'desktop' || remote || !offeredPhone) return
    remote = offeredPhone
    lastPing = Date.now()
    onStatus('connecting')
    try {
      await ready
      if (closed) return
      pc.addTransceiver('video', { direction: 'recvonly' })
      useControl(pc.createDataChannel('visionx-camera-control'))
      await pc.setLocalDescription(await pc.createOffer())
      await publishDescription('offer')
    } catch { shut('Não foi possível aceitar a câmera do celular.') }
  }
  if (role === 'phone') void ready.then(() => send('hello')).catch(() => {})
  return { ready, accept, close: () => shut('Câmera desconectada.') }
}
