import { Gamepad2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { adjacentGameIndex, carouselDirectionForKey, carouselRepeatReady, filterInstalledGames, gameArtworkCandidates } from './gameNavigation'
import './gamer-mode.css'

const previewGames = [
  { id: 'preview-1', name: 'Sua biblioteca', source: 'Vision X', accent: '#67e8a5' },
  { id: 'preview-2', name: 'Jogos recentes', source: 'No computador', accent: '#8b7cff' },
  { id: 'preview-3', name: 'Conquistas', source: 'Em breve', accent: '#ff7f5c' },
]

function initials(name) { return String(name || 'Jogo').split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() }
function playedTime(minutes) {
  if (!Number.isFinite(minutes)) return 'Não disponível'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60), remainder = minutes % 60
  return remainder ? `${hours} h ${remainder} min` : `${hours} h`
}

const artworkCache = new Map()
function findVerifiedArtwork(game) {
  const name = String(game?.name || '').trim()
  if (!name || game?.id?.startsWith('preview-')) return Promise.resolve('')
  if (!artworkCache.has(name)) {
    const request = fetch(`/api/game-artwork?name=${encodeURIComponent(name)}`)
      .then((response) => response.ok ? response.json() : null)
      .then((data) => data?.image || '')
      .catch(() => '')
    artworkCache.set(name, request)
  }
  return artworkCache.get(name)
}

function useVerifiedArtwork(game) {
  const [artwork, setArtwork] = useState({ id: '', url: '', ready: false })
  useEffect(() => {
    let active = true
    findVerifiedArtwork(game).then((image) => {
      if (!active) return
      setArtwork({ id: game?.id || '', url: image, ready: true })
    })
    return () => { active = false }
  }, [game?.id, game?.name, game?.icon])
  return artwork.id === game?.id ? artwork : { id: game?.id || '', url: '', ready: false }
}

function GameArtwork({ game, verifiedArtwork = '' }) {
  const lookup = useVerifiedArtwork(game)
  const candidates = gameArtworkCandidates(game, verifiedArtwork || lookup.url)
  const [candidate, setCandidate] = useState(0)
  useEffect(() => setCandidate(0), [game?.id, game?.icon, verifiedArtwork, lookup.url])
  if (!verifiedArtwork && !lookup.ready) return <b>{initials(game?.name)}</b>
  return candidates[candidate]
    ? <img src={candidates[candidate]} alt="" loading="lazy" onError={() => setCandidate((current) => current + 1)} />
    : <b>{initials(game?.name)}</b>
}

