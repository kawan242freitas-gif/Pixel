import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AtSign, Bell, BellOff, Bookmark, CalendarDays, Camera, Check, ChevronDown, ChevronRight, Cog, Compass, Copy, FileText, Gamepad2, Gem, Hash, HeadphoneOff, Headphones, Image as ImageIcon, ListChecks,
  Link, LockKeyhole, LogOut, Menu, MessageCircle, Mic, MicOff, Minus, MoreHorizontal, ArrowLeftRight,
  MessagesSquare, MonitorUp, Pencil, Play, Plus, Reply, Search, Send, Settings, Shield, Smile, SmilePlus, Sparkles, Square, Sticker, Store, Trash2, UserPlus, Users, Volume2,
  Clock3, ExternalLink, Forward, Link2, Pin,
  Video, X, Popcorn, Music2,
} from 'lucide-react'
import { accountAuth, hasSupabase as hasSupabaseConfigured, supabase as supabaseClient } from './supabase'
import { forgetAccount, readAccounts, rememberAccount } from './accountSessions'
import { useVoiceCall } from './useVoiceCall'
import { applySettings, playSettingsSound, readSettings } from './settingsState.js'
import SearchBar from './SearchBar.jsx'
import { autoResizeTextarea } from './autoResize.js'
import UserDock from './UserDock.jsx'
import { activityIcon, activeActivity, useRichPresence } from './richPresence'
import { registerCurrentDevice } from './deviceSessions'
import { cursorMoved, shouldAutoAway } from './idlePresence'
import { profileWithPresence, useOnlinePresence } from './profilePresence'
import { advanceSpotifyProgress, clampSpotifyProgress } from './spotifyPlayback.js'
import { useAvatarImage } from './avatarImage.js'
import { hasVideo, selectCallStage, sortCallParticipants } from './callStage.js'
import { activeServerMembers, removeServerMember, upsertServerMember } from './serverMembers.js'
import { groupMessageReactions, quickReactionEmojis, readRecentEmojis, rememberEmoji } from './messageReactions.js'
import { CHANNEL_PERMISSION_GROUPS, EVERYONE_PERMISSIONS, OWNER_PERMISSIONS, hasPermission, isServerOwner, mergeRolePermissions, overwriteState, removeOverwrite, resolveChannelPermissions, setOverwriteState, upsertOverwrite } from './permissions.js'
import { applyDiscordTemplate, fetchDiscordTemplate, templateCode } from './discordTemplate.js'
import { inviteCodeFromText, serverInviteIsMember } from './serverInvite.js'
import ServerInviteCard from './ServerInviteCard.jsx'
import { createSignedUrlCached, fetchInvitePreviewsCached, fetchProfilesCached } from './queryCache.js'
import { betaAccountsKey, betaAccountAction, betaAuthCredentials, readBetaAccounts } from './betaAccounts.js'

import HomeHub from './HomeHub.jsx'

const SettingsPanel = lazy(() => import('./SettingsPanel.jsx'))
const Soundboard = lazy(() => import('./Soundboard.jsx'))
const CallControls = lazy(() => import('./CallControls.jsx'))
const ExpressionPicker = lazy(() => import('./ExpressionPicker.jsx'))
const Onboarding = lazy(() => import('./Onboarding.jsx'))
const ServerSettings = lazy(() => import('./ServerSettings.jsx'))
const CinemaChannel = lazy(() => import('./CinemaChannel.jsx'))
const StoreView = lazy(() => import('./StoreView.jsx'))
const DeferredScreen = ({ children }) => <Suspense fallback={<div className="loading-page" aria-live="polite">Carregando...</div>}>{children}</Suspense>

const alertLabels = { inherit: 'Usar padrão da categoria', all: 'Todas as mensagens', mentions: 'Apenas @menções', none: 'Nada' }
const serverColors = ['#5865f2', '#0ea5e9', '#14b8a6', '#22c55e', '#f59e0b', '#f43f5e', '#a855f7', '#64748b']
const defaultServerColor = serverColors[0]
const serverColorsKey = 'polcord.server-colors'
const validServerColor = (color) => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : defaultServerColor
function readServerColors() { try { return JSON.parse(localStorage.getItem(serverColorsKey) || '{}') } catch { return {} } }
function rememberServerColor(id, color) {
  try { localStorage.setItem(serverColorsKey, JSON.stringify({ ...readServerColors(), [id]: validServerColor(color) })) } catch { /* a cor do banco continua valendo */ }
}
const alertKey = (user, channel) => `polcord.notifications.${user}.${channel}`
const serverAlertKey = (user, server) => `polcord.notifications.server.${user}.${server}`
const announcementVisibilityKey = (user, server) => `polcord.privacy.announcements.${user}.${server}`
const muteKey = 'polcord.clone.muted'
const muteChoices = [[15, 'Por 15 minutos'], [60, 'Por 1 hora'], [180, 'Por 3 horas'], [480, 'Por 8 horas'], [1440, 'Por 24 horas'], [0, 'Até eu ligá-las de novo']]
function readMutes() {
  try {
    const stored = JSON.parse(localStorage.getItem(muteKey) || '{}')
    if (Array.isArray(stored)) return Object.fromEntries(stored.map(id => [id, 0]))
    return Object.fromEntries(Object.entries(stored).filter(([, until]) => until === 0 || until > Date.now()))
  } catch { return {} }
}
function channelAlerts(user, channel) {
  return localStorage.getItem(alertKey(user, channel)) || 'inherit'
}
function serverAlerts(user, server) {
  return localStorage.getItem(serverAlertKey(user, server)) || 'all'
}
function allowsAlert(user, channel, settings, mentioned, server) {
  if (Object.hasOwn(readMutes(), channel)) return false
  const serverMode = serverAlerts(user, server)
  if (serverMode === 'none' || (serverMode === 'mentions' && !mentioned)) return false
  const mode = channelAlerts(user, channel)
  if (mode === 'none') return false
  return mentioned || mode === 'all' || (mode === 'inherit' && !settings.mentionsOnly)
}

