import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Clapperboard, Headphones, MonitorUp, Clock3, Grid2X2, Link2, Menu, Play, Popcorn, RefreshCw, X } from 'lucide-react'
import { cinemaAudienceStream, normalizeCinemaUrl, readCinemaRecents } from './cinemaChannel.js'

const services = [
  { id: 'netflix', name: 'Netflix', mark: 'N', url: 'https://www.netflix.com' },
  { id: 'max', name: 'HBO Max', mark: 'max', url: 'https://www.max.com' },
  { id: 'disney', name: 'Disney+', mark: 'Disney+', url: 'https://www.disneyplus.com' },
  { id: 'prime', name: 'Prime Video', mark: 'prime video', url: 'https://www.primevideo.com' },
  { id: 'youtube', name: 'YouTube', mark: '▶', url: 'https://www.youtube.com' },
  { id: 'crunchyroll', name: 'Crunchyroll', mark: '◉', url: 'https://www.crunchyroll.com' },
  { id: 'paramount', name: 'Paramount+', mark: '★', url: 'https://www.paramountplus.com' },
  { id: 'other', name: 'Outros Apps', mark: 'grid' },
]

function CinemaBrowser({ channel, onOpenChannels, onNotice, onShare, onEnd, sharing, busy, onMute, muted }) {
  const [selected, setSelected] = useState('netflix')
  const [recents] = useState(() => readCinemaRecents(channel.id))
  const [browserUrl, setBrowserUrl] = useState('')
  const [address, setAddress] = useState('')
  const [browserTitle, setBrowserTitle] = useState('')
  const [browserLoading, setBrowserLoading] = useState(false)
  const [browserHistory, setBrowserHistory] = useState({ back: false, forward: false })
  const browser = useRef(null)
  const hasInternalBrowser = Boolean(window.polcordDesktop?.webview)

  useEffect(() => {
    const view = browser.current
    if (!view || !browserUrl) return undefined

    const syncNavigation = (event) => {
      const url = event?.url || view.getURL?.() || browserUrl
      if (url) setAddress(url)
      setBrowserHistory({ back: Boolean(view.canGoBack?.()), forward: Boolean(view.canGoForward?.()) })
    }
    const startLoading = () => setBrowserLoading(true)
    const stopLoading = (event) => {
      setBrowserLoading(false)
      syncNavigation(event)
    }
    const updateTitle = (event) => setBrowserTitle(event?.title || '')
    const failLoading = (event) => {
      setBrowserLoading(false)
      if (event?.errorCode !== -3) onNotice(`Não foi possível abrir este site: ${event?.errorDescription || 'erro de navegação'}.`)
    }

    view.addEventListener('dom-ready', syncNavigation)
    view.addEventListener('did-navigate', syncNavigation)
    view.addEventListener('did-navigate-in-page', syncNavigation)
    view.addEventListener('did-start-loading', startLoading)
    view.addEventListener('did-stop-loading', stopLoading)
    view.addEventListener('page-title-updated', updateTitle)
    view.addEventListener('did-fail-load', failLoading)
    return () => {
      view.removeEventListener('dom-ready', syncNavigation)
      view.removeEventListener('did-navigate', syncNavigation)
      view.removeEventListener('did-navigate-in-page', syncNavigation)
      view.removeEventListener('did-start-loading', startLoading)
      view.removeEventListener('did-stop-loading', stopLoading)
      view.removeEventListener('page-title-updated', updateTitle)
      view.removeEventListener('did-fail-load', failLoading)
    }
  }, [browserUrl, onNotice])

  function openBrowser(rawUrl, title = '') {
    const url = normalizeCinemaUrl(rawUrl)
    if (!url) return onNotice('Use um link válido começando com http:// ou https://.')
    if (!hasInternalBrowser) {
      window.open(url, '_blank', 'noopener,noreferrer')
      return
    }
    setBrowserTitle(title)
    setAddress(url)
    setBrowserHistory({ back: false, forward: false })
    setBrowserUrl(url)
  }

  function choose(item) {
    setSelected(item.id)
    if (item.url) openBrowser(item.url, item.name)
  }

  function navigateAddress(event) {
    event.preventDefault()
    const url = normalizeCinemaUrl(address)
    if (!url) return onNotice('Use um link válido começando com http:// ou https://.')
    if (browser.current?.loadURL) browser.current.loadURL(url)
    else setBrowserUrl(url)
  }

  if (browserUrl && hasInternalBrowser) return <section className="pc-cinema-page pc-cinema-browser-open" aria-label="Navegador do Modo Cinema">
    <div className="pc-cinema-browser-toolbar">
      <div className="pc-cinema-browser-actions">
        <button type="button" title="Voltar" aria-label="Voltar" disabled={!browserHistory.back} onClick={() => browser.current?.goBack?.()}><ArrowLeft size={18} /></button>
        <button type="button" title="Avançar" aria-label="Avançar" disabled={!browserHistory.forward} onClick={() => browser.current?.goForward?.()}><ArrowRight size={18} /></button>
        <button type="button" title="Recarregar" aria-label="Recarregar" onClick={() => browser.current?.reload?.()} className={browserLoading ? 'loading' : ''}><RefreshCw size={17} /></button>
      </div>
      <form className="pc-cinema-browser-address" onSubmit={navigateAddress}>
        <Link2 size={16} />
        <input value={address} onChange={(event) => setAddress(event.target.value)} aria-label="Endereço do navegador" spellCheck="false" />
      </form>
      <span className="pc-cinema-browser-title">{browserTitle || 'Modo Cinema'}</span>
      <CinemaControls {...{ onShare, onEnd, sharing, busy, onMute, muted }} />
      <button className="pc-cinema-browser-close" type="button" title="Voltar aos aplicativos" aria-label="Voltar aos aplicativos" onClick={() => setBrowserUrl('')}><X size={19} /></button>
    </div>
    <webview ref={browser} className="pc-cinema-webview" src={browserUrl} partition="persist:polcord-browser" />
  </section>

  return <section className="pc-cinema-page" aria-label="Modo Cinema">
    <button className="pc-mobile-menu pc-cinema-mobile-menu" title="Canais" onClick={onOpenChannels}><Menu size={20} /></button>
    <div className="pc-cinema-stage">
      <div className="pc-cinema-heading"><Clapperboard size={46} /><h1>Modo Cinema</h1><p>Você é o anfitrião. Abra o filme e transmita só a aba do cinema.</p><CinemaControls {...{ onShare, onEnd, sharing, busy, onMute, muted }} /></div>
      <form className="pc-cinema-custom" onSubmit={event => { event.preventDefault(); openBrowser(address) }}><input aria-label="Link do filme" placeholder="Cole um link do filme" value={address} onChange={event => setAddress(event.target.value)} /><button type="submit">Abrir link</button></form>
      <div className="pc-cinema-services">{services.map((item) => <button key={item.id} type="button" className={`pc-cinema-service ${item.id} ${selected === item.id ? 'selected' : ''}`} aria-pressed={selected === item.id} onClick={() => choose(item)}><span>{item.mark === 'grid' ? <Grid2X2 size={42} /> : item.mark}</span><b>{item.name}</b></button>)}</div>
      <section className="pc-cinema-recents"><h2><Clock3 size={20} /> Recentes</h2><div>{recents.length ? recents.map((item) => <button key={item.url} type="button" onClick={() => { setSelected(item.service || 'other'); openBrowser(item.url, item.name) }}><i><Popcorn size={24} /></i><span><b>{item.name}</b><small>{item.url.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0]}</small></span><Play size={22} /></button>) : <p>Os links assistidos neste canal aparecerão aqui.</p>}</div></section>
    </div>
  </section>
}