export default function GamerMode({ onNotice }) {
  const desktop = window.polcordDesktop
  const available = typeof desktop?.listInstalledGames === 'function' && typeof desktop?.launchGame === 'function'
  const [games, setGames] = useState(available ? [] : previewGames)
  const [selectedId, setSelectedId] = useState(null)
  const [loading, setLoading] = useState(available)
  const carouselRef = useRef(null)
  const lastKeyNavigation = useRef(0)
  const scrollBehavior = useRef('smooth')
  const selected = useMemo(() => games.find((game) => game.id === selectedId) || games[0], [games, selectedId])
  const selectedArtwork = useVerifiedArtwork(selected)

  useEffect(() => {
    if (!available) return undefined
    let active = true
    desktop.listInstalledGames().then((items) => {
      if (!active) return
      const installed = filterInstalledGames(items)
      setGames(installed)
      setSelectedId(installed[0]?.id || null)
    }).catch(() => active && onNotice('Não foi possível carregar os jogos instalados.')).finally(() => active && setLoading(false))
    return () => { active = false }
  }, [available, desktop, onNotice])

  function selectRelative(step) {
    setSelectedId((current) => {
      const index = adjacentGameIndex(games, current, step)
      return index < 0 ? current : games[index].id
    })
  }

  useEffect(() => {
    const index = games.findIndex((game) => game.id === selectedId)
    if (index < 0) return undefined
    const frame = requestAnimationFrame(() => carouselRef.current?.children[index]?.scrollIntoView({ behavior: scrollBehavior.current, block: 'nearest', inline: 'center' }))
    return () => cancelAnimationFrame(frame)
  }, [games, selectedId])

  useEffect(() => {
    const navigate = (event) => {
      if (event.target instanceof HTMLElement && event.target.matches('input,textarea,select,[contenteditable="true"]')) return
      const direction = carouselDirectionForKey(event)
      if (!direction) return
      const now = performance.now()
      if (!carouselRepeatReady(event, lastKeyNavigation.current, now)) return
      lastKeyNavigation.current = now
      scrollBehavior.current = event.repeat ? 'auto' : 'smooth'
      event.preventDefault()
      selectRelative(direction)
    }
    window.addEventListener('keydown', navigate)
    return () => window.removeEventListener('keydown', navigate)
  }, [games])

  async function openGame(game) {
    scrollBehavior.current = 'smooth'
    setSelectedId(game.id)
    if (!available || game.id.startsWith('preview-')) return onNotice('A biblioteca de jogos funciona no aplicativo Vision X para computador.')
    try {
      const result = await desktop.launchGame(game.id)
      onNotice(result?.ok ? `Abrindo ${game.name}` : result?.error || `Não foi possível abrir ${game.name}.`)
    } catch { onNotice(`Não foi possível abrir ${game.name}.`) }
  }

  const accent = selected?.accent || '#67e8a5'
  const bannerArtwork = selectedArtwork.url || selected?.icon || ''
  return <main className="pc-gamer-mode" style={{ '--pc-game-accent': accent, '--pc-game-banner': bannerArtwork ? `url(${JSON.stringify(bannerArtwork)})` : 'none' }} aria-label="Modo gamer">
    <div className="pc-gamer-backdrop" aria-hidden="true" />

    <section className="pc-gamer-hero" aria-live="polite">
      <span className="pc-gamer-eyebrow">BIBLIOTECA LOCAL</span>
      <div className="pc-gamer-hero-icon">{selected ? <GameArtwork game={selected} verifiedArtwork={selectedArtwork.url} /> : <Gamepad2 />}</div>
      <h1>{selected?.name || (loading ? 'Procurando jogos…' : 'Sua biblioteca está vazia')}</h1>
      <p>{selected ? `${selected.source || 'Jogo instalado'} · Clique no card para iniciar` : 'Instale um jogo pela Steam ou Epic Games para ele aparecer aqui.'}</p>
      <div className="pc-gamer-stats"><span><b>{playedTime(selected?.playtimeMinutes)}</b> tempo jogado</span><span><b>{selected?.source || 'Local'}</b> plataforma</span><span><b>{games.length}</b> jogos encontrados</span></div>
    </section>

    <section className="pc-gamer-library" aria-label="Jogos instalados">
      <div className="pc-gamer-library-head"><span><strong>Meus jogos</strong><small>{available ? 'Steam e Epic Games' : 'Prévia visual no navegador'}</small></span></div>
      <div ref={carouselRef} className="pc-gamer-carousel" onWheel={(event) => { if (!games.length) return; event.preventDefault(); scrollBehavior.current = 'auto'; selectRelative((Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) > 0 ? 1 : -1) }}>
        {loading && [1, 2, 3, 4].map((item) => <span className="pc-game-card loading" key={item} />)}
        {!loading && games.map((game, index) => <button className={`pc-game-card ${selected?.id === game.id ? 'active' : ''}`} style={{ '--pc-card-accent': game.accent || `hsl(${(index * 67 + 145) % 360} 72% 60%)` }} key={game.id} onClick={() => void openGame(game)} aria-label={`Abrir ${game.name}`}>
          <span className="pc-game-art"><GameArtwork game={game} /></span><span className="pc-game-copy"><strong>{game.name}</strong><small>{game.source || 'Instalado'}</small></span>
        </button>)}
      </div>
    </section>
  </main>
}