const demoUser = { id: 'demo', username: 'megs', display_name: 'megs', status: 'online' }
const demoServers = [
  { id: 'home', name: 'POLCORD', icon_color: '#222' },
  { id: 'sample', name: 'Servidor de megs', icon_color: '#d84890' },
  { id: 'sample2', name: 'PAQUISTÃO PKRL', icon_color: '#5865f2' },
]
const demoChannels = [
  { id: 'general', name: 'geral', type: 'text', category_id: null, position: 0 },
  { id: 'announcements', name: 'avisos', type: 'text', category_id: null, position: 1 },
  { id: 'lounge', name: 'Sala de estar', type: 'voice', category_id: null, position: 2 },
  { id: 'cinema', name: 'Modo Cinema', type: 'voice', category_id: null, position: 3 },
  { id: 'restricted', name: 'Sem Acesso', type: 'text', category_id: 'demo-category', position: 3, is_private: true },
  { id: 'partners', name: 'Parcerias', type: 'text', category_id: 'demo-category', position: 4 },
  { id: 'orders', name: 'Encomendas', type: 'text', category_id: 'demo-category', position: 5 },
  { id: 'prices', name: 'Preços', type: 'text', category_id: 'demo-category', position: 6 },
]
const demoCategories = [{ id: 'demo-category', name: 'GERENCIA', position: 0 }]
const demoMembers = [{ user_id: 'demo', role: 'owner', profiles: demoUser }]
const rolePower = { owner: 3, admin: 2, member: 1 }
const statusLabels = { online: 'Disponível', idle: 'Ausente', dnd: 'Não Perturbe', invisible: 'Invisível' }
const demoMessages = [
  { id: 'welcome', channel_id: 'general', author_id: 'demo', content: 'Bem-vindo ao Vision X!', created_at: new Date().toISOString(), profiles: demoUser },
]
const testerUser = { id: 'tester', username: 'Beta Tester', display_name: 'Beta Tester', status: 'online' }
const testerMembers = [{ user_id: testerUser.id, role: 'owner', profiles: testerUser }]
const testerMessages = demoMessages.map((message) => ({ ...message, author_id: testerUser.id, profiles: testerUser }))
function betaMessagesFor(user) { return demoMessages.map((message) => ({ ...message, author_id: user.id, profiles: user })) }
const attachmentMimeByExtension = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  pdf: 'application/pdf', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain', odt: 'application/vnd.oasis.opendocument.text', rtf: 'application/rtf',
}
const photoExtensions = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif'])
const documentExtensions = new Set(['pdf', 'doc', 'docx', 'txt', 'odt', 'rtf'])
const isCinemaChannel = (channel) => channel?.type === 'cinema' || (channel?.type === 'voice' && channel?.name?.trim().toLocaleLowerCase('pt-BR') === 'modo cinema')
const isCallChannel = (channel) => channel?.type === 'voice' || isCinemaChannel(channel)
const routeChannel = location.pathname.match(/^\/server\/([^/]+)\/channel\/([^/]+)\/?$/)
const routeInvite = location.pathname.match(/^\/invite\/([^/]+)\/?$/)

function initials(name = '') {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'P'
}
function formatTime(value) {
  return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: !readSettings().clock24 }).format(new Date(value))
}
function displayName(profile) { return profile?.display_name || profile?.username || 'Usuário' }
function tagStyle(info) {
  if (!info?.tag_color || !/^#[0-9a-f]{6}$/i.test(info.tag_color)) return undefined
  return { background: `${info.tag_color}2b`, color: '#fff', boxShadow: `inset 0 0 0 1px ${info.tag_color}55` }
}
function activeRecado(profile, now = Date.now()) {
  return profile?.custom_status && (!profile.custom_status_expires_at || new Date(profile.custom_status_expires_at).getTime() > now)
    ? profile.custom_status : ''
}
function activityElapsed(startedAt, now) {
  const start = new Date(startedAt).getTime()
  const total = Number.isFinite(start) ? Math.max(0, Math.floor((now - start) / 1000)) : 0
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return [hours, minutes, seconds].map(value => String(value).padStart(2, '0')).join(':')
}
function ActivityCard({ activity, compact = false }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    setNow(Date.now())
    if (!activity?.startedAt) return undefined
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [activity?.startedAt])
  if (!activity) return null
  return <div className={`pc-activity-card ${compact ? 'compact' : ''}`}><span className="pc-activity-icon"><Gamepad2 size={20} />{activity.icon && <img key={activity.icon} src={activity.icon} alt="" onError={e => { e.currentTarget.hidden = true }} />}</span><span className="pc-activity-copy"><b>{activity.name}</b><small>Jogando Há {activityElapsed(activity.startedAt, now)}</small>{activity.away && <small className="pc-activity-away">Ausente</small>}</span></div>
}
function cleanAppearance(value = {}) {
  const color = (input, fallback) => /^#[0-9a-f]{6}$/i.test(input || '') ? input : fallback
  const text = (input, max) => typeof input === 'string' ? input.slice(0, max) : ''
  const musicValue = value.music || null
  const spotifyMusic = musicValue?.provider === 'spotify' && /^[A-Za-z0-9]{10,40}$/.test(musicValue.spotifyId || '')
    ? { provider: 'spotify', spotifyId: musicValue.spotifyId, title: text(musicValue.title, 150), channel: text(musicValue.channel, 100), imageUrl: /^(https?:\/\/|\/)/i.test(musicValue.imageUrl || '') ? musicValue.imageUrl : '', externalUrl: /^(https?:\/\/|\/)/i.test(musicValue.externalUrl || '') ? musicValue.externalUrl : '', isPlaying: Boolean(musicValue.isPlaying), progressSeconds: Math.max(0, Math.floor(Number(musicValue.progressSeconds) || 0)), durationSeconds: Number(musicValue.durationSeconds) > 0 ? Math.min(86400, Math.floor(Number(musicValue.durationSeconds))) : null } : null
  const music = spotifyMusic || (musicValue && /^[A-Za-z0-9_-]{11}$/.test(musicValue.videoId || '')
    ? { provider: 'youtube', videoId: musicValue.videoId, title: text(musicValue.title, 150), channel: text(musicValue.channel, 100),
        clipSeconds: Math.min(30, Math.max(1, Math.floor(Number(musicValue.clipSeconds) || 30))),
        startSeconds: Math.max(0, Math.min(86400, Math.floor(Number(musicValue.startSeconds) || 0))),
        durationSeconds: Number(musicValue.durationSeconds) > 0 ? Math.min(86400, Math.floor(Number(musicValue.durationSeconds))) : null,
        lyricsOverride: text(musicValue.lyricsOverride, 12000) } : null)
  const decorationUrl = value.decoration?.assetUrl || ''
  const decorationRemoved = /(?:^|\/)angry-avatar-frame\.gif$/i.test(decorationUrl)
  const decoration = !decorationRemoved && value.decoration && typeof value.decoration === 'object' && /^(https?:\/\/|\/)/i.test(decorationUrl)
    ? { id: text(value.decoration.id, 80), name: text(value.decoration.name, 100), type: ['avatar', 'effect', 'banner', 'bundle'].includes(value.decoration.type) ? value.decoration.type : 'effect', assetUrl: value.decoration.assetUrl, accent: color(value.decoration.accent, '#c8d5ff') }
    : null
  return {
    pronouns: text(value.pronouns, 32), region: text(value.region, 12), bio: text(value.bio, 300),
    style: ['bold', 'normal', 'italic', 'spaced'].includes(value.style) ? value.style : 'bold',
    theme: color(value.theme, '#080808'), banner: color(value.banner, '#292b33'), thought: text(value.thought, 100),
    activity: Array.isArray(value.activity) ? value.activity.slice(0, 20).map((item) => ({ name: text(item?.name, 100), date: text(item?.date, 32) })).filter((item) => item.name) : [],
    music, decoration,
  }
}
function savedAppearance(accountId) {
  if (!accountId) return cleanAppearance()
  try { return cleanAppearance(JSON.parse(localStorage.getItem(`polcord.profile-editor.${accountId}`) || '{}')) }
  catch { return cleanAppearance() }
}
function Avatar({ profile, size = 32, className = '', showPresence = true, freezeGif = true }) {
  const name = displayName(profile)
  const avatarUrl = profile?.avatar_url || ''
  const imageUrl = useAvatarImage(avatarUrl, freezeGif)
  return <span className={`pc-avatar ${className}`} style={{ width: size, height: size, fontSize: Math.max(11, size * 0.36) }}>
    {imageUrl ? <img src={imageUrl} alt="" /> : <span className="pc-avatar-initials">{initials(name)}</span>}
    {showPresence && profile?.status && <i className={`pc-presence ${profile.status}`} />}
  </span>
}