function CinemaControls({ onShare, onEnd, sharing, busy, onMute, muted }) {
  return <div className="pc-cinema-controls">
    {sharing
      ? <span role="status">Transmitindo ao vivo</span>
      : <button disabled={busy} type="button" onClick={onShare}><MonitorUp size={17} /> Transmitir aba</button>}
    <button type="button" onClick={onMute}>{muted ? 'Ativar microfone' : 'Silenciar microfone'}</button>
    <button type="button" onClick={onEnd}>Encerrar sessão</button>
  </div>
}

export default function CinemaChannel(props) {
  return <CinemaRoom key={props.channel.id + ':' + props.userId} {...props} />
}

function CinemaRoom({ channel, call, client, userId, canHost, onJoin, onOpenChannels, onNotice }) {
  const joined = call.joined && call.channelId === channel.id
  const canCapture = !!navigator.mediaDevices?.getDisplayMedia
  const [owner, setOwner] = useState(null)
  const [ready, setReady] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [hosting, setHosting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [needsPlay, setNeedsPlay] = useState(false)
  const video = useRef(null)
  const [nativeReady, setNativeReady] = useState(false)
  const desktop = window.polcordDesktop
  const autoCinema = typeof desktop?.armCinemaCapture === 'function' && typeof desktop?.prepareCinema === 'function'
  const lease = useRef(null)
  const pending = useRef(null)
  const nativeWasLive = useRef(false)
  const lifecycle = useRef(0)
  const callRef = useRef(call)
  callRef.current = call
  const rpc = (operation, token = null) => client.rpc('cinema_host', { target_channel: channel.id, operation, token })
  function release(local = lease.current) {
    if (!local) return
    if (lease.current === local) {
      lease.current = null
      void callRef.current.stopCinemaScreen().catch(() => {})
      if (autoCinema) { setNativeReady(false); void desktop.stopCinema().catch(() => {}) }
    }
    void rpc('release', local.token).then(() => {}, () => {})
  }

  useEffect(() => {
    const epoch = ++lifecycle.current
    setOwner(null)
    setHosting(false)
    setReady(false)
    setUnavailable(false)
    setBusy(false)
    if (!joined || !client || !userId) return
    let loading = false
    async function refresh() {
      const local = lease.current
      if (local && (performance.now() >= local.deadline || !canHost)) {
        release(local)
        setHosting(false)
        setOwner(null)
      }
      if (loading || pending.current) return
      loading = true
      try {
        const current = lease.current
        const started = performance.now()
        const { data, error } = await rpc(current ? 'renew' : 'read', current?.token)
        if (epoch !== lifecycle.current || current !== lease.current || pending.current) return
        if (error || (current && (data !== userId || performance.now() >= started + 20_000))) {
          if (current) { release(current); setHosting(false) }
          setOwner(null)
          setUnavailable(!!error)
          setReady(false)
          return
        }
        if (current) current.deadline = started + 20_000
        setOwner(data)
        setUnavailable(false)
        setReady(true)
      } catch {
        if (epoch !== lifecycle.current) return
        release()
        setOwner(null)
        setHosting(false)
        setReady(false)
        setUnavailable(true)
      } finally { loading = false }
    }
    void refresh()
    const timer = window.setInterval(refresh, 3000)
    return () => {
      ++lifecycle.current
      clearInterval(timer)
      pending.current = null
      release()
    }
  }, [channel.id, joined, client, userId, canHost])

  async function claim() {
    if (!ready || owner || !joined || !canHost || !canCapture || pending.current || lease.current) return null
    const epoch = lifecycle.current
    const local = { token: crypto.randomUUID(), deadline: performance.now() + 20_000 }
    pending.current = local
    setBusy(true)
    try {
      const { data, error } = await rpc('claim', local.token)
      if (epoch !== lifecycle.current || pending.current !== local || performance.now() >= local.deadline) {
        if (data === userId) release(local)
        return
      }
      if (error) return onNotice('Não foi possível iniciar o cinema. Tente novamente.')
      if (data !== userId) {
        setReady(false)
        return onNotice('Outra pessoa já assumiu o cinema.')
      }
      lease.current = local
      setOwner(userId)
      setHosting(true)
      return local
    } catch {
      if (epoch === lifecycle.current) onNotice('Não foi possível iniciar o cinema. Tente novamente.')
    } finally {
      if (pending.current === local) { pending.current = null; setBusy(false) }
    }
  }

  function end() {
    nativeWasLive.current = false
    release()
    setHosting(false)
    setBusy(false)
    setOwner(null)
    setReady(false)
  }
  async function startDesktop() {
    if (!nativeReady || busy || !ready || owner || !joined || !canHost || !canCapture || pending.current || lease.current) return
    const epoch = lifecycle.current
    let armed = false
    try { armed = desktop.armCinemaCapture() }
    catch { /* a janela pode ter acabado de fechar */ }
    if (!armed) return onNotice('O navegador do Cinema não ficou pronto. Tente entrar novamente na sala.')

    // getDisplayMedia needs the actual click, not a promise continuation after the database call.
    // The private stream is not attached to WebRTC until the database grants this presenter.
    let reservation
    const result = callRef.current.startScreen({
      cinema: true,
      capture: () => navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }),
      verify: async () => {
        const local = await reservation
        return !!local && lease.current === local && performance.now() < local.deadline
      },
    })
    reservation = claim()
    const [started, local] = await Promise.all([result, reservation])
    if (epoch !== lifecycle.current) return
    if (started && local && lease.current === local) {
      if (await desktop.showCinema().catch(() => false)) return
    }
    if (local && lease.current === local) {
      end()
      onNotice('O navegador interno não pôde transmitir. Tente assumir o Cinema novamente.')
    } else if (!lease.current) {
      setNativeReady(false)
      void desktop.stopCinema().then(() => epoch === lifecycle.current && desktop.prepareCinema())
        .then(nextReady => { if (epoch === lifecycle.current) setNativeReady(nextReady) }).catch(() => {})
    }
  }

  async function share() {
    const local = lease.current
    if (!local || busy || !joined || !canHost) return
    setBusy(true)
    try {
      await callRef.current.startScreen({ cinema: true, verify: async () => {
        const started = performance.now()
        const { data, error } = await rpc('renew', local.token)
        if (error || data !== userId || lease.current !== local || performance.now() >= started + 20_000) return false
        local.deadline = started + 20_000
        return true
      } })
    } finally {
      if (lease.current === local) setBusy(false)
    }
  }

  useEffect(() => {
    if (!autoCinema || !joined || !canHost || hosting || !ready || owner) return
    let active = true
    void desktop.prepareCinema().then(ready => { if (active) setNativeReady(ready) }).catch(() => {})
    return () => { active = false }
  }, [autoCinema, desktop, joined, canHost, hosting, ready, owner])
  useEffect(() => {
    if (!autoCinema || !joined || !canHost) return
    const unsubscribe = desktop.onCinemaClosed?.(() => {
      if (!lease.current) return
      end()
    })
    return () => {
      unsubscribe?.()
      void desktop.stopCinema().catch(() => {})
    }
  }, [autoCinema, desktop, joined, canHost])
  useEffect(() => {
    if (!autoCinema || !hosting || !lease.current) { nativeWasLive.current = false; return }
    if (call.screenStream) nativeWasLive.current = true
    else if (nativeWasLive.current) end()
  }, [autoCinema, hosting, call.screenStream])
  const cast = cinemaAudienceStream({ joined, owner, hosting, remote: call.remote, remoteVideo: call.remoteVideo })
  useEffect(() => {
    const el = video.current
    setNeedsPlay(false)
    if (!el || !cast) return
    let active = true
    el.srcObject = cast
    void el.play().catch(() => { if (active) setNeedsPlay(true) })
    return () => { active = false; el.srcObject = null }
  }, [cast])

  const voiceTracks = joined ? call.remote.filter(peer => !cast || peer.id !== owner).map(peer => <CinemaVoice key={peer.id} stream={peer.stream} muted={call.deafened} />) : null
  if (!autoCinema && joined && canHost && hosting) return <>{voiceTracks}<CinemaBrowser {...{ channel, onOpenChannels, onNotice, onShare: share, onEnd: end, sharing: !!call.screenStream, busy, onMute: call.toggleMute, muted: call.muted || call.serverMuted }} /></>
  return <>
    {voiceTracks}{autoCinema && joined && canHost && hosting
      ? <NativeCinema desktop={desktop} sharing={!!call.screenStream} onNotice={onNotice} onEnd={end}
          onMute={call.toggleMute} muted={call.muted || call.serverMuted} />
      : <section className="pc-cinema-page" aria-label="Modo Cinema">
    <button className="pc-mobile-menu pc-cinema-mobile-menu" title="Canais" onClick={onOpenChannels}><Menu size={20} /></button>
    <div className="pc-cinema-stage">
      <div className="pc-cinema-heading"><Clapperboard size={46} /><h1>Modo Cinema</h1>
        <p role="status">{!joined ? (call.connecting ? 'Conectando…' : 'Entre na chamada para assistir.')
          : cast ? 'Ao vivo · modo espectador'
          : owner ? 'O anfitrião está preparando a transmissão.'
          : unavailable ? 'O cinema compartilhado está indisponível neste servidor.'
          : !ready ? 'Verificando a sala…'
          : 'Nenhum anfitrião. Uma pessoa navega e as outras assistem.'}</p>
      </div>
      {cast && <div className="pc-cinema-player"><video aria-label="Transmissão do anfitrião" ref={video} controls playsInline autoPlay muted={call.deafened} />
        {needsPlay && <button type="button" onClick={() => void video.current?.play().then(() => setNeedsPlay(false), () => {})}>Reproduzir transmissão</button>}
      </div>}
      <div className="pc-cinema-controls">
        {!joined && !call.connecting && <button type="button" onClick={onJoin}>Entrar na chamada</button>}
        {joined && <><button type="button" onClick={call.toggleDeafen}><Headphones size={17} /> {call.deafened ? 'Ativar áudio' : 'Silenciar áudio'}</button>
          <button type="button" onClick={call.toggleMute}>{call.muted || call.serverMuted ? 'Ativar microfone' : 'Silenciar microfone'}</button>
          <button type="button" onClick={() => void call.leave()}>Sair</button></>}
        {joined && ready && !owner && canHost && canCapture && <button type="button"
          disabled={busy || autoCinema && !nativeReady} onClick={() => void (autoCinema ? startDesktop() : claim())}
          title={autoCinema ? 'Compartilha somente o navegador do Cinema, com áudio' : undefined}>
          {autoCinema && !nativeReady ? 'Preparando navegador…' : 'Assumir cinema'}</button>}
        {joined && ready && !owner && canHost && !canCapture && <span>Abra o Vision X no computador para transmitir.</span>}
      </div>
    </div>
    </section>}
  </>
}

