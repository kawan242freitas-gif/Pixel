import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Clapperboard, Clock3, Cog, Grid2X2, Link2, Menu, Play, Popcorn, RefreshCw, X } from 'lucide-react'
import { normalizeCinemaUrl, readCinemaRecents, saveCinemaRecent } from './cinemaChannel.js'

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

export default function CinemaChannel({ channel, call, onOpenChannels, onNotice }) {
  const [selected, setSelected] = useState('netflix')
  const [link, setLink] = useState('')
  const [recents, setRecents] = useState(() => readCinemaRecents(channel.id))
  const [browserUrl, setBrowserUrl] = useState('')
  const [address, setAddress] = useState('')
  const [browserTitle, setBrowserTitle] = useState('')
  const [browserLoading, setBrowserLoading] = useState(false)
  const [browserHistory, setBrowserHistory] = useState({ back: false, forward: false })
  const linkInput = useRef(null)
  const browser = useRef(null)
  const service = services.find((item) => item.id === selected)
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
    if (item.id === 'other') {
      requestAnimationFrame(() => linkInput.current?.focus())
      return
    }
    setLink('')
    openBrowser(item.url, item.name)
  }

  function watchTogether() {
    const url = normalizeCinemaUrl(link, service?.url)
    if (!url) return onNotice('Cole um link válido começando com http:// ou https://.')
    if (!call.joined || call.channelId !== channel.id) void call.join(channel.id)
    const recent = { name: link.trim() ? 'Link compartilhado' : service.name, url, service: service.id, watchedAt: Date.now() }
    setRecents(saveCinemaRecent(channel.id, recent))
    openBrowser(url, recent.name)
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
      <button className="pc-cinema-browser-close" type="button" title="Voltar aos aplicativos" aria-label="Voltar aos aplicativos" onClick={() => setBrowserUrl('')}><X size={19} /></button>
    </div>
    <webview ref={browser} className="pc-cinema-webview" src={browserUrl} partition="persist:polcord-browser" />
  </section>

  return <section className="pc-cinema-page" aria-label="Modo Cinema">
    <button className="pc-mobile-menu pc-cinema-mobile-menu" title="Canais" onClick={onOpenChannels}><Menu size={20} /></button>
    <button className="pc-cinema-preferences" type="button" onClick={() => onNotice('As preferências do cinema estarão disponíveis em breve.')}><Cog size={18} /> Preferências do cinema</button>
    <div className="pc-cinema-stage">
      <div className="pc-cinema-heading"><Clapperboard size={46} /><h1>Modo Cinema</h1><p>Escolha um serviço de streaming para assistir em grupo</p><span className={call.joined && call.channelId === channel.id ? 'connected' : ''}>{call.connecting ? 'Conectando...' : call.joined && call.channelId === channel.id ? 'Chamada conectada' : 'Entre na chamada para assistir junto'}</span></div>
      <div className="pc-cinema-services">{services.map((item) => <button key={item.id} type="button" className={`pc-cinema-service ${item.id} ${selected === item.id ? 'selected' : ''}`} aria-pressed={selected === item.id} onClick={() => choose(item)}><span>{item.mark === 'grid' ? <Grid2X2 size={42} /> : item.mark}</span><b>{item.name}</b></button>)}</div>
      <div className="pc-cinema-launch"><label><Link2 size={20} /><input ref={linkInput} value={link} onChange={(event) => setLink(event.target.value)} placeholder="Colar link (YouTube, Drive, etc...)" aria-label="Link para assistir junto" /></label><button type="button" onClick={watchTogether}><Play size={20} fill="currentColor" /> Assistir juntos</button></div>
      <section className="pc-cinema-recents"><h2><Clock3 size={20} /> Recentes</h2><div>{recents.length ? recents.map((item) => <button key={item.url} type="button" onClick={() => { setLink(item.url); setSelected(item.service || 'other'); openBrowser(item.url, item.name) }}><i><Popcorn size={24} /></i><span><b>{item.name}</b><small>{item.url.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0]}</small></span><Play size={22} /></button>) : <p>Os links assistidos neste canal aparecerão aqui.</p>}</div></section>
    </div>
  </section>
}
