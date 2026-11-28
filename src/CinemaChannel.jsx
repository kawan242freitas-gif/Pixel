import { useRef, useState } from 'react'
import { Clapperboard, Clock3, Cog, Grid2X2, Link2, Menu, Play, Popcorn } from 'lucide-react'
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
  const linkInput = useRef(null)
  const service = services.find((item) => item.id === selected)

  function choose(item) {
    setSelected(item.id)
    if (item.id === 'other') linkInput.current?.focus()
    else setLink('')
  }

  function watchTogether() {
    const url = normalizeCinemaUrl(link, service?.url)
    if (!url) return onNotice('Cole um link válido começando com http:// ou https://.')
    if (!call.joined || call.channelId !== channel.id) void call.join(channel.id)
    const recent = { name: link.trim() ? 'Link compartilhado' : service.name, url, service: service.id, watchedAt: Date.now() }
    setRecents(saveCinemaRecent(channel.id, recent))
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  return <section className="pc-cinema-page" aria-label="Modo Cinema">
    <button className="pc-mobile-menu pc-cinema-mobile-menu" title="Canais" onClick={onOpenChannels}><Menu size={20} /></button>
    <button className="pc-cinema-preferences" type="button" onClick={() => onNotice('As preferências do cinema estarão disponíveis em breve.')}><Cog size={18} /> Preferências do cinema</button>
    <div className="pc-cinema-stage">
      <div className="pc-cinema-heading"><Clapperboard size={46} /><h1>Modo Cinema</h1><p>Escolha um serviço de streaming para assistir em grupo</p><span className={call.joined && call.channelId === channel.id ? 'connected' : ''}>{call.connecting ? 'Conectando...' : call.joined && call.channelId === channel.id ? 'Chamada conectada' : 'Entre na chamada para assistir junto'}</span></div>
      <div className="pc-cinema-services">{services.map((item) => <button key={item.id} type="button" className={`pc-cinema-service ${item.id} ${selected === item.id ? 'selected' : ''}`} aria-pressed={selected === item.id} onClick={() => choose(item)}><span>{item.mark === 'grid' ? <Grid2X2 size={42} /> : item.mark}</span><b>{item.name}</b></button>)}</div>
      <div className="pc-cinema-launch"><label><Link2 size={20} /><input ref={linkInput} value={link} onChange={(event) => setLink(event.target.value)} placeholder="Colar link (YouTube, Drive, etc...)" aria-label="Link para assistir junto" /></label><button type="button" onClick={watchTogether}><Play size={20} fill="currentColor" /> Assistir juntos</button></div>
      <section className="pc-cinema-recents"><h2><Clock3 size={20} /> Recentes</h2><div>{recents.length ? recents.map((item) => <button key={item.url} type="button" onClick={() => { setLink(item.url); setSelected(item.service || 'other') }}><i><Popcorn size={24} /></i><span><b>{item.name}</b><small>{item.url.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0]}</small></span><Play size={22} /></button>) : <p>Os links assistidos neste canal aparecerão aqui.</p>}</div></section>
    </div>
  </section>
}