function NativeCinema({ desktop, sharing, onNotice, onEnd, onMute, muted }) {
  const [address, setAddress] = useState('')
  function open(raw) {
    const url = normalizeCinemaUrl(raw)
    if (!url?.startsWith('https://')) return onNotice('Use um link HTTPS válido para abrir no Cinema.')
    setAddress(url)
    void desktop.navigateCinema(url).catch(() => onNotice('Não foi possível abrir esse link.'))
  }
  return <section className="pc-cinema-page" aria-label="Navegador ao vivo do Cinema">
    <div className="pc-cinema-stage">
      <div className="pc-cinema-heading"><Clapperboard size={46} /><h1>Modo Cinema</h1>
        <p role="status">{sharing ? 'Ao vivo · só a janela do Cinema está sendo compartilhada' : 'Conectando transmissão…'}</p>
      </div>
      <form className="pc-cinema-custom" onSubmit={event => { event.preventDefault(); if (sharing) open(address) }}>
        <input disabled={!sharing} placeholder="Cole um link HTTPS" aria-label="Endereço do Cinema"
          value={address} onChange={event => setAddress(event.target.value)} />
        <button disabled={!sharing} type="submit">Abrir no Cinema</button>
      </form>
      <div className="pc-cinema-controls">
        <button disabled={!sharing} type="button" onClick={() => void desktop.showCinema().catch(() => {})}>Mostrar janela do Cinema</button>
        <button disabled={!sharing} type="button" onClick={() => open('https://www.youtube.com')}>YouTube</button>
        <button type="button" onClick={onMute}>{muted ? 'Ativar microfone' : 'Silenciar microfone'}</button>
        <button type="button" onClick={onEnd}>Encerrar sessão</button>
      </div>
    </div>
  </section>
}

function CinemaVoice({ stream, muted }) {
  const audio = useRef(null)
  useEffect(() => {
    const el = audio.current
    el.srcObject = stream
    return () => { el.srcObject = null }
  }, [stream])
  return <audio ref={audio} muted={muted} autoPlay />
}