function ProfileMusicPlayer({ music, ownerName, showSpotifyActions = true }) {
  const [playing, setPlaying] = useState(false)
  const isSpotify = music.provider === 'spotify'
  const duration = Number(music.durationSeconds) > 0 ? Number(music.durationSeconds) : 0
  const [spotifyProgress, setSpotifyProgress] = useState(() => clampSpotifyProgress(music.progressSeconds, duration))
  useEffect(() => setPlaying(false), [music.provider, music.videoId, music.spotifyId])
  useEffect(() => {
    if (!isSpotify) return undefined
    setSpotifyProgress(clampSpotifyProgress(music.progressSeconds, duration))
    return undefined
  }, [isSpotify, music.spotifyId, music.progressSeconds, music.durationSeconds])
  useEffect(() => {
    if (!isSpotify || !music.isPlaying) return undefined
    const timer = window.setInterval(() => {
      setSpotifyProgress((current) => advanceSpotifyProgress(current, duration, true))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [isSpotify, music.isPlaying, music.spotifyId, music.durationSeconds])
  const fallbackTitle = music.provider === 'spotify' ? 'Música do Spotify' : 'Vídeo do YouTube'
  const title = new DOMParser().parseFromString(music.title || fallbackTitle, 'text/html').body.textContent || fallbackTitle
  const channel = new DOMParser().parseFromString(music.channel || (music.provider === 'spotify' ? 'Spotify' : 'YouTube'), 'text/html').body.textContent || (music.provider === 'spotify' ? 'Spotify' : 'YouTube')
  const formatTime = (seconds) => Number.isFinite(seconds) && seconds >= 0 ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '--:--'
  if (music.provider === 'spotify') {
    const progress = clampSpotifyProgress(spotifyProgress, duration)
    return <div className="pc-profile-music-card pc-profile-music-spotify">
      <div className="pc-profile-music-topline"><span><Music2 size={12} /> Ouvindo Spotify</span>{showSpotifyActions && music.externalUrl && <a href={music.externalUrl} target="_blank" rel="noreferrer" aria-label={`Abrir ${title} no Spotify`} title="Abrir no Spotify"><MoreHorizontal size={17} /></a>}</div>
      <div className="pc-profile-music-track"><div className="pc-profile-music-art">{music.imageUrl ? <img src={music.imageUrl} alt="" loading="lazy" /> : <span className="pc-profile-music-art-fallback">♫</span>}</div><div className="pc-profile-music-info"><b title={title}>{title}</b><span title={channel}>{channel}</span><div className="pc-profile-music-progress"><small>{formatTime(progress)}</small><span aria-hidden="true"><i style={{ width: `${duration ? (progress / duration) * 100 : 0}%` }} /></span><small>{formatTime(duration)}</small></div></div></div>
      {showSpotifyActions && music.externalUrl && <div className="pc-profile-music-actions"><a className="pc-profile-music-spotify-open" href={music.externalUrl} target="_blank" rel="noreferrer"><Music2 size={15} />Ouvir no Spotify</a><a className="pc-profile-music-spotify-icon" href={music.externalUrl} target="_blank" rel="noreferrer" aria-label={`Abrir ${title} no Spotify`} title="Abrir no Spotify"><ExternalLink size={15} /></a></div>}
    </div>
  }
  return <>
    <div className="pc-profile-music-card">
      <img src={`https://i.ytimg.com/vi/${music.videoId}/mqdefault.jpg`} alt="" loading="lazy" />
      <div className="pc-profile-music-info"><b title={title}>{title}</b><span title={channel}>{channel}</span></div>
      <button type="button" className="pc-profile-music-play" aria-label={playing ? 'Parar música' : `Reproduzir ${title}`} aria-pressed={playing} onClick={() => setPlaying((current) => !current)}>{playing ? <Square size={12} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</button>
    </div>
    {playing && <iframe className="pc-profile-music-audio" title={`Áudio da música de ${ownerName}`} tabIndex={-1} src={`https://www.youtube-nocookie.com/embed/${music.videoId}?autoplay=1&playsinline=1&start=${music.startSeconds || 0}&end=${Math.min(music.durationSeconds || 86400, (music.startSeconds || 0) + (music.clipSeconds || 30))}`} allow="autoplay; encrypted-media" />}
  </>
}

function AuthScreen({ onNotice, onAuthenticated, onTester, onBetaLogin, onCancel, switchingAccount = false }) {
  const [mode, setMode] = useState('login')
  const [alternativeMode, setAlternativeMode] = useState(false)
  const [alternativeAction, setAlternativeAction] = useState('login')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [working, setWorking] = useState(false)
  async function submit(event) {
    event.preventDefault()
    setWorking(true)
    if (alternativeMode) {
      const value = username.trim()
      if (value.length < 2) { onNotice('Use pelo menos 2 caracteres no nome de usuário.'); setWorking(false); return }
      await onBetaLogin?.(value, alternativeAction === 'register')
      setWorking(false)
      return
    }
    const result = mode === 'login'
      ? await accountAuth.auth.signInWithPassword({ email, password })
      : await accountAuth.auth.signUp({ email, password, options: { data: { username: name || email.split('@')[0], display_name: name || email.split('@')[0] } } })
    if (result.error) onNotice(result.error.message)
    else if (result.data.session) await onAuthenticated(result.data.session, mode === 'register')
    else if (mode === 'register' && !result.data.session) onNotice('Conta criada. Confirme o e-mail para entrar.')
    setWorking(false)
  }
  return <div className="auth-page"><form className="auth-card" onSubmit={submit}>
    <div className="auth-mark">P</div>
    <h1>{alternativeMode ? 'Login Alternativo' : mode === 'login' ? 'Boas-vindas de volta!' : 'Criar uma conta'}</h1>
    <p>{alternativeMode ? 'Conta beta real no Supabase: acesse pelo nome de usuário, sem digitar e-mail.' : switchingAccount ? 'Entre com a conta que deseja usar.' : 'Entre para conversar nos seus servidores.'}</p>
    {alternativeMode ? <>
      <label>Nome de usuário<input required autoFocus value={username} onChange={(e) => setUsername(e.target.value)} maxLength={40} placeholder="Ex.: Beta Tester" /></label>
      <button className="primary-button" disabled={working}>{working ? 'Aguarde...' : alternativeAction === 'register' ? 'Criar conta beta' : 'Entrar como beta'}</button>
      <button type="button" className="text-button" onClick={() => setAlternativeAction((action) => action === 'login' ? 'register' : 'login')}>{alternativeAction === 'login' ? 'Criar uma conta beta' : 'Já tenho uma conta beta'}</button>
      <button type="button" className="text-button" onClick={() => setAlternativeMode(false)}>Usar login normal</button>
    </> : <>
      {mode === 'register' && <label>Nome de exibição<input required value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>}
      <label>E-mail<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>Senha<input type="password" required minLength={6} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <button className="primary-button" disabled={working}>{working ? 'Aguarde...' : mode === 'login' ? 'Entrar' : 'Criar conta'}</button>
      {mode === 'login' && onTester && <button type="button" className="auth-tester-button" onClick={onTester} disabled={working}>Modo Tester</button>}
      {mode === 'login' && onBetaLogin && <button type="button" className="auth-tester-button" onClick={() => { setAlternativeMode(true); setAlternativeAction('login') }} disabled={working}>Login Alternativo</button>}
      <button type="button" className="text-button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
        {mode === 'login' ? 'Precisa de uma conta? Cadastre-se' : 'Já tem conta? Entre'}
      </button>
    </>}
    {onCancel && <button type="button" className="text-button" onClick={onCancel}>Voltar</button>}
  </form></div>
}

export default function App() {
  const [testerMode, setTesterMode] = useState(() => {
    try { return !hasSupabaseConfigured && sessionStorage.getItem('polcord.tester-mode') === '1' } catch { return false }
  })
  const [betaUser, setBetaUser] = useState(() => {
    try {
      if (hasSupabaseConfigured) return null
      const active = sessionStorage.getItem('polcord.beta-user')
      return active ? readBetaAccounts().find((item) => item.id === active) || null : null
    } catch { return null }
  })
  const betaMode = !!betaUser && !testerMode
  const hasSupabase = hasSupabaseConfigured && !testerMode
  const supabase = testerMode ? null : supabaseClient
  const [session, setSession] = useState(null)
  const demoAccount = testerMode ? testerUser : betaMode ? betaUser : demoUser
  const user = session?.user || (hasSupabase ? null : demoAccount)
  const [authReady, setAuthReady] = useState(() => testerMode || betaMode || !hasSupabaseConfigured)
  const localDemoMode = testerMode || (!hasSupabaseConfigured && betaMode)
  const [profile, setProfile] = useState(localDemoMode ? demoAccount : (hasSupabase ? null : demoUser))
  const [servers, setServers] = useState(localDemoMode ? demoServers : (hasSupabase ? [] : demoServers))
  const [serverId, setServerId] = useState(localDemoMode ? 'sample2' : (hasSupabase ? routeChannel?.[1] || null : 'sample2'))
  const [categories, setCategories] = useState(localDemoMode ? demoCategories : (hasSupabase ? [] : demoCategories))
  const [channels, setChannels] = useState(localDemoMode ? demoChannels : (hasSupabase ? [] : demoChannels))
  const [members, setMembers] = useState(localDemoMode ? [{ user_id: demoAccount.id, role: 'owner', profiles: demoAccount }] : (hasSupabase ? [] : demoMembers))
  const [voicePeers, setVoicePeers] = useState([])
  const [voiceModeration, setVoiceModeration] = useState({})
  const [channelId, setChannelId] = useState(localDemoMode ? 'general' : (hasSupabase ? routeChannel?.[2] || null : 'general'))
  const [messages, setMessages] = useState(testerMode ? testerMessages : betaMode ? betaMessagesFor(betaUser) : (hasSupabase ? [] : demoMessages))
  const [invitePreviews, setInvitePreviews] = useState({})
  const [pinnedMessageIds, setPinnedMessageIds] = useState([])
  const [pinnedPanelOpen, setPinnedPanelOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [serverSettingsOpen, setServerSettingsOpen] = useState(false)
  const [myRolePerms, setMyRolePerms] = useState({})
  const [myRolePosition, setMyRolePosition] = useState(-1)
  const [voiceChatOpen, setVoiceChatOpen] = useState(false)
  const [voiceDraft, setVoiceDraft] = useState('')
  const [voiceSending, setVoiceSending] = useState(false)
  const composerInputRef = useRef(null)
  useEffect(() => { autoResizeTextarea(composerInputRef.current) }, [draft])
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false)
  const [selectedAttachment, setSelectedAttachment] = useState(null)
  const [sendingMessage, setSendingMessage] = useState(false)
  const [votingPollId, setVotingPollId] = useState(null)
  const [creatingPoll, setCreatingPoll] = useState(false)
  const [pollOpen, setPollOpen] = useState(false)
  const [pollQuestion, setPollQuestion] = useState('')
  const [pollOptions, setPollOptions] = useState(['', ''])
  const photoInputRef = useRef(null)
  const documentInputRef = useRef(null)
  const [notice, setNotice] = useState('')
  const [profileOpen, setProfileOpen] = useState(false)
  const [knownAccounts, setKnownAccounts] = useState(readAccounts)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const accountTrigger = useRef(null)
  const accountFlyout = useRef(null)
  useLayoutEffect(() => {
    if (!profileOpen) { setAccountMenuOpen(false); return }
    if (!accountMenuOpen) return
    const trigger = accountTrigger.current
    const menu = accountFlyout.current
    const card = trigger.closest('.pc-profile-pop')
    const position = () => {
      const button = trigger.getBoundingClientRect()
      const bounds = card.getBoundingClientRect()
      const width = menu.offsetWidth, height = menu.offsetHeight
      const right = bounds.right + 6, left = bounds.left - width - 6
      const fitsRight = right + width <= innerWidth - 8
      const fitsLeft = left >= 8
      const x = fitsRight ? right : fitsLeft ? left : Math.min(button.left, innerWidth - width - 8)
      const y = fitsRight || fitsLeft ? button.top : button.bottom + height + 6 <= innerHeight ? button.bottom + 6 : button.top - height - 6
      menu.style.left = Math.max(8, x) + 'px'
      menu.style.top = Math.max(8, Math.min(y, innerHeight - height - 8)) + 'px'
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(card)
    observer.observe(menu)
    window.addEventListener('resize', position)
    card.addEventListener('scroll', position)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
      card.removeEventListener('scroll', position)
    }
  }, [profileOpen, accountMenuOpen])

  const [accountsModalOpen, setAccountsModalOpen] = useState(false)
  const [accountOptionsId, setAccountOptionsId] = useState(null)
  const [addingAccount, setAddingAccount] = useState(false)
  const [accountBusy, setAccountBusy] = useState(false)
  const [recadoOpen, setRecadoOpen] = useState(false)
  const [recadoEnabled, setRecadoEnabled] = useState(!hasSupabase)
  const [recadoNow, setRecadoNow] = useState(Date.now())
  const [profileEditorOpen, setProfileEditorOpen] = useState(false)
  const [profileEditorReady, setProfileEditorReady] = useState(false)
  const profileEditorLoadedRef = useRef(false)
  const autoAwayRef = useRef(false)
  useEffect(() => { applySettings(readSettings()) }, [])
  const [profileAppearance, setProfileAppearance] = useState(() => savedAppearance(hasSupabase ? null : demoUser.id))
  useEffect(() => {
    if (!profile?.id) return
    const localMusic = savedAppearance(profile.id).music
    const fallback = localMusic?.videoId === profile.music_video_id ? localMusic : null
    const hasMusic = Object.prototype.hasOwnProperty.call(profile, 'music_video_id') || Object.prototype.hasOwnProperty.call(profile, 'music_provider')
    const music = hasMusic ? cleanAppearance({ music: profile.music_provider === 'spotify' ? { provider: 'spotify', spotifyId: profile.music_spotify_id, title: profile.music_title || '', channel: profile.music_channel || '', imageUrl: profile.music_image_url || '', externalUrl: profile.music_external_url || '', progressSeconds: profile.music_progress_seconds, isPlaying: profile.music_is_playing, durationSeconds: profile.music_duration_seconds } : profile.music_video_id ? { provider: 'youtube', videoId: profile.music_video_id, title: profile.music_title || '', channel: profile.music_channel || '', clipSeconds: profile.music_clip_seconds ?? fallback?.clipSeconds, startSeconds: profile.music_start_seconds ?? fallback?.startSeconds, durationSeconds: profile.music_duration_seconds ?? fallback?.durationSeconds, lyricsOverride: profile.music_lyrics_override ?? fallback?.lyricsOverride } : null }).music : undefined
    setProfileAppearance(current => ({
      ...current,
      ...(Object.prototype.hasOwnProperty.call(profile, 'pronouns') ? { pronouns: profile.pronouns || '' } : {}),
      ...(Object.prototype.hasOwnProperty.call(profile, 'profile_tag') ? { region: profile.profile_tag || '' } : {}),
      ...(Object.prototype.hasOwnProperty.call(profile, 'bio') ? { bio: profile.bio || '' } : {}),
      ...(hasMusic ? { music } : {}),
    }))
  }, [profile?.id, profile?.pronouns, profile?.profile_tag, profile?.bio, profile?.music_provider, profile?.music_video_id, profile?.music_spotify_id, profile?.music_title, profile?.music_channel, profile?.music_image_url, profile?.music_external_url, profile?.music_progress_seconds, profile?.music_is_playing, profile?.music_clip_seconds, profile?.music_start_seconds, profile?.music_duration_seconds, profile?.music_lyrics_override])
  const spotifySyncRef = useRef('')
  const spotifySyncPendingRef = useRef(false)
  const spotifyProgressPersistedAtRef = useRef(0)
  useEffect(() => {
    spotifySyncRef.current = ''
    spotifySyncPendingRef.current = false
    spotifyProgressPersistedAtRef.current = 0
    if (!user?.id || !supabase || !window.PolcordSpotify?.isConnected?.()) return undefined
    let cancelled = false
    async function syncSpotifyMusic() {
      if (spotifySyncPendingRef.current) return
      spotifySyncPendingRef.current = true
      try {
        const music = await window.PolcordSpotify.currentPlayback()
        if (cancelled || !music?.spotifyId) return
        const playbackState = { music_progress_seconds: music.progressSeconds, music_is_playing: music.isPlaying }
        const sameTrack = spotifySyncRef.current === music.spotifyId
        const shouldPersistProgress = !sameTrack || Date.now() - spotifyProgressPersistedAtRef.current >= 30000
        if (!sameTrack) {
          const changes = { music_provider: 'spotify', music_spotify_id: music.spotifyId, music_video_id: null, music_title: music.title, music_channel: music.channel, music_image_url: music.imageUrl || null, music_external_url: music.externalUrl || null, music_duration_seconds: music.durationSeconds || null }
          const { error } = await supabase.from('profiles').update(changes).eq('id', user.id)
          if (error || cancelled) return
          spotifySyncRef.current = music.spotifyId
          setProfile(current => ({ ...current, ...changes, ...playbackState }))
          setMembers(current => current.map(member => member.user_id === user.id ? { ...member, profiles: { ...member.profiles, ...changes, ...playbackState } } : member))
        } else {
          setProfile(current => ({ ...current, ...playbackState }))
          setMembers(current => current.map(member => member.user_id === user.id ? { ...member, profiles: { ...member.profiles, ...playbackState } } : member))
        }
        if (shouldPersistProgress) {
          const persistedAt = Date.now()
          void supabase.from('profiles').update(playbackState).eq('id', user.id).then(({ error }) => {
            if (!error) spotifyProgressPersistedAtRef.current = persistedAt
          }).catch(() => {})
        }
      } catch { /* Spotify pode não estar tocando ou estar indisponível. */ }
      finally { spotifySyncPendingRef.current = false }
    }
    void syncSpotifyMusic()
    const refreshOnReturn = () => { if (document.visibilityState === 'visible') void syncSpotifyMusic() }
    window.addEventListener('focus', refreshOnReturn)
    document.addEventListener('visibilitychange', refreshOnReturn)
    const timer = window.setInterval(syncSpotifyMusic, 5000)
    return () => { cancelled = true; window.clearInterval(timer); window.removeEventListener('focus', refreshOnReturn); document.removeEventListener('visibilitychange', refreshOnReturn) }
  }, [user?.id])
  const profileEditorRef = useRef(null)
  const [statusMenuOpen, setStatusMenuOpen] = useState(false)
  const [hideMutedChannels, setHideMutedChannels] = useState(false)
  const [serverMenu, setServerMenu] = useState(false)
  const [serverAlertsOpen, setServerAlertsOpen] = useState(false)
  const [hideAnnouncementContent, setHideAnnouncementContent] = useState(false)
  const [context, setContext] = useState(null)
  const [callModerationMenu, setCallModerationMenu] = useState(null)
  const [dialog, setDialog] = useState(routeInvite ? { kind: 'join', value: routeInvite[1] } : null)
  const [settingsVersion, setSettingsVersion] = useState(0)
  const [soundboardOpen, setSoundboardOpen] = useState(false)
  const soundboardTriggerRef = useRef(null)
  const [soundboardVolume, setSoundboardVolume] = useState(() => Number(localStorage.getItem('polcord.soundboard.volume') ?? 80))
  const [search, setSearch] = useState('')
  const [showMembers, setShowMembers] = useState(() => window.innerWidth > 820)
  useEffect(() => {
    const onResize = () => setShowMembers(window.innerWidth > 820)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const [homeOpen, setHomeOpen] = useState(false)
  const [storeOpen, setStoreOpen] = useState(false)
  const [serversLoaded, setServersLoaded] = useState(false)
  const [onboarding, setOnboarding] = useState(false)
  const [homeSectionRequest, setHomeSectionRequest] = useState(null)
  const [memberPreview, setMemberPreview] = useState(null)
  const memberPreviewAnchorRef = useRef(null)
  const [friendIds, setFriendIds] = useState(() => new Set())
  const [blockedIds, setBlockedIds] = useState(() => new Set())
  const [sentRequests, setSentRequests] = useState(() => new Set())
  const [incomingRequests, setIncomingRequests] = useState(() => new Set())
  const [pendingRequests, setPendingRequests] = useState([])
  const [memberRolesMap, setMemberRolesMap] = useState({})
  const [serverRoles, setServerRoles] = useState([])
  const [roleMenuFor, setRoleMenuFor] = useState(null)
  const [roleSearch, setRoleSearch] = useState('')
  const [pendingProfiles, setPendingProfiles] = useState({})
  useEffect(() => {
    if (!profileOpen && !statusMenuOpen && !accountMenuOpen && !serverMenu && !context && !callModerationMenu && !attachmentMenuOpen && !soundboardOpen && !memberPreview && !accountOptionsId) return undefined
    const dismissMenus = (event) => {
      if (!(event.target instanceof Element)) return
      const target = event.target
      if (profileOpen && !target.closest('.pc-profile-pop, .pc-account-switch-menu, .userpanel-me, .pc-hub-userpanel-me')) {
        setProfileOpen(false); setStatusMenuOpen(false); setAccountMenuOpen(false)
      }
      if (statusMenuOpen && !target.closest('.pc-status-menu, .pc-status-action-button')) setStatusMenuOpen(false)
      if (accountMenuOpen && !target.closest('.pc-account-switch-menu, [aria-controls="account-switch-menu"]')) setAccountMenuOpen(false)
      if (serverMenu && !target.closest('.pc-server-menu, .pc-server-menu-toggle')) { setServerMenu(false); setServerAlertsOpen(false) }
      if (context && !target.closest('.pc-channel-context')) setContext(null)
      if (callModerationMenu && !target.closest('.pc-call-moderation-menu')) setCallModerationMenu(null)
      if (attachmentMenuOpen && !target.closest('.pc-attachment-anchor')) setAttachmentMenuOpen(false)
      if (soundboardOpen && !target.closest('.pc-soundboard, .pc-voicebar-icon[aria-expanded="…38384 tokens truncated…'Modo Cinema' : '' }) }}>Criar canal de {isCinemaChannel(context.channel) ? 'cinema' : context.channel.type === 'voice' ? 'voz' : 'texto'}</button><button className="danger" onClick={() => channelAction('delete', context.channel)}>Excluir canal</button></>}
    </div>}
    {expressionPicker && <DeferredScreen><ExpressionPicker servers={servers} initialTab={expressionPicker.tab} position={expressionPicker} onPick={pickExpression} onClose={() => setExpressionPicker(null)} /></DeferredScreen>}
    {MessageMenu()}
    {serverSettingsOpen && <DeferredScreen><ServerSettings server={server} canManage={canManage} perms={myPerms} roleEditor={roleEditor} members={activeMembers} userId={user?.id} onClose={() => setServerSettingsOpen(false)} onNotice={notify} onServersChanged={loadServers} onRolesChanged={loadServers} onCreateInvite={createInvite} /></DeferredScreen>}
    <div className={`pc-profile-editor-backdrop ${profileEditorOpen && profileEditorReady ? '' : 'is-hidden'}`} aria-hidden={!profileEditorOpen}><iframe ref={profileEditorRef} className="pc-profile-editor-frame" title="Editar perfil" src="/perfil-interativo.html?v=20261130k" onLoad={(event) => {
      profileEditorLoadedRef.current = true
      const editorProfile = profile || (!hasSupabase ? { id: user?.id || 'demo', username: user?.user_metadata?.username || 'usuario', display_name: user?.user_metadata?.display_name || 'Usuário', status: 'online' } : null)
      if (editorProfile?.id) event.currentTarget.contentWindow?.postMessage({ type: 'polcord-profile-init', profile: { ...editorProfile, activityIcon: activityIcon(editorProfile) } }, location.origin)
    }} /></div>
    {soundboardOpen && call.joined && <DeferredScreen><Soundboard anchorRef={soundboardTriggerRef} serverId={serverId} serverName={server?.name || 'Servidor'} userId={user?.id} canManage={canManage} onClose={() => setSoundboardOpen(false)} onNotice={notify} onPlay={call.playRegisteredSound} onVolumeChange={setSoundboardVolume} /></DeferredScreen>}
    {dialog?.kind === 'settings' && <DeferredScreen><SettingsPanel profile={profile} backupAccountId={session?.user?.id} backupAuthUser={session?.user} appearance={profileAppearance} onClose={() => setDialog(null)} onEditProfile={() => { setDialog(null); setProfileEditorOpen(true) }} onLogout={() => leaveAccount()} onDeleteAccount={deleteAccount} ownedServers={servers.filter((item) => item.owner_id === user?.id)} onNotice={notify} onNameChange={async (value) => {
      if (!requireBackend()) return false
      const { error } = await supabase.from('profiles').update({ display_name: value }).eq('id', user.id)
      if (error) { notify(error.message); return false }
      setProfile((current) => ({ ...current, display_name: value }))
      notify('Nome atualizado')
      return true
    }} /></DeferredScreen>}
    {dialog && dialog.kind !== 'settings' && <Dialog dialog={dialog} serverRoles={serverRoles} members={visibleMembers} onClose={() => setDialog(null)} onNotice={notify} onSubmit={async (value, extra) => {
      if (dialog.kind === 'server') return createServer(value, extra.icon, extra.color, extra.template)
      if (dialog.kind === 'join') return joinServer(value)
      if (dialog.kind === 'channel') return createChannel(value, extra.type === 'cinema' ? 'voice' : extra.type, dialog.categoryId)
      if (dialog.kind === 'category') return createCategory(value)
      if (dialog.kind === 'edit-channel') {
        if (!requireBackend()) return
        const nextOverwrites = Array.isArray(extra.overwrites) ? extra.overwrites : (dialog.channel.permission_overwrites || [])
        const everyone = nextOverwrites.find((e) => String(e?.id) === '0')
        const viewBit = 1024n
        const deny = BigInt(everyone?.deny ?? 0)
        const isPrivate = (deny & viewBit) === viewBit
        const { error } = await supabase.from('channels').update({ name: value, permission_overwrites: nextOverwrites, is_private: isPrivate }).eq('id', dialog.channel.id)
        if (error) return notify(error.message)
        await loadServer(serverId); setDialog(null)
      }
    }} />}
    {notice && <div className="toast pc-toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Fechar"><X size={15} /></button></div>}
  </div>
}

function RecadoDialog({ profile, now, onClose, onSave }) {
  const [text, setText] = useState(activeRecado(profile, now))
  const [emoji, setEmoji] = useState(activeRecado(profile, now) ? profile?.custom_status_emoji || '' : '')
  const [duration, setDuration] = useState('day')
  const [busy, setBusy] = useState(false)
  async function save(event, clear = false) {
    event?.preventDefault()
    if (busy) return
    setBusy(true)
    const saved = await onSave({ text: clear ? '' : text, emoji: clear ? '' : emoji, duration })
    if (!saved) setBusy(false)
  }
  return <div className="pc-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }} onClick={(event) => event.stopPropagation()}>
    <form className="pc-modal pc-recado-modal" onSubmit={save}>
      <div className="pc-modal-head"><h2>Definir recado</h2><button type="button" onClick={onClose} aria-label="Fechar"><X size={19} /></button></div>
      <p>Compartilhe uma frase curta com os membros do servidor.</p>
      <label>Recado<input autoFocus maxLength={128} value={text} onChange={(event) => setText(event.target.value)} placeholder="O que está acontecendo?" /></label>
      <label>Emoji (opcional)<input maxLength={16} value={emoji} onChange={(event) => setEmoji(event.target.value)} placeholder="😊" /></label>
      <label>Limpar após<select value={duration} onChange={(event) => setDuration(event.target.value)}><option value="hour">1 hora</option><option value="four_hours">4 horas</option><option value="day">1 dia</option><option value="never">Nunca</option></select></label>
      <footer>{activeRecado(profile, now) && <button type="button" className="pc-recado-clear" disabled={busy} onClick={(event) => save(event, true)}><Trash2 size={16} /> Limpar</button>}<button type="button" onClick={onClose}>Cancelar</button><button className="primary-button" type="submit" disabled={busy || !text.trim()}>{busy ? 'Salvando...' : 'Salvar'}</button></footer>
    </form>
  </div>
}

function Dialog({ dialog, onClose, onSubmit, onNotice, serverRoles = [], members = [] }) {
  const [value, setValue] = useState(dialog.value || '')
  const [type, setType] = useState(dialog.type || 'text')
  const [icon, setIcon] = useState(null)
  const [iconPreview, setIconPreview] = useState('')
  const [color, setColor] = useState(defaultServerColor)
  const [overwrites, setOverwrites] = useState([])
  const [editTab, setEditTab] = useState('overview')
  const [selectedOverwriteId, setSelectedOverwriteId] = useState('0')
  const [addTargetOpen, setAddTargetOpen] = useState(false)
  const [targetQuery, setTargetQuery] = useState('')
  useEffect(() => {
    const next = Array.isArray(dialog.channel?.permission_overwrites) ? dialog.channel.permission_overwrites.map((e) => ({ ...e, allow: String(e.allow ?? '0'), deny: String(e.deny ?? '0') })) : []
    if (!next.some((e) => String(e.id) === '0')) next.unshift({ id: '0', type: 0, allow: '0', deny: '0' })
    setOverwrites(next)
    setSelectedOverwriteId('0')
    setEditTab('overview')
    setAddTargetOpen(false)
    setTargetQuery('')
  }, [dialog])
  const [importOpen, setImportOpen] = useState(false)
  const [importLink, setImportLink] = useState('')
  const [importTemplate, setImportTemplate] = useState(null)
  const [importBusy, setImportBusy] = useState(false)
  const [importError, setImportError] = useState('')
  useEffect(() => () => { if (iconPreview) URL.revokeObjectURL(iconPreview) }, [iconPreview])
  async function loadImportPreview(link) {
    setImportError(''); setImportTemplate(null)
    if (!templateCode(link)) return
    setImportBusy(true)
    try { setImportTemplate(await fetchDiscordTemplate(link)) }
    catch (error) { setImportError(error.message || 'Não foi possível carregar o modelo.') }
    finally { setImportBusy(false) }
  }
  const title = { server: 'Criar servidor', join: 'Entrar em um servidor', channel: 'Criar canal', category: 'Criar categoria', 'edit-channel': 'Editar canal' }[dialog.kind]
  function chooseIcon(file) {
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/gif'].includes(file.type) || file.size > 10 * 1024 * 1024) return onNotice('Use JPEG, PNG ou GIF de até 10 MB.')
    setIcon(file)
    setIconPreview(URL.createObjectURL(file))
  }
  const chooseChannelType = (nextType) => {
    setType(nextType)
    if (nextType === 'cinema') setValue('Modo Cinema')
    else if (value === 'Modo Cinema') setValue('')
  }
  const submit = (event) => { event.preventDefault(); if (value.trim()) onSubmit(type === 'cinema' ? 'Modo Cinema' : value.trim(), { type, icon, color, overwrites }) }

  if (dialog.kind === 'server' && importOpen) return <div className="pc-modal-backdrop" onMouseDown={onClose}><form className="pc-modal pc-server-create-modal" onMouseDown={(event) => event.stopPropagation()} onSubmit={async (event) => {
    event.preventDefault()
    setImportError('')
    setImportBusy(true)
    try {
      const template = importTemplate && templateCode(importLink) === importTemplate.code
        ? importTemplate
        : await fetchDiscordTemplate(importLink)
      await onSubmit(importTemplate?.name || value || 'Servidor importado', { icon, color, template })
    } catch (error) {
      setImportError(error.message || 'Não foi possível importar o modelo.')
    } finally { setImportBusy(false) }
  }}>
    <div className="pc-modal-head"><h2>Importar modelo</h2><button type="button" onClick={onClose} aria-label="Fechar"><X size={21} /></button></div>
    <p>Cole o link de um modelo do Discord para criar o servidor com os mesmos cargos, permissões e canais.</p>
    <label className="pc-server-name-label"><span>Link do modelo <b>*</b></span><input autoFocus required value={importLink} onChange={(event) => { setImportLink(event.target.value); setImportTemplate(null); setImportError('') }} onBlur={() => { if (importLink.trim()) void loadImportPreview(importLink) }} placeholder="https://discord.new/MeVcaUgjmEWM" /></label>
    <label className="pc-server-name-label"><span>Nome do servidor <small>(opcional)</small></span><input maxLength={80} value={value} onChange={(event) => setValue(event.target.value)} placeholder={importTemplate?.name || 'Nome do servidor'} /></label>
    {importTemplate && <div className="pc-import-preview"><b>{importTemplate.name}</b><span>{importTemplate.guild?.roles?.length || 0} cargos · {importTemplate.guild?.channels?.length || 0} canais</span></div>}
    {importError && <p className="pc-import-error">{importError}</p>}
    <small className="pc-server-create-note">Os cargos, as permissões e os canais do modelo serão replicados no novo servidor.</small>
    <footer><button type="button" className="pc-server-create-back" onClick={() => setImportOpen(false)}>Cancelar</button><button className="primary-button" type="submit" disabled={importBusy}>{importBusy ? 'Importando...' : 'Criar'}</button></footer>
  </form></div>

  if (dialog.kind === 'server') return <div className="pc-modal-backdrop" onMouseDown={onClose}><form className="pc-modal pc-server-create-modal" onMouseDown={(event) => event.stopPropagation()} onSubmit={submit}>
    <div className="pc-modal-head"><h2>Personalize o seu servidor</h2><button type="button" onClick={onClose} aria-label="Fechar"><X size={21} /></button></div>
    <p>Deixe seu novo servidor com a sua cara dando um nome e um ícone a ele. Se quiser, é possível mudar depois.</p>
    <label className="pc-server-icon-upload" aria-label="Enviar ícone do servidor">{iconPreview ? <img src={iconPreview} alt="Prévia do ícone do servidor" /> : <><Camera size={22} /><span>Enviar</span></>}<i><Plus size={15} /></i><input type="file" accept="image/png,image/jpeg,image/gif" onChange={(event) => chooseIcon(event.target.files?.[0])} /></label>
    <fieldset className="pc-server-color-field"><legend>Cor do servidor</legend><div className="pc-glass-swatch-group" role="radiogroup" aria-label="Cor do servidor">{serverColors.map((item) => <button key={item} type="button" role="radio" aria-checked={color === item} aria-label={`Selecionar cor ${item}`} title={item} className="pc-glass-swatch" style={{ '--swatch-color': item }} onClick={() => setColor(item)}><span /></button>)}</div></fieldset>
    <label className="pc-server-name-label"><span>Nome do servidor <b>*</b></span><input autoFocus required minLength={2} maxLength={80} value={value} onChange={(event) => setValue(event.target.value)} /></label>
    <small className="pc-server-create-note">Ao criar um servidor, você concorda com as <span>diretrizes da comunidade</span> do Vision X.</small>
    <footer><button type="button" className="pc-server-create-back" onClick={() => setImportOpen(true)}>Importar Modelo</button><button className="primary-button" type="submit">Criar</button></footer>
  </form></div>

  if (dialog.kind === 'edit-channel') {
    const channelType = dialog.channel?.type === 'voice' ? 'Voz' : 'Texto'
    const roleOptions = (Array.isArray(serverRoles) ? serverRoles : []).filter((r) => !r.is_everyone)
    const memberOptions = (Array.isArray(members) ? members : []).map((m) => ({ id: String(m.user_id || m.id), name: displayName(m.profiles || m), username: m.profiles?.username || m.username || '', avatar: m.profiles?.avatar_url || m.avatar_url || null }))
    const targetIds = new Set(overwrites.map((e) => String(e.id)))
    const everyoneRole = { id: '0', name: '@everyone', color: '#99aab5', is_everyone: true }
    const targets = [
      everyoneRole,
      ...roleOptions.filter((r) => targetIds.has(String(r.id))),
      ...memberOptions.filter((m) => targetIds.has(String(m.id))).map((m) => ({ ...m, isMember: true })),
    ]
    const selected = overwrites.find((e) => String(e.id) === String(selectedOverwriteId)) || overwrites.find((e) => String(e.id) === '0') || { id: '0', type: 0, allow: '0', deny: '0' }
    const selectedRole = String(selected.id) === '0' ? everyoneRole : roleOptions.find((r) => String(r.id) === String(selected.id))
    const selectedMember = memberOptions.find((m) => String(m.id) === String(selected.id))
    const selectedName = selectedRole?.name || selectedMember?.name || '@everyone'
    const q = targetQuery.trim().toLowerCase()
    const addRoles = roleOptions.filter((r) => !targetIds.has(String(r.id)) && (!q || String(r.name || '').toLowerCase().includes(q)))
    const addMembers = memberOptions.filter((m) => !targetIds.has(String(m.id)) && (!q || m.name.toLowerCase().includes(q) || m.username.toLowerCase().includes(q)))
    const setPerm = (key, state) => {
      setOverwrites((current) => {
        const id = String(selected.id)
        const type = Number(selected.type) === 1 ? 1 : 0
        const base = current.find((e) => String(e.id) === id) || { id, type, allow: '0', deny: '0' }
        const next = setOverwriteState(base.allow, base.deny, key, state)
        return upsertOverwrite(current, id, type, next)
      })
    }
    const addTarget = (id, targetType) => {
      setOverwrites((current) => upsertOverwrite(current, id, targetType, {}))
      setSelectedOverwriteId(String(id))
      setAddTargetOpen(false)
      setTargetQuery('')
    }
    const removeTarget = (id) => {
      if (String(id) === '0') return
      setOverwrites((current) => removeOverwrite(current, id))
      setSelectedOverwriteId('0')
    }

    return <div className="pc-modal-backdrop" onMouseDown={onClose}><form className="pc-modal pc-channel-edit-modal" onMouseDown={(event) => event.stopPropagation()} onSubmit={submit}>
      <div className="pc-modal-head"><div><h2>Editar canal</h2><p className="pc-channel-edit-sub">{channelType} · #{dialog.channel?.name || value}</p></div><button type="button" onClick={onClose} aria-label="Fechar"><X size={20} /></button></div>
      <div className="pc-channel-edit-layout">
        <aside className="pc-channel-edit-nav">
          <button type="button" className={editTab === 'overview' ? 'active' : ''} onClick={() => setEditTab('overview')}><Hash size={16} /> Visão geral</button>
          <button type="button" className={editTab === 'permissions' ? 'active' : ''} onClick={() => setEditTab('permissions')}><Shield size={16} /> Permissões</button>
        </aside>
        <div className="pc-channel-edit-body">
          {editTab === 'overview' && <div className="pc-channel-edit-overview">
            <label>Nome do canal<input autoFocus required maxLength={80} readOnly={isCinemaChannel(dialog.channel)} value={value} onChange={(event) => setValue(event.target.value)} /></label>
            <p className="pc-channel-edit-hint">Use as Permissões para controlar quem pode ver e interagir neste canal.</p>
          </div>}
          {editTab === 'permissions' && <div className="pc-channel-perms">
            <div className="pc-channel-perms-roles">
              <div className="pc-channel-perms-roles-head"><span>Cargos/Membros</span><button type="button" className="pc-channel-perms-add" title="Adicionar" aria-label="Adicionar cargo ou membro" onClick={() => setAddTargetOpen((v) => !v)}><Plus size={16} /></button></div>
              {addTargetOpen && <div className="pc-channel-perms-picker">
                <label className="pc-channel-perms-search"><Search size={14} /><input autoFocus value={targetQuery} onChange={(event) => setTargetQuery(event.target.value)} placeholder="Buscar cargos ou membros" /></label>
                <div className="pc-channel-perms-picker-list">
                  {addRoles.length > 0 && <div className="pc-channel-perms-picker-group">CARGOS</div>}
                  {addRoles.map((role) => <button key={role.id} type="button" onClick={() => addTarget(role.id, 0)}><i style={{ background: role.color || '#99aab5' }} />{role.name}</button>)}
                  {addMembers.length > 0 && <div className="pc-channel-perms-picker-group">MEMBROS</div>}
                  {addMembers.map((member) => <button key={member.id} type="button" onClick={() => addTarget(member.id, 1)}><span className="pc-channel-perms-picker-avatar">{member.avatar ? <img src={member.avatar} alt="" /> : member.name.slice(0, 1)}</span>{member.name}</button>)}
                  {!addRoles.length && !addMembers.length && <div className="pc-channel-perms-picker-empty">Nada encontrado.</div>}
                </div>
              </div>}
              <div className="pc-channel-perms-role-list">
                {targets.map((target) => {
                  const id = String(target.id)
                  const active = String(selected.id) === id
                  return <button key={id} type="button" className={`pc-channel-perms-target ${active ? 'active' : ''}`} onClick={() => setSelectedOverwriteId(id)}>
                    <span className="pc-channel-perms-target-name">{id === '0' ? <Users size={14} /> : target.isMember ? <span className="pc-channel-perms-picker-avatar small">{target.avatar ? <img src={target.avatar} alt="" /> : target.name.slice(0, 1)}</span> : <i style={{ background: target.color || '#99aab5' }} />}{target.name}</span>
                    {id !== '0' && <span className="pc-channel-perms-target-remove" role="button" tabIndex={0} aria-label={`Remover ${target.name}`} onClick={(event) => { event.stopPropagation(); removeTarget(id) }} onKeyDown={(event) => { if (event.key === 'Enter') { event.stopPropagation(); removeTarget(id) } }}><X size={14} /></span>}
                  </button>
                })}
              </div>
            </div>
            <div className="pc-channel-perms-editor">
              <div className="pc-channel-perms-editor-head"><h3>Permissões avançadas</h3><p>{selectedName}</p></div>
              <div className="pc-channel-perms-scroll">
                {CHANNEL_PERMISSION_GROUPS.map((group) => <section key={group.title} className="pc-channel-perms-group">
                  <h4>{group.title}</h4>
                  {group.items.map((item) => {
                    const state = overwriteState(selected.allow, selected.deny, item.key)
                    return <div key={item.key} className="pc-channel-perm-row">
                      <span className="pc-channel-perm-label">{item.label}</span>
                      <div className="pc-channel-perm-tri" role="radiogroup" aria-label={item.label}>
                        <button type="button" className={`deny ${state === 'deny' ? 'active' : ''}`} aria-label="Negar" aria-pressed={state === 'deny'} onClick={() => setPerm(item.key, 'deny')}><X size={14} /></button>
                        <button type="button" className={`inherit ${state === 'inherit' ? 'active' : ''}`} aria-label="Herdar" aria-pressed={state === 'inherit'} onClick={() => setPerm(item.key, 'inherit')}><Minus size={14} /></button>
                        <button type="button" className={`allow ${state === 'allow' ? 'active' : ''}`} aria-label="Permitir" aria-pressed={state === 'allow'} onClick={() => setPerm(item.key, 'allow')}><Check size={14} /></button>
                      </div>
                    </div>
                  })}
                </section>)}
              </div>
            </div>
          </div>}
        </div>
      </div>
      <footer><button type="button" onClick={onClose}>Cancelar</button><button className="primary-button" type="submit">Salvar alterações</button></footer>
    </form></div>
  }

  return <div className="pc-modal-backdrop" onMouseDown={onClose}><form className="pc-modal" onMouseDown={(event) => event.stopPropagation()} onSubmit={submit}><div className="pc-modal-head"><h2>{title}</h2><button type="button" onClick={onClose}><X size={19} /></button></div><p>{dialog.kind === 'join' ? 'Cole o código ou link de convite.' : 'Escolha um nome para continuar.'}</p><label>{dialog.kind === 'join' ? 'Convite' : 'Nome'}<input autoFocus required maxLength={80} readOnly={dialog.kind === 'channel' && type === 'cinema'} value={value} onChange={(event) => setValue(event.target.value)} /></label>{dialog.kind === 'channel' && <div className="pc-type-row"><button type="button" className={type === 'text' ? 'active' : ''} onClick={() => chooseChannelType('text')}><Hash size={17} /> Texto</button><button type="button" className={type === 'voice' ? 'active' : ''} onClick={() => chooseChannelType('voice')}><Volume2 size={17} /> Voz</button><button type="button" className={`pc-cinema-type ${type === 'cinema' ? 'active' : ''}`} onClick={() => chooseChannelType('cinema')}><Popcorn size={17} /> Modo Cinema</button></div>}<footer><button type="button" onClick={onClose}>Cancelar</button><button className="primary-button" type="submit">Salvar</button></footer></form></div>
}
