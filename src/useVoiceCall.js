import { useEffect, useRef, useState } from 'react'
import { decodedVideoFrames, presenceVideoState } from './callStage'
import { holdCallSounds, playCallSound, prepareCallSounds, releaseCallSounds } from './callSounds'
import { isPeerJoinEvent } from './voiceCallReconnect'

// Voz e tela em salas pequenas: WebRTC ponto a ponto, com sinalização via Supabase.
// Para salas grandes ou NAT restritivo, configure um serviço SFU/TURN antes de publicar.
const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }]

function voicePreferences() {
  try { return JSON.parse(localStorage.getItem('polcord.settings.v1') || '{}') } catch { return {} }
}

export function useVoiceCall(supabase, user, onError) {
  const [joined, setJoined] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [channelId, setChannelId] = useState(null)
  const [muted, setMuted] = useState(false)
  const [serverMuted, setServerMuted] = useState(false)
  const [deafened, setDeafened] = useState(false)
  const [remote, setRemote] = useState([])
  const [remoteMuted, setRemoteMuted] = useState({})
  const [remoteServerMuted, setRemoteServerMuted] = useState({})
  const [remoteVideo, setRemoteVideo] = useState({})
  const [quality, setQuality] = useState('medium')
  const [speaking, setSpeaking] = useState({})
  const [screenStream, setScreenStream] = useState(null)
  const [cameraStream, setCameraStream] = useState(null)
  const deafenedRef = useRef(false)
  const mutedRef = useRef(false)
  const mutedByDeafenRef = useRef(false)
  const serverMutedRef = useRef(false)
  const state = useRef({ peers: new Map(), stream: null, inputStream: null, gainContext: null, gainNode: null, audioDestination: null, screenAudioSource: null, cinemaShare: false, screenCapture: null, soundAudios: new Set(), screen: null, camera: null, signal: null, presence: null, moderation: null, heartbeat: null, qualityInterval: null, qualityPending: false, statusUpdate: Promise.resolve(), inboundSamples: new Map(), peerJoinKeys: new Set(), channelId: null, userId: null, sessionId: null, accessToken: null, unloadCleanupSent: false, iceQueue: new Map(), generation: 0, joining: false, connected: false, audioContext: null, meters: new Map(), meterInterval: null })
  const errorRef = useRef(onError)
  errorRef.current = onError

  function publishRemote() {
    setRemote([...state.current.peers.entries()].map(([id, peer]) => ({ id, stream: peer.stream, videoReady: peer.videoReady })).filter((peer) => peer.stream))
  }
  async function playSoundLocally(path, volume) {
    if (!path || !state.current.connected || deafenedRef.current) return false
    const { data, error } = await supabase.storage.from('server-sounds').createSignedUrl(path, 60)
    if (error) { errorRef.current?.(error.message); return false }
    if (!state.current.connected) return false
    const audio = new Audio(data.signedUrl)
    audio.volume = Math.max(0, Math.min(1, volume))
    state.current.soundAudios.add(audio)
    audio.onended = audio.onerror = () => state.current.soundAudios.delete(audio)
    try { await audio.play(); return true }
    catch { state.current.soundAudios.delete(audio); errorRef.current?.('Não foi possível reproduzir este som.'); return false }
  }
  async function playRegisteredSound(sound, volume = 0.8) {
    if (!state.current.connected || !state.current.presence) return false
    const played = await playSoundLocally(sound.storage_path, volume)
    if (!played && !deafenedRef.current) return false
    const result = await state.current.presence.send({ type: 'broadcast', event: 'server-sound', payload: { path: sound.storage_path, sender: state.current.userId } })
    if (result !== 'ok') { errorRef.current?.('Não foi possível enviar o som para a chamada.'); return false }
    return true
  }
  async function refreshModeration(targetChannel) {
    const { data, error } = await supabase.from('call_moderation').select('user_id').eq('channel_id', targetChannel)
    if (error) throw error
    const current = state.current
    if (current.channelId !== targetChannel) return
    const mutedByServer = Object.fromEntries((data || []).map((row) => [row.user_id, true]))
    const localMuted = !!mutedByServer[current.userId]
    serverMutedRef.current = localMuted
    updateAudioMute()
    setServerMuted(localMuted)
    setRemoteServerMuted(mutedByServer)
  }
  function stopMeter(id) {
    const meter = state.current.meters.get(id)
    if (!meter) return
    meter.source.disconnect()
    meter.analyser.disconnect()
    meter.silentOutput.disconnect()
    state.current.meters.delete(id)
    setSpeaking((current) => {
      if (!(id in current)) return current
      const next = { ...current }
      delete next[id]
      return next
    })
  }
  function pollMeters() {
    const now = performance.now()
    const changes = {}
    for (const [id, meter] of state.current.meters) {
      let rms = 0
      if (meter.track.enabled && meter.track.readyState === 'live') {
        meter.analyser.getFloatTimeDomainData(meter.samples)
        let sum = 0
        for (const sample of meter.samples) {
          sum += sample * sample
        }
        rms = Math.sqrt(sum / meter.samples.length)
      }
      meter.consecutive = rms >= 0.01 ? meter.consecutive + 1 : 0
      if (rms >= 0.022 || meter.consecutive >= 2) meter.lastVoice = now
      const active = meter.lastVoice > 0 && now - meter.lastVoice < 180
      if (meter.active !== active) {
        meter.active = active
        changes[id] = active
      }
    }
    if (Object.keys(changes).length) setSpeaking((current) => ({ ...current, ...changes }))
  }
  function startMeter(id, stream) {
    const track = stream.getAudioTracks()[0]
    if (!track || state.current.meters.has(id)) return
    const current = state.current
    if (!current.audioContext) {
      current.audioContext = prepareCallSounds()
      if (!current.audioContext) return
      current.meterInterval = window.setInterval(pollMeters, 35)
    }
    const source = current.audioContext.createMediaStreamSource(new MediaStream([track]))
    const analyser = current.audioContext.createAnalyser()
    analyser.fftSize = 512
    const silentOutput = current.audioContext.createGain()
    silentOutput.gain.value = 0
    source.connect(analyser)
    analyser.connect(silentOutput)
    silentOutput.connect(current.audioContext.destination)
    current.meters.set(id, { track, source, analyser, silentOutput, samples: new Float32Array(analyser.fftSize), consecutive: 0, lastVoice: 0, active: false })
  }
  function stopAllMeters() {
    const current = state.current
    if (current.meterInterval) clearInterval(current.meterInterval)
    current.meterInterval = null
    for (const id of [...current.meters.keys()]) stopMeter(id)
    current.audioContext = null
    setSpeaking({})
  }
  async function measureQuality() {
    const current = state.current
    if (!current.channelId || current.qualityPending) return
    const generation = current.generation
    current.qualityPending = true
    let next = 'good'
    try {
      if (!navigator.onLine) next = 'bad'
      else if (current.peers.size) {
        for (const [id, peer] of current.peers) {
          const { pc } = peer
          if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) { next = 'bad'; continue }
          if (pc.connectionState !== 'connected') { if (next !== 'bad') next = 'medium'; continue }
          const stats = await pc.getStats()
          if (!peer.videoReady && peer.stream.getVideoTracks().some((track) => track.readyState === 'live' && !track.muted)) {
            if (decodedVideoFrames(stats) > peer.videoBaselineFrames) {
              peer.videoReady = true
              publishRemote()
            }
          }
          for (const report of stats.values()) {
            if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.nominated && Number.isFinite(report.currentRoundTripTime)) {
              const rtt = report.currentRoundTripTime * 1000
              if (rtt >= 350) next = 'bad'
              else if (rtt >= 160 && next === 'good') next = 'medium'
            }
            if (report.type === 'inbound-rtp' && (report.kind === 'audio' || report.mediaType === 'audio')) {
              const previous = current.inboundSamples.get(id)
              const received = report.packetsReceived || 0
              const lost = report.packetsLost || 0
              if (previous && previous.reportId === report.id) {
                const deltaReceived = Math.max(0, received - previous.received)
                const deltaLost = Math.max(0, lost - previous.lost)
                const total = deltaReceived + deltaLost
                if (total >= 20) {
                  const lossRate = deltaLost / total
                  if (lossRate >= 0.08) next = 'bad'
                  else if (lossRate >= 0.025 && next === 'good') next = 'medium'
                }
              }
              current.inboundSamples.set(id, { reportId: report.id, received, lost })
              if (Number.isFinite(report.jitter)) {
                if (report.jitter >= 0.06) next = 'bad'
                else if (report.jitter >= 0.03 && next === 'good') next = 'medium'
              }
            }
          }
        }
      } else {
        const started = performance.now()
        const { error } = await supabase.from('call_peers').select('user_id').eq('channel_id', current.channelId).eq('user_id', current.userId).limit(1)
        if (error) next = 'bad'
        else {
          const latency = performance.now() - started
          next = latency >= 800 ? 'bad' : latency >= 350 ? 'medium' : 'good'
        }
      }
    } catch { next = 'bad' }
    finally {
      current.qualityPending = false
      if (generation === current.generation && current.channelId) setQuality(next)
    }
  }
  async function send(kind, toUser, payload) {
    const current = state.current
    if (!current.channelId || !current.userId) return
    const { error } = await supabase.from('call_signals').insert({
      channel_id: current.channelId, from_user: current.userId, to_user: toUser, kind, payload,
    })
    if (error) errorRef.current?.(error.message)
  }
  function publishPeerStatus() {
    const current = state.current
    if (!current.connected || !current.channelId || !current.userId) return
    const channel = current.channelId
    const userId = current.userId
    current.statusUpdate = current.statusUpdate.then(async () => {
      if (!current.connected || current.channelId !== channel || current.userId !== userId) return
      const { error } = await supabase.from('call_peers').update({
        mic_muted: mutedRef.current,
        deafened: deafenedRef.current,
        sharing_screen: !!current.screen,
      }).eq('channel_id', channel).eq('user_id', userId)
      if (error) errorRef.current?.(error.message)
    }).catch((error) => errorRef.current?.(error.message))
  }
  function trackPresence() {
    const current = state.current
    if (!current.presence) return
    void current.presence.track({
      muted: mutedRef.current,
      camera: Boolean(current.camera),
      screen: Boolean(current.screen),
    })
  }
  function closePeer(id, notify = true) {
    const current = state.current
    const peer = current.peers.get(id)
    if (!peer) return
    if (peer.videoProbeTimer) clearTimeout(peer.videoProbeTimer)
    peer.videoProbeTimer = null
    stopMeter(id)
    current.inboundSamples.delete(id)
    current.peers.delete(id)
    peer.pc.close()
    if (notify) publishRemote()
  }
  function attachVideoTransceiver(pc, peer) {
    const current = state.current
    const videoSource = current.screen || current.camera
    const videoTrack = videoSource?.getVideoTracks()[0] || null
    let video = pc.getTransceivers().find((transceiver) => transceiver.receiver?.track?.kind === 'video' || transceiver.sender?.track?.kind === 'video')
    if (!video) {
      video = pc.addTransceiver(videoTrack || 'video', { direction: videoTrack ? 'sendrecv' : 'recvonly', streams: videoSource ? [videoSource] : [] })
    } else {
      video.direction = videoTrack ? 'sendrecv' : 'recvonly'
    }
    peer.videoTransceiver = video
    peer.videoSender = video.sender
    return { video, videoTrack }
  }
  function peerFor(id, { createVideoTransceiver = true } = {}) {
    const current = state.current
    if (current.peers.has(id)) return current.peers.get(id)
    const pc = new RTCPeerConnection({ iceServers })
    const stream = new MediaStream()
    const peer = { pc, stream, videoTransceiver: null, videoSender: null, videoReady: false, videoBaselineFrames: 0, videoProbeTimer: null, sessionId: null, joinedAt: null }
    for (const track of current.stream?.getTracks() || []) pc.addTrack(track, current.stream)
    if (createVideoTransceiver) attachVideoTransceiver(pc, peer)
    pc.onicecandidate = (event) => { if (event.candidate) send('ice', id, event.candidate.toJSON()) }
    pc.ontrack = (event) => {
      const track = event.track
      stream.addTrack(track)
      // Só mostramos vídeo depois que chegam frames decodificados de verdade.
      // Uma faixa vazia ou sem frames após recarregar não pode virar palco preto.
      if (track.kind === 'video') {
        const stopProbe = () => {
          if (peer.videoProbeTimer) clearTimeout(peer.videoProbeTimer)
          peer.videoProbeTimer = null
        }
        const probeVideoFrames = async (attempt = 0) => {
          stopProbe()
          if (current.peers.get(id) !== peer || track.readyState === 'ended' || track.muted) {
            peer.videoReady = false
            publishRemote()
            return
          }
          try {
            const frames = decodedVideoFrames(await pc.getStats())
            if (current.peers.get(id) !== peer || track.readyState === 'ended' || track.muted) return
            if (frames > peer.videoBaselineFrames) {
              peer.videoReady = true
              publishRemote()
              return
            }
          } catch { /* fallback no próximo ciclo */ }
          if (attempt < 15) {
            peer.videoProbeTimer = window.setTimeout(() => { void probeVideoFrames(attempt + 1) }, 200)
          }
        }
        peer.videoReady = false
        track.onmute = () => {
          stopProbe()
          peer.videoReady = false
          publishRemote()
          void pc.getStats().then((stats) => {
            if (current.peers.get(id) === peer) peer.videoBaselineFrames = Math.max(peer.videoBaselineFrames, decodedVideoFrames(stats))
          }).catch(() => {})
        }
        track.onunmute = () => { void probeVideoFrames(0) }
        track.onended = () => { stopProbe(); peer.videoReady = false; stream.removeTrack(track); publishRemote() }
        if (!track.muted && event.transceiver?.direction !== 'inactive' && event.transceiver?.currentDirection !== 'inactive') {
          void probeVideoFrames(0)
        }
      } else {
        track.onended = () => { stream.removeTrack(track); publishRemote() }
        startMeter(id, stream)
      }
      publishRemote()
    }
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(pc.connectionState)) closePeer(id)
    }
    current.peers.set(id, peer)
    return peer
  }
  async function handleSignal(signal) {
    const current = state.current
    if (!current.channelId || signal.channel_id !== current.channelId || signal.to_user !== current.userId || signal.from_user === current.userId) return
    const id = signal.from_user
    try {
      const payload = signal.payload || {}
      if (signal.kind === 'offer') {
        const existing = current.peers.get(id)
        if (existing && existing.sessionId && payload.sessionId && existing.sessionId !== payload.sessionId) {
          closePeer(id)
          current.iceQueue.delete(id)
        }
        const peer = peerFor(id, { createVideoTransceiver: false })
        if (payload.sessionId) peer.sessionId = payload.sessionId
        const { pc } = peer
        if (pc.signalingState !== 'stable') {
          if (current.userId > id) await pc.setLocalDescription({ type: 'rollback' })
          else return
        }
        await pc.setRemoteDescription({ type: payload.type, sdp: payload.sdp })
        const { videoTrack } = attachVideoTransceiver(pc, peer)
        if (videoTrack && peer.videoSender && peer.videoSender.track !== videoTrack) await peer.videoSender.replaceTrack(videoTrack)
        for (const ice of current.iceQueue.get(id) || []) await pc.addIceCandidate(ice)
        current.iceQueue.delete(id)
        await pc.setLocalDescription(await pc.createAnswer())
        await send('answer', id, { ...pc.localDescription.toJSON(), sessionId: current.sessionId })
      } else if (signal.kind === 'answer') {
        const peer = current.peers.get(id)
        if (!peer) return
        if (peer.sessionId && payload.sessionId && peer.sessionId !== payload.sessionId) return
        if (payload.sessionId) peer.sessionId = payload.sessionId
        await peer.pc.setRemoteDescription({ type: payload.type, sdp: payload.sdp })
        for (const ice of current.iceQueue.get(id) || []) await peer.pc.addIceCandidate(ice)
        current.iceQueue.delete(id)
      } else if (signal.kind === 'ice') {
        const { pc } = peerFor(id, { createVideoTransceiver: false })
        if (pc.remoteDescription) await pc.addIceCandidate(payload)
        else current.iceQueue.set(id, [...current.iceQueue.get(id) || [], payload])
      }
    } catch (error) { errorRef.current?.(`Falha na call: ${error.message}`) }
  }
  async function offer(id) {
    const peer = peerFor(id)
    if (!peer.videoTransceiver) attachVideoTransceiver(peer.pc, peer)
    await peer.pc.setLocalDescription(await peer.pc.createOffer())
    await send('offer', id, { ...peer.pc.localDescription.toJSON(), sessionId: state.current.sessionId })
  }
  async function join(nextChannelId) {
    if (!supabase || !user || !nextChannelId || state.current.joining) return
    if (state.current.channelId === nextChannelId) return
    prepareCallSounds()
    if (state.current.channelId) await leave()
    holdCallSounds()
    state.current.joining = true
    setConnecting(true)
    const generation = ++state.current.generation
    state.current.unloadCleanupSent = false
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microfone indisponível neste navegador.')
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Sessão expirada. Entre novamente para usar a chamada.')
      state.current.accessToken = session.access_token
      const preferences = voicePreferences()
      // Sem permissão de microfone ainda é possível entrar na call: usa-se uma faixa silenciosa.
      let inputStream = null
      let micDenied = false
      try {
        inputStream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: preferences.microphoneId ? { ideal: preferences.microphoneId } : undefined, echoCancellation: preferences.echoCancellation !== false, noiseSuppression: false, autoGainControl: preferences.autoGain !== false }, video: false })
      } catch (error) {
        if (['NotAllowedError', 'SecurityError', 'NotFoundError', 'OverconstrainedError'].includes(error.name)) micDenied = true
        else throw error
      }
      if (generation !== state.current.generation) { inputStream?.getTracks().forEach((track) => track.stop()); return }
      async function applyRNNoise(context, source, destination, enabled) {
    if (!enabled || !context.audioWorklet) return source.connect(destination)
    try {
      await context.audioWorklet.addModule(new URL('./rnnoise-worklet.js', import.meta.url))
    } catch { return source.connect(destination) }
    const node = new AudioWorkletNode(context, 'rnnoise-processor', { processorOptions: { enabled } })
    state.current.rnnoiseNode = node
    source.connect(node).connect(destination)
    return node
  }

  const gainContext = new AudioContext()
      const gainNode = gainContext.createGain()
      gainNode.gain.value = Math.max(0, Math.min(2, Number(preferences.microphoneGain ?? 100) / 100))
      const destination = gainContext.createMediaStreamDestination()
      if (inputStream) {
        const source = gainContext.createMediaStreamSource(inputStream)
        await applyRNNoise(gainContext, source, gainNode, preferences.noiseSuppression !== false)
        gainNode.connect(destination)
      }
      const stream = destination.stream
      stream.getAudioTracks().forEach((track) => { track.enabled = false })
      const current = state.current
      current.inputStream = inputStream
      current.gainContext = gainContext
      current.gainNode = gainNode
      current.audioDestination = destination
      current.stream = stream
      updateAudioMute()
      startMeter('local', stream)
      if (micDenied) {
        setLocalMute(true)
        errorRef.current?.('Sem permissão de microfone: você entrou sem falar. Libere o acesso ao microfone para ativá-lo.')
      }
      current.channelId = nextChannelId
      current.userId = user.id
      current.sessionId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`
      await refreshModeration(nextChannelId)
      if (generation !== current.generation) return
      const signal = supabase.channel(`call-signals:${user.id}:${nextChannelId}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_signals', filter: `to_user=eq.${user.id}` }, ({ new: row }) => handleSignal(row))
      const presence = supabase.channel(`call-peers:${nextChannelId}`, { config: { presence: { key: user.id } } })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'call_peers', filter: `channel_id=eq.${nextChannelId}` }, ({ eventType, new: row, old }) => {
          const id = row?.user_id || old?.user_id
          const peerJoined = isPeerJoinEvent(eventType, row, old)
          // Um mesmo ingresso pode gerar mais de um evento; toca o som e offers apenas uma vez.
          const joinKey = peerJoined && id && row?.joined_at ? `${id}:${row.joined_at}` : null
          const freshJoin = !!joinKey && !current.peerJoinKeys.has(joinKey)
          if (freshJoin) current.peerJoinKeys.add(joinKey)
          if (id && id !== current.userId && current.connected && (freshJoin || eventType === 'DELETE')) playCallSound(freshJoin ? 'join' : 'leave')
          if (freshJoin && id && id !== current.userId && current.userId < id && (!current.peers.has(id) || eventType === 'UPDATE')) {
            if (current.peers.has(id)) closePeer(id, false)
            void offer(id).then(() => {
              const created = current.peers.get(id)
              if (created && row?.joined_at) created.joinedAt = row.joined_at
            }).catch((error) => errorRef.current?.(error.message))
          }
          if (eventType === 'DELETE' && id && current.peers.has(id)) closePeer(id)
        })
        .on('presence', { event: 'sync' }, () => {
          const mutedByUser = {}
          const videoByUser = {}
          for (const [id, sessions] of Object.entries(presence.presenceState())) {
            if (id === user.id) continue
            mutedByUser[id] = sessions.some((session) => session.muted === true)
            const videoState = presenceVideoState(sessions)
            if (videoState) videoByUser[id] = videoState
          }
          setRemoteMuted(mutedByUser)
          setRemoteVideo(videoByUser)
        })
        .on('broadcast', { event: 'server-sound' }, ({ payload }) => {
          if (payload?.sender !== user.id && typeof payload?.path === 'string') {
            let volume = 80
            try { volume = Number(localStorage.getItem('polcord.soundboard.volume') ?? 80) } catch { /* usar padrão */ }
            void playSoundLocally(payload.path, volume / 100)
          }
        })
      const moderation = supabase.channel(`call-moderation:${nextChannelId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'call_moderation' }, ({ new: row, old }) => {
          if ((row?.channel_id || old?.channel_id) === nextChannelId) void refreshModeration(nextChannelId).catch((error) => errorRef.current?.(error.message))
        })
      current.signal = signal
      current.presence = presence
      current.moderation = moderation
      const subscribed = Promise.all([
        new Promise((resolve, reject) => signal.subscribe((status) => status === 'SUBSCRIBED' ? resolve() : ['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status) && reject(new Error('Sinalização indisponível')))),
        new Promise((resolve, reject) => presence.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            trackPresence()
            resolve()
          } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) reject(new Error('Presença indisponível'))
        })),
        new Promise((resolve, reject) => moderation.subscribe((status) => status === 'SUBSCRIBED' ? resolve() : ['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status) && reject(new Error('Moderação de voz indisponível')))),
      ])
      await Promise.race([subscribed, new Promise((_, reject) => setTimeout(() => reject(new Error('Tempo esgotado ao entrar na call')), 12_000))])
      if (generation !== current.generation) return
      await refreshModeration(nextChannelId)
      if (generation !== current.generation) return
      const { data: peers, error: peersError } = await supabase.from('call_peers').select('user_id,heartbeat_at').eq('channel_id', nextChannelId)
      if (peersError) throw peersError
      const joinedAt = new Date().toISOString()
      const { error: joinError } = await supabase.from('call_peers').upsert({ channel_id: nextChannelId, user_id: user.id, joined_at: joinedAt, heartbeat_at: joinedAt, mic_muted: mutedRef.current, deafened: deafenedRef.current, sharing_screen: false })
      if (joinError) throw joinError
      if (generation !== current.generation) return
      current.connected = true
      setJoined(true)
      setChannelId(nextChannelId)
      playCallSound('join')
      setQuality('medium')
      void measureQuality()
      current.qualityInterval = window.setInterval(measureQuality, 8_000)
      current.heartbeat = window.setInterval(() => {
        supabase.from('call_peers').update({ heartbeat_at: new Date().toISOString() }).eq('channel_id', nextChannelId).eq('user_id', user.id).then(({ error }) => { if (error) errorRef.current?.(error.message) })
      }, 10_000)
      for (const peer of peers || []) {
        if (peer.user_id !== user.id && user.id < peer.user_id && !current.peers.has(peer.user_id) && Date.now() - new Date(peer.heartbeat_at).getTime() < 60_000) await offer(peer.user_id)
      }
    } catch (error) {
      errorRef.current?.(error.message || 'Não foi possível entrar na call.')
      if (generation === state.current.generation) await leave()
    } finally {
      if (generation === state.current.generation) {
        state.current.joining = false
        setConnecting(false)
      }
    }
  }
  async function leave() {
    const current = state.current
    current.generation += 1
    current.joining = false
    const oldChannel = current.channelId
    const oldUser = current.userId
    if (current.connected) playCallSound('leave')
    current.connected = false
    releaseCallSounds()
    if (current.heartbeat) clearInterval(current.heartbeat)
    current.heartbeat = null
    if (current.qualityInterval) clearInterval(current.qualityInterval)
    current.qualityInterval = null
    current.inboundSamples.clear()
    current.peerJoinKeys.clear()
    setQuality('medium')
    for (const peer of current.peers.values()) {
      if (peer.videoProbeTimer) clearTimeout(peer.videoProbeTimer)
      peer.videoProbeTimer = null
      peer.pc.close()
    }
    current.peers.clear()
    current.iceQueue.clear()
    for (const audio of current.soundAudios) { audio.pause(); audio.src = '' }
    current.soundAudios.clear()
    stopAllMeters()
    current.stream?.getTracks().forEach((track) => track.stop())
    current.inputStream?.getTracks().forEach((track) => track.stop())
    current.screenAudioSource?.disconnect()
    current.rnnoiseNode?.disconnect()
    if (current.gainContext) void current.gainContext.close().catch(() => {})
    current.inputStream = null
    current.gainContext = null
    current.gainNode = null
    current.audioDestination = null
    current.screenAudioSource = null
    current.rnnoiseNode = null
    current.screen?.getTracks().forEach((track) => { track.onended = null; track.stop() })
    current.camera?.getTracks().forEach((track) => { track.onended = null; track.stop() })
    current.stream = null
    current.screen = null
    current.cinemaShare = false
    current.screenCapture = null
    current.camera = null
    setScreenStream(null)
    setCameraStream(null)
    current.channelId = null
    current.userId = null
    current.sessionId = null
    setRemote([])
    setRemoteMuted({})
    setRemoteServerMuted({})
    setRemoteVideo({})
    setServerMuted(false)
    serverMutedRef.current = false
    setJoined(false)
    setConnecting(false)
    setChannelId(null)
    const removal = oldChannel && oldUser
      ? supabase?.from('call_peers').delete().eq('channel_id', oldChannel).eq('user_id', oldUser)
      : null
    await Promise.all([
      removal,
      current.signal && supabase?.removeChannel(current.signal),
      current.presence && supabase?.removeChannel(current.presence),
      current.moderation && supabase?.removeChannel(current.moderation),
    ])
    current.signal = null
    current.presence = null
    current.moderation = null
  }
  function updateAudioMute() {
    const current = state.current
    const micEnabled = !mutedRef.current && !serverMutedRef.current
    // O áudio da aba entra depois do ganho do microfone: silenciar a voz não corta o filme.
    if (current.gainNode) current.gainNode.gain.value = micEnabled ? Math.max(0, Math.min(2, Number(voicePreferences().microphoneGain ?? 100) / 100)) : 0
    current.stream?.getAudioTracks().forEach((track) => { track.enabled = micEnabled || (current.cinemaShare && !!current.screenAudioSource) })
  }
  function setLocalMute(next) {
    mutedRef.current = next
    updateAudioMute()
    setMuted(next)
    if (state.current.connected) trackPresence()
  }
  function toggleMute() {
    if (serverMutedRef.current) return errorRef.current?.('Seu microfone foi silenciado pela moderação.')
    const next = !mutedRef.current
    if (!next && deafenedRef.current) {
      // Reativar o microfone também reativa o áudio quando o fone estava mutado.
      deafenedRef.current = false
      setDeafened(false)
    }
    mutedByDeafenRef.current = false
    setLocalMute(next)
    publishPeerStatus()
    playCallSound(next ? 'mute' : 'unmute')
  }
  async function moderateMute(targetUser, targetChannel, shouldMute) {
    if (!supabase || !targetUser || !targetChannel) return false
    const { error } = await supabase.rpc('set_call_moderation_mute', {
      target_channel: targetChannel, target_user: targetUser, should_mute: shouldMute,
    })
    if (error) { errorRef.current?.(error.message); return false }
    if (state.current.channelId === targetChannel) {
      try { await refreshModeration(targetChannel) }
      catch (refreshError) { errorRef.current?.(refreshError.message) }
    }
    return true
  }
  function toggleDeafen() {
    const next = !deafenedRef.current
    if (next) {
      // Ativar o batalhão também silencia o microfone; lembra que foi automático.
      if (!mutedRef.current) { mutedByDeafenRef.current = true; setLocalMute(true) }
      else mutedByDeafenRef.current = false
    } else if (mutedByDeafenRef.current && !serverMutedRef.current) {
      // Ao desativar, desmuta o que foi silenciado junto (respeitando moderação).
      mutedByDeafenRef.current = false
      setLocalMute(false)
    } else mutedByDeafenRef.current = false
    deafenedRef.current = next
    setDeafened(next)
    publishPeerStatus()
    playCallSound(next ? 'deafen' : 'undeafen')
  }
  async function replaceVideoTrack(track) {
    await Promise.all([...state.current.peers.entries()].map(async ([id, peer]) => {
      const { pc, videoSender, videoTransceiver } = peer
      if (videoTransceiver) videoTransceiver.direction = track ? 'sendrecv' : 'recvonly'
      if (videoSender) await videoSender.replaceTrack(track || null)
      if (pc.signalingState === 'stable') await offer(id)
    }))
  }
  async function toggleCamera() {
    const current = state.current
    if (!joined) return errorRef.current?.('Entre na call antes de ligar a câmera.')
    if (current.camera) {
      current.camera.getTracks().forEach((track) => track.stop())
      current.camera = null
      setCameraStream(null)
      trackPresence()
      await replaceVideoTrack(null)
      return
    }
    try {
      const camera = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      if (!state.current.channelId) { camera.getTracks().forEach((track) => track.stop()); return }
      if (current.screen) {
        current.screenAudioSource?.disconnect()
        current.screenAudioSource = null
        current.screen.getTracks().forEach((track) => { track.onended = null; track.stop() })
        current.screen = null
        current.cinemaShare = false
        updateAudioMute()
        setScreenStream(null)
        publishPeerStatus()
        playCallSound('screenStop')
      }
      current.camera = camera
      setCameraStream(camera)
      trackPresence()
      camera.getVideoTracks()[0].onended = () => { if (current.camera === camera) void toggleCamera() }
      await replaceVideoTrack(camera.getVideoTracks()[0])
    } catch (error) { if (error.name !== 'NotAllowedError') errorRef.current?.(error.message) }
  }
  async function stopScreen() {
    const current = state.current
    current.screenCapture = null
    if (!current.screen) return
    current.screenAudioSource?.disconnect()
    current.screenAudioSource = null
    current.screen.getTracks().forEach((track) => { track.onended = null; track.stop() })
    current.screen = null
    current.cinemaShare = false
    updateAudioMute()
    setScreenStream(null)
    trackPresence()
    publishPeerStatus()
    playCallSound('screenStop')
    await replaceVideoTrack(null)
  }
  async function stopCinemaScreen() {
    const current = state.current
    if (current.screenCapture?.cinema) current.screenCapture = null
    if (current.cinemaShare) await stopScreen()
  }
  async function startScreen({ cinema = false, verify = null, capture = null } = {}) {
    const current = state.current
    if (!current.connected) { errorRef.current?.('Entre na chamada antes de transmitir a tela.'); return false }
    if (current.screenCapture || current.screen) return false
    const request = { cinema }
    const generation = current.generation
    current.screenCapture = request
    const active = () => current.connected && current.generation === generation && current.screenCapture === request
    let screen
    try {
      prepareCallSounds()
      const preferences = voicePreferences()
      // O seletor precisa abrir diretamente a partir do clique.
      screen = await (capture ? capture() : navigator.mediaDevices.getDisplayMedia(cinema
        ? { video: { displaySurface: 'browser' }, audio: true, selfBrowserSurface: 'exclude', systemAudio: 'exclude', surfaceSwitching: 'exclude' }
        : { video: true, audio: true }))
      if (!active()) return false
      const chosen = capture ? null : ((await window.polcordDesktop?.takeShareOptions?.()) || null)
      const track = screen.getVideoTracks()[0]
      if (!track || track.readyState !== 'live') return false
      const surface = track.getSettings?.().displaySurface
      if (cinema && (surface === 'monitor' || (!capture && surface !== 'browser' && !(surface === 'window' && window.polcordDesktop?.webview)))) {
        errorRef.current?.('Escolha só a aba do filme, nunca a tela inteira.')
        return false
      }
      const resolution = Number(chosen?.resolution || preferences.screenResolution || 720)
      const fps = Number(chosen?.fps || preferences.screenFps || 30)
      try { await track.applyConstraints({ frameRate: { ideal: fps }, height: { ideal: resolution } }) } catch { /* a fonte pode não aceitar */ }
      if (!active() || (verify && !(await verify())) || !active() || track.readyState !== 'live') return false
      const wantAudio = cinema || (typeof chosen?.audio === 'boolean' ? chosen.audio : !!preferences.shareScreenAudio)
      if (!wantAudio) screen.getAudioTracks().forEach((audioTrack) => audioTrack.stop())
      const audioTracks = screen.getAudioTracks().filter((audioTrack) => audioTrack.readyState === 'live')
      if (audioTracks.length && current.gainContext && current.audioDestination) {
        current.screenAudioSource = current.gainContext.createMediaStreamSource(new MediaStream(audioTracks))
        current.screenAudioSource.connect(current.audioDestination)
        void current.gainContext.resume().catch(() => {})
      }
      if (cinema && !audioTracks.length) errorRef.current?.('Imagem sem som. Para tocar o áudio do filme, compartilhe uma aba com o áudio marcado.')
      if (current.camera) {
        current.camera.getTracks().forEach((cameraTrack) => { cameraTrack.onended = null; cameraTrack.stop() })
        current.camera = null
        setCameraStream(null)
      }
      if ('contentHint' in track) track.contentHint = !cinema && (chosen?.optimize || preferences.screenOptimize) === 'detail' ? 'detail' : 'motion'
      current.screen = screen
      current.cinemaShare = cinema
      updateAudioMute()
      track.onended = () => { if (current.screen === screen) void stopScreen() }
      await replaceVideoTrack(track)
      if (!active() || current.screen !== screen) return false
      setScreenStream(screen)
      trackPresence()
      publishPeerStatus()
      playCallSound('screenStart')
      return true
    } catch (error) {
      if (screen && current.screen === screen) await stopScreen().catch(() => {})
      if (error.name !== 'NotAllowedError') errorRef.current?.(error.message)
      return false
    } finally {
      if (screen && current.screen !== screen) screen.getTracks().forEach((track) => track.stop())
      if (current.screenCapture === request) current.screenCapture = null
    }
  }
  async function toggleScreen() {
    if (state.current.screen) await stopScreen()
    else await startScreen()
  }
  useEffect(() => {
    const updateGain = (event) => { if (state.current.gainNode && !mutedRef.current && !serverMutedRef.current) state.current.gainNode.gain.value = Math.max(0, Math.min(2, Number(event.detail?.microphoneGain ?? 100) / 100)) }
    window.addEventListener('polcord-settings-change', updateGain)
    return () => window.removeEventListener('polcord-settings-change', updateGain)
  }, [])
  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_event, session) => { state.current.accessToken = session?.access_token || null })
    const onPageHide = () => {
      const current = state.current
      if (!current.channelId || !current.userId || !current.accessToken || current.unloadCleanupSent) return
      current.unloadCleanupSent = true
      const baseUrl = import.meta.env.VITE_SUPABASE_URL
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
      if (!baseUrl || !anonKey) return
      const url = `${baseUrl}/rest/v1/call_peers?channel_id=eq.${encodeURIComponent(current.channelId)}&user_id=eq.${encodeURIComponent(current.userId)}`
      void fetch(url, { method: 'DELETE', keepalive: true, headers: { apikey: anonKey, Authorization: `Bearer ${current.accessToken}`, Prefer: 'return=minimal' } }).catch(() => {})
      void leave()
    }
    window.addEventListener('beforeunload', onPageHide)
    window.addEventListener('pagehide', onPageHide)
    return () => { window.removeEventListener('beforeunload', onPageHide); window.removeEventListener('pagehide', onPageHide); data.subscription.unsubscribe() }
  }, [supabase])
  useEffect(() => () => { void leave() }, [])
  return { joined, connecting, channelId, muted, serverMuted, deafened, remote, remoteMuted, remoteServerMuted, remoteVideo, speaking, quality, screenStream, cameraStream, join, leave, toggleMute, moderateMute, toggleDeafen, toggleCamera, toggleScreen, startScreen, stopCinemaScreen, playRegisteredSound }
}
