import { useEffect, useMemo, useRef, useState } from 'react'
import { Clock3, Heart, Plus, Search, Star, Trash2, Volume2, X } from 'lucide-react'
import { supabase } from './supabase'
import SearchBar from './SearchBar.jsx'
import './soundboard.css'

const supported = new Set(['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm'])
const favoriteKey = (userId, serverId) => `polcord.soundboard.favorites.${userId}.${serverId}`
const recentKey = (userId, serverId) => `polcord.soundboard.recent.${userId}.${serverId}`
function savedIds(key) { try { return JSON.parse(localStorage.getItem(key) || '[]') } catch { return [] } }

export default function Soundboard({ anchorRef, serverId, serverName, userId, canManage, onClose, onNotice, onPlay, onVolumeChange }) {
  const [sounds, setSounds] = useState([])
  const [query, setQuery] = useState('')
  const [favorites, setFavorites] = useState(() => savedIds(favoriteKey(userId, serverId)))
  const [recent, setRecent] = useState(() => savedIds(recentKey(userId, serverId)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [volume, setVolume] = useState(() => Number(localStorage.getItem('polcord.soundboard.volume') ?? 80))
  const [showVolume, setShowVolume] = useState(false)
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))
  const fileInput = useRef(null)

  useEffect(() => { setFavorites(savedIds(favoriteKey(userId, serverId))); setRecent(savedIds(recentKey(userId, serverId))) }, [userId, serverId])
  useEffect(() => {
    if (!supabase || !serverId) return
    let active = true
    async function load() {
      const { data, error: loadError } = await supabase.from('server_sounds').select('id,server_id,name,emoji,storage_path,uploaded_by,created_at').eq('server_id', serverId).order('created_at', { ascending: false })
      if (!active) return
      if (loadError) setError(loadError.code === '42P01' || loadError.code === 'PGRST205' ? 'O banco de sons ainda precisa ser ativado no Supabase.' : loadError.message)
      else { setError(''); setSounds(data || []) }
    }
    void load()
    const subscription = supabase.channel(`server-sounds:${serverId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'server_sounds', filter: `server_id=eq.${serverId}` }, load)
      .subscribe()
    return () => { active = false; void supabase.removeChannel(subscription) }
  }, [serverId])
  useEffect(() => {
    const escape = (event) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [onClose])
  useEffect(() => {
    const resize = () => setViewport({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  const anchor = anchorRef?.current?.getBoundingClientRect()
  const panelWidth = Math.min(360, viewport.width - 16)
  const panelHeight = Math.min(430, viewport.height - 16)
  const placement = anchor && viewport.width > 550 ? {
    left: Math.min(Math.max(8, anchor.right + 8), viewport.width - panelWidth - 8),
    bottom: Math.min(Math.max(8, viewport.height - anchor.bottom), viewport.height - panelHeight - 8),
  } : undefined

  const matching = useMemo(() => sounds.filter((sound) => `${sound.name} ${sound.emoji || ''}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR'))), [sounds, query])
  const favoriteSounds = matching.filter((sound) => favorites.includes(sound.id))
  const recentSounds = recent.map((id) => matching.find((sound) => sound.id === id)).filter(Boolean).slice(0, 9)

  function toggleFavorite(id) {
    const next = favorites.includes(id) ? favorites.filter((item) => item !== id) : [id, ...favorites]
    setFavorites(next)
    localStorage.setItem(favoriteKey(userId, serverId), JSON.stringify(next))
  }
  async function play(sound) {
    const success = await onPlay(sound, volume / 100)
    if (!success) return
    const next = [sound.id, ...recent.filter((id) => id !== sound.id)].slice(0, 20)
    setRecent(next)
    localStorage.setItem(recentKey(userId, serverId), JSON.stringify(next))
  }
  async function addSound(file) {
    if (!file || busy) return
    if (!supported.has(file.type) || file.size > 2 * 1024 * 1024) return onNotice('Use MP3, WAV, OGG ou WebM de até 2 MB.')
    const name = prompt('Nome do som (até 40 caracteres):', file.name.replace(/\.[^.]+$/, '').slice(0, 40))?.trim()
    if (!name || name.length > 40) return
    const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3'
    const path = `${serverId}/${crypto.randomUUID()}.${extension}`
    setBusy(true)
    const { error: uploadError } = await supabase.storage.from('server-sounds').upload(path, file, { contentType: file.type })
    if (uploadError) { setBusy(false); return onNotice(uploadError.message) }
    const { data, error: insertError } = await supabase.from('server_sounds').insert({ server_id: serverId, uploaded_by: userId, name, storage_path: path }).select('id,server_id,name,emoji,storage_path,uploaded_by,created_at').single()
    if (insertError) { await supabase.storage.from('server-sounds').remove([path]); setBusy(false); return onNotice(insertError.message) }
    setSounds((current) => [data, ...current])
    setBusy(false)
    onNotice('Som adicionado ao servidor')
  }
  async function removeSound(sound) {
    if (!confirm(`Excluir o som “${sound.name}” do servidor?`)) return
    const { error: deleteError } = await supabase.from('server_sounds').delete().eq('id', sound.id)
    if (deleteError) return onNotice(deleteError.message)
    setSounds((current) => current.filter((item) => item.id !== sound.id))
    await supabase.storage.from('server-sounds').remove([sound.storage_path])
    onNotice('Som excluído')
  }
  function tiles(items) {
    return <div className="pc-soundboard-grid">{items.map((sound) => <div className="pc-soundboard-tile" key={sound.id}><button type="button" className="pc-soundboard-play" onClick={() => void play(sound)} title={`Reproduzir ${sound.name}`}><span>{sound.emoji || '🔊'}</span><b>{sound.name}</b></button><button type="button" className={`pc-soundboard-favorite ${favorites.includes(sound.id) ? 'active' : ''}`} onClick={() => toggleFavorite(sound.id)} aria-label={favorites.includes(sound.id) ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}><Star size={13} fill={favorites.includes(sound.id) ? 'currentColor' : 'none'} /></button>{canManage && <button type="button" className="pc-soundboard-remove" onClick={() => void removeSound(sound)} aria-label={`Excluir ${sound.name}`}><Trash2 size={13} /></button>}</div>)}</div>
  }
  return <div className="pc-soundboard-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="pc-soundboard" style={placement} role="dialog" aria-modal="false" aria-label={`Sons de ${serverName}`} onMouseDown={(event) => event.stopPropagation()}>
    <header><strong>Sons</strong><button type="button" onClick={onClose} aria-label="Fechar sons"><X size={18} /></button></header>
    <div className="pc-soundboard-search"><Search size={18} /><SearchBar icon={false} autoFocus value={query} onValueChange={setQuery} placeholder="Encontre o som perfeito" aria-label="Buscar sons" /><button type="button" title="Volume dos sons" onClick={() => setShowVolume(!showVolume)}><Volume2 size={19} /></button></div>
    {showVolume && <label className="pc-soundboard-volume">Volume: {volume}%<input type="range" min="0" max="100" value={volume} onChange={(event) => { const value = Number(event.target.value); setVolume(value); onVolumeChange(value); localStorage.setItem('polcord.soundboard.volume', String(value)) }} /></label>}
    <div className="pc-soundboard-scroll">
      {error && <p className="pc-soundboard-error">{error}</p>}
      {!query && favoriteSounds.length > 0 && <section><h3><Heart size={16} /> Favoritos</h3>{tiles(favoriteSounds)}</section>}
      {!query && recentSounds.length > 0 && <section><h3><Clock3 size={16} /> Utilizados com frequência</h3>{tiles(recentSounds)}</section>}
      <section><h3><Star size={16} /> {serverName}</h3>{matching.length ? tiles(matching) : <p className="pc-soundboard-empty">{query ? 'Nenhum som encontrado.' : 'Este servidor ainda não tem sons cadastrados.'}</p>}{canManage && !query && <><input ref={fileInput} type="file" accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/ogg,audio/webm" hidden onChange={(event) => { void addSound(event.target.files?.[0]); event.target.value = '' }} /><button type="button" className="pc-soundboard-add" disabled={busy} onClick={() => fileInput.current?.click()}><Plus size={16} /> {busy ? 'Enviando...' : 'Adicionar som'}</button></>}</section>
    </div>
  </section></div>
}
