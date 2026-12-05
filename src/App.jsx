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
      if (soundboardOpen && !target.closest('.pc-soundboard, .pc-voicebar-icon[aria-expanded="true"]')) setSoundboardOpen(false)
      if (memberPreview && !target.closest('.pc-member-preview, .pc-member')) setMemberPreview(null)
      if (accountOptionsId && !target.closest('.pc-account-options, .pc-account-options-trigger')) setAccountOptionsId(null)
    }
    document.addEventListener('pointerdown', dismissMenus, true)
    return () => document.removeEventListener('pointerdown', dismissMenus, true)
  }, [profileOpen, statusMenuOpen, accountMenuOpen, serverMenu, context, callModerationMenu, attachmentMenuOpen, soundboardOpen, memberPreview, accountOptionsId])
  const [mobileNav, setMobileNav] = useState(false)
  const [homeUnread, setHomeUnread] = useState({ people: 0, messages: 0 })
  const [channelDragId, setChannelDragId] = useState(null)
  const channelDragRef = useRef(null)
  const channelDropRef = useRef(null)
  const justReorderedRef = useRef(false)
  const canManageRef = useRef(false)
  const [channelDrop, setChannelDrop] = useState(null)
  const membersChannelRef = useRef(null)
  const handleHomeUnread = useCallback((counts) => setHomeUnread(counts), [])
  const [mutes, setMutes] = useState(readMutes)
  const mutedChannels = Object.keys(mutes)
  useEffect(() => {
    const refresh = () => setMutes(readMutes())
    const expirations = Object.values(mutes).filter(until => until > 0)
    const timer = expirations.length ? setTimeout(refresh, Math.max(0, Math.min(...expirations) - Date.now()) + 1) : undefined
    const sync = event => { if (event.key === muteKey || event.key === null) refresh() }
    window.addEventListener('storage', sync)
    return () => { clearTimeout(timer); window.removeEventListener('storage', sync) }
  }, [mutes])
  function changeMute(id, minutes) {
    const next = readMutes()
    if (minutes === null) delete next[id]
    else next[id] = minutes ? Date.now() + minutes * 60000 : 0
    localStorage.setItem(muteKey, JSON.stringify(next))
    setMutes(next)
    setContext(null)
  }
  const [unread, setUnread] = useState({})
  const messageEndRef = useRef(null)
  const messageLoadVersionRef = useRef(0)

  const onlineUserIds = useOnlinePresence(supabase, user?.id)
  const visibleMembers = useMemo(() => members.map((member) => ({ ...member, profiles: profileWithPresence(member.profiles, onlineUserIds, user?.id) })), [members, onlineUserIds, user?.id])
  const activeMembers = useMemo(() => activeServerMembers(visibleMembers), [visibleMembers])
  useEffect(() => {
    if (!user?.id || !hasSupabase) {
      setFriendIds(new Set()); setBlockedIds(new Set()); setSentRequests(new Set()); setIncomingRequests(new Set()); setPendingRequests([])
      return undefined
    }
    let active = true
    const load = async () => {
      const [friends, blocks, requests] = await Promise.all([
        supabase.from('friendships').select('user_a,user_b').or(`user_a.eq.${user.id},user_b.eq.${user.id}`),
        supabase.from('user_blocks').select('blocked_id').eq('blocker_id', user.id),
        supabase.from('friend_requests').select('id,requester_id,addressee_id,message').eq('status', 'pending'),
      ])
      if (!active) return
      if (!friends.error) setFriendIds(new Set((friends.data || []).map(friendship => friendship.user_a === user.id ? friendship.user_b : friendship.user_a)))
      if (!blocks.error) setBlockedIds(new Set((blocks.data || []).map(block => block.blocked_id)))
      if (!requests.error) {
        const rows = requests.data || []
        setSentRequests(new Set(rows.filter((item) => item.requester_id === user.id).map((item) => item.addressee_id)))
        setIncomingRequests(new Set(rows.filter((item) => item.addressee_id === user.id).map((item) => item.requester_id)))
        setPendingRequests(rows.filter((item) => item.addressee_id === user.id))
      }
    }
    void load()
    const channel = supabase.channel(`friend-requests:${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests' }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => void load())
      .subscribe()
    return () => { active = false; void supabase.removeChannel(channel) }
  }, [user?.id])

  useEffect(() => {
    if (!hasSupabase || !pendingRequests.length) { setPendingProfiles({}); return undefined }
    let active = true
    const ids = [...new Set(pendingRequests.map((item) => item.requester_id))]
    void fetchProfilesCached(supabase, ids, 'id,username,display_name,avatar_url,status,custom_status,custom_status_emoji').then(({ data, error }) => {
      if (!active || error) return
      setPendingProfiles(Object.fromEntries((data || []).map((item) => [item.id, item])))
    })
    return () => { active = false }
  }, [pendingRequests])

  async function toggleFriendship(targetId) {
    if (!targetId || targetId === user?.id) return
    const removing = friendIds.has(targetId)
    setFriendIds(current => { const next = new Set(current); removing ? next.delete(targetId) : next.add(targetId); return next })
    if (!hasSupabase) { notify(removing ? 'Amizade encerrada' : 'Amizade adicionada'); return }
    const [userA, userB] = [user.id, targetId].sort()
    const { error } = removing
      ? await supabase.from('friendships').delete().eq('user_a', userA).eq('user_b', userB)
      : await supabase.from('friendships').insert({ user_a: userA, user_b: userB })
    if (error) {
      setFriendIds(current => { const next = new Set(current); removing ? next.add(targetId) : next.delete(targetId); return next })
      notify('Não foi possível atualizar a amizade.')
      return
    }
    notify(removing ? 'Amizade encerrada' : 'Agora vocês são amigos')
  }

  async function sendFriendRequest(targetId, message = '') {
    if (!targetId || targetId === user?.id) return
    if (friendIds.has(targetId)) return notify('Vocês já são amigos.')
    if (sentRequests.has(targetId)) return notify('Pedido de amizade já está pendente.')
    if (incomingRequests.has(targetId)) return notify('Essa pessoa já te enviou um pedido. Confira em Pendentes.')
    setSentRequests((current) => new Set(current).add(targetId))
    if (!hasSupabase) { notify('Pedido de amizade enviado'); return }
    // O banco tem UNIQUE(requester_id, addressee_id): um pedido recusado/aceito
    // também ocupa a chave, então ele é removido antes de enviar um novo.
    const { data: existing } = await supabase.from('friend_requests').select('id,status').eq('requester_id', user.id).eq('addressee_id', targetId).maybeSingle()
    if (existing?.status === 'pending') { notify('Pedido de amizade já está pendente.'); return }
    if (existing) await supabase.from('friend_requests').delete().eq('id', existing.id)
    const { error } = await supabase.from('friend_requests').insert({ requester_id: user.id, addressee_id: targetId, status: 'pending', message: message.trim().slice(0, 120) || null })
    if (error) {
      setSentRequests((current) => { const next = new Set(current); next.delete(targetId); return next })
      notify(error.code === '23505' ? 'Pedido de amizade já está pendente.' : 'Não foi possível enviar o pedido.')
      return
    }
    notify('Pedido de amizade enviado')
  }

  async function cancelFriendRequest(targetId) {
    setSentRequests((current) => { const next = new Set(current); next.delete(targetId); return next })
    if (!hasSupabase) return
    const { error } = await supabase.from('friend_requests').delete().eq('requester_id', user.id).eq('addressee_id', targetId)
    if (error) { notify('Não foi possível cancelar o pedido.'); return }
    notify('Pedido cancelado')
  }

  async function respondFriendRequest(targetId, accept) {
    setIncomingRequests((current) => { const next = new Set(current); next.delete(targetId); return next })
    if (!hasSupabase) { notify(accept ? 'Pedido aceito' : 'Pedido recusado'); return }
    const query = supabase.from('friend_requests')
    const { error } = accept
      ? await query.update({ status: 'accepted' }).eq('requester_id', targetId).eq('addressee_id', user.id).eq('status', 'pending')
      : await query.delete().eq('requester_id', targetId).eq('addressee_id', user.id)
    if (error) { notify('Não foi possível responder o pedido.'); return }
    if (accept) {
      const [userA, userB] = [user.id, targetId].sort()
      const { data: existing } = await supabase.from('friendships').select('user_a').eq('user_a', userA).eq('user_b', userB).maybeSingle()
      if (!existing) {
        const { error: friendshipError } = await supabase.from('friendships').insert({ user_a: userA, user_b: userB })
        if (friendshipError) { notify(friendshipError.message || 'Não foi possível finalizar a amizade.'); return }
      }
      setFriendIds((current) => new Set(current).add(targetId))
    }
    notify(accept ? 'Vocês agora são amigos' : 'Pedido recusado')
  }

  async function toggleBlock(targetId) {
    if (!targetId || targetId === user?.id) return
    const unblocking = blockedIds.has(targetId)
    setBlockedIds(current => { const next = new Set(current); unblocking ? next.delete(targetId) : next.add(targetId); return next })
    if (!hasSupabase) { notify(unblocking ? 'Usuário desbloqueado' : 'Usuário bloqueado'); return }
    const { error } = unblocking
      ? await supabase.from('user_blocks').delete().eq('blocker_id', user.id).eq('blocked_id', targetId)
      : await supabase.from('user_blocks').insert({ blocker_id: user.id, blocked_id: targetId })
    if (error) {
      setBlockedIds(current => { const next = new Set(current); unblocking ? next.add(targetId) : next.delete(targetId); return next })
      notify('Não foi possível atualizar o bloqueio.')
      return
    }
    notify(unblocking ? 'Usuário desbloqueado' : 'Usuário bloqueado')
  }

  function openDirectConversation(targetId) {
    setHomeOpen(true)
    setMobileNav(false)
    setMemberPreview(null)
    setHomeSectionRequest({ id: Date.now(), section: 'direct', personId: targetId })
  }

  function renderMemberProfileCard(member, { embedded = false, style, onClose, onConversation, onShowProfile } = {}) {
    if (!member?.profiles) return null
    const person = member.profiles
    const isSelf = member.user_id === user?.id
    const recado = activeRecado(person, recadoNow) || (isSelf ? profileAppearance.thought : '')
    const activity = activeActivity(person, recadoNow)
    const memberDecoration = isSelf ? profileAppearance.decoration : null
    const isFriend = friendIds.has(member.user_id)
    const isBlocked = blockedIds.has(member.user_id)
    const unavailable = !!person.is_unavailable
    const assignedRoles = memberRolesMap[member.user_id] || []
    const memberRoleList = [
      ...(member.role === 'owner' ? [{ id: 'owner', name: 'Dono', color: '#ffd439', fixed: true }] : member.role === 'admin' ? [{ id: 'admin', name: 'Administrador', color: '#5865f2', fixed: true }] : []),
      ...assignedRoles,
    ]
    const assignedIds = new Set(assignedRoles.map((role) => role.id))
    const availableRoles = serverRoles.filter((role) => !role.is_everyone && !assignedIds.has(role.id)
      && String(role.name || '').toLocaleLowerCase('pt-BR').includes(roleSearch.toLocaleLowerCase('pt-BR')))
    const music = person.music_provider === 'spotify' && /^[A-Za-z0-9]{10,40}$/.test(person.music_spotify_id || '') ? {
      provider: 'spotify', spotifyId: person.music_spotify_id, title: person.music_title, channel: person.music_channel, imageUrl: person.music_image_url, externalUrl: person.music_external_url, progressSeconds: person.music_progress_seconds, isPlaying: person.music_is_playing, durationSeconds: person.music_duration_seconds,
    } : /^[A-Za-z0-9_-]{11}$/.test(person.music_video_id || '') ? {
      provider: 'youtube', videoId: person.music_video_id, title: person.music_title, channel: person.music_channel,
      clipSeconds: person.music_clip_seconds, startSeconds: person.music_start_seconds, durationSeconds: person.music_duration_seconds,
    } : null
    return <section className={`pc-member-preview ${embedded ? 'pc-member-preview-embedded' : ''} ${memberDecoration ? 'has-store-decoration' : ''}`} style={{ ...style, '--pc-profile-decoration': memberDecoration ? `url("${memberDecoration.assetUrl}")` : 'none', '--pc-profile-decoration-accent': memberDecoration?.accent || '#c8d5ff' }} aria-label={`Perfil de ${displayName(person)}`} onClick={(event) => event.stopPropagation()}>
      <div className="pc-member-preview-scroll">
      <div className="pc-member-preview-banner" style={memberDecoration?.type === 'banner' ? { backgroundImage: `url("${memberDecoration.assetUrl}")` } : person.banner_url ? { backgroundImage: `url("${person.banner_url}")` } : undefined}>{onClose && <button type="button" aria-label="Fechar prévia do perfil" onClick={onClose}><X size={17} /></button>}</div>
      {memberDecoration?.type === 'effect' && <img className="pc-member-preview-effect-decoration" src={memberDecoration.assetUrl} alt="" aria-hidden="true" />}
      <div className="pc-member-preview-body"><div className="pc-member-preview-identity-row"><span className="pc-member-preview-avatar-stage"><Avatar profile={person} size={66} />{memberDecoration && (memberDecoration.type === 'avatar' || memberDecoration.type === 'bundle') && <img src={memberDecoration.assetUrl} alt="" aria-hidden="true" />}</span>{recado && <span className="pc-member-preview-recado-bubble pc-recado-bubble">{person.custom_status_emoji && <span className="pc-recado-emoji" aria-hidden="true">{person.custom_status_emoji}</span>}{recado}</span>}</div><h2>{displayName(person)}</h2><p className="pc-member-preview-username"><span>@{person.username || 'usuario'}</span>{person.pronouns && <span className="pc-member-preview-pronouns"><span className="pc-profile-separator">•</span>{person.pronouns}</span>}{person.profile_tag && <span className="pc-member-preview-tag" style={tagStyle(serverTagInfo(person.profile_tag))}><span>{[serverTagInfo(person.profile_tag)?.tag_badge, person.profile_tag].filter(Boolean).join(' ')}</span></span>}</p>
        {person.bio && <div className="pc-member-preview-detail"><span>BIO</span><strong>{person.bio}</strong></div>}
        {activity && <div className="pc-member-preview-detail"><span>ATIVIDADE</span><ActivityCard activity={activity} compact /></div>}
        <div className={`pc-member-preview-actions ${isSelf ? 'is-empty' : ''} ${!isSelf && incomingRequests.has(member.user_id) ? 'has-request' : ''}`} aria-label={`Ações para ${displayName(person)}`}>
          {!isSelf && <button type="button" disabled={unavailable} onClick={onConversation || (() => openDirectConversation(member.user_id))}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 10a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 14.286V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /><path d="M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-1" /></svg><span>Conversar</span></button>}
          {!isSelf && !unavailable && (isFriend ? <button type="button" className="is-friend" onClick={() => void toggleFriendship(member.user_id)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m16.5 16.5 5 5" /><path d="M2 21a8 8 0 0 1 11.531-7.18" /><path d="m21.5 16.5-5 5" /><circle cx="10" cy="8" r="5" /></svg><span>Amigos</span></button> : incomingRequests.has(member.user_id) ? <><button type="button" className="is-accept" onClick={() => void respondFriendRequest(member.user_id, true)}><span>Aceitar</span></button><button type="button" className="is-decline" onClick={() => void respondFriendRequest(member.user_id, false)}><span>Recusar</span></button></> : sentRequests.has(member.user_id) ? <button type="button" className="is-pending" title="Cancelar pedido de amizade" onClick={() => void cancelFriendRequest(member.user_id)}><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-user-round-clock preview-icon" aria-hidden="true"><path d="M17 15.5v1.7l1 .625"/><path d="M2 21a8 8 0 016.898-7.924"/><path d="M8.987 12.897a5 5 0 116.008-4.673"/><circle cx="17" cy="17" r="5"/></svg><span>Pendente</span></button> : <button type="button" onClick={() => void sendFriendRequest(member.user_id)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.453 8.911a9 9 0 00-6.696-5.738" /><path d="M21 22a4 4 0 00-8 0" /><path d="M3 12a4 4 0 017.963-.543" /><path d="M3.889 15.9a9 9 0 005.247 4.632" /><circle cx="17" cy="15" r="3" /><circle cx="7" cy="5" r="3" /></svg><span>Adicionar</span></button>)}
          {!isSelf && <button type="button" disabled={unavailable} className={isBlocked ? 'is-blocked' : ''} onClick={() => void toggleBlock(member.user_id)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M4.929 4.929 19.07 19.071" /></svg><span>{isBlocked ? 'Desbloquear' : 'Bloquear'}</span></button>}
        </div>
        {music && <div className="pc-member-preview-detail pc-profile-music"><span>MÚSICA</span><ProfileMusicPlayer key={`${member.user_id}:${music.provider}:${music.spotifyId || music.videoId}`} music={music} ownerName={displayName(person)} showSpotifyActions={!isSelf} /></div>}
        {!embedded && <div className="pc-member-preview-detail"><span>NO SERVIDOR</span><div className="pc-member-preview-roles">{memberRoleList.map((role) => <span className="pc-member-preview-role" key={role.id}><i style={{ background: role.color || '#99aab5' }} />{role.name}{canManageRoles && !role.fixed && <button type="button" className="pc-member-role-remove" title={`Remover ${role.name}`} aria-label={`Remover ${role.name}`} onClick={() => void changeMemberRole(member.user_id, role.id, true)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg></button>}</span>)}
          {canManageRoles && <button type="button" className={`pc-member-role-add ${memberRoleList.length ? 'is-compact' : ''}`} aria-label="Adicionar cargo" onClick={() => { setRoleMenuFor((current) => current === member.user_id ? null : member.user_id); setRoleSearch('') }}>{memberRoleList.length ? '+' : '+ Adicionar cargo'}</button>}
          {!memberRoleList.length && !canManageRoles && <span className="pc-member-preview-role">Membro</span>}
        </div>{roleMenuFor === member.user_id && <div className="pc-member-role-menu"><SearchBar icon={<Search size={14} />} placeholder="Cargo" value={roleSearch} onValueChange={setRoleSearch} />{availableRoles.length ? <div className="pc-member-role-options">{availableRoles.map((role) => <button type="button" key={role.id} className="pc-member-role-option" onClick={() => void changeMemberRole(member.user_id, role.id, false)}><i style={{ background: role.color || '#99aab5' }} />{role.name}</button>)}</div> : <p className="pc-member-role-empty">Nenhum cargo disponível.</p>}</div>}</div>}
        {person.created_at && <div className="pc-member-preview-detail"><span>MEMBRO DESDE</span><strong>{new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(person.created_at))}</strong></div>}
        {onShowProfile && <button type="button" className="pc-member-preview-show-profile" onClick={onShowProfile}>Ver no Pulse X</button>}
      </div>
      </div>
    </section>
  }
  useRichPresence(user?.id, profile?.status, setProfile, setMembers)
  useEffect(() => {
    if (!profileEditorLoadedRef.current || !profileEditorRef.current?.contentWindow) return
    const editorProfile = profile || (!hasSupabase ? { id: user?.id || 'demo', username: user?.user_metadata?.username || 'usuario', display_name: user?.user_metadata?.display_name || 'Usuário', status: 'online' } : null)
    if (!editorProfile?.id) return
    setProfileEditorReady(false)
    const serverTags = servers.filter((item) => item.tag).map((item) => ({ tag: item.tag, badge: item.tag_badge || '💎', name: item.name }))
    profileEditorRef.current.contentWindow.postMessage({ type: 'polcord-profile-init', profile: { ...editorProfile, activityIcon: activityIcon(editorProfile), serverTags } }, location.origin)
  }, [profile?.id, user?.id, servers])
  useEffect(() => {
    const onReady = event => {
      if (event.origin !== location.origin || event.source !== profileEditorRef.current?.contentWindow || event.data?.type !== 'polcord-profile-ready') return
      if (event.data.accountId !== (profile?.id || (!hasSupabase ? user?.id || 'demo' : null))) return
      setProfileEditorReady(true)
    }
    window.addEventListener('message', onReady)
    return () => window.removeEventListener('message', onReady)
  }, [profile?.id, user?.id])
  useEffect(() => {
    if (!profileEditorOpen && profileEditorReady) profileEditorRef.current?.contentWindow?.postMessage({ type: 'polcord-profile-suspend' }, location.origin)
  }, [profileEditorOpen, profileEditorReady])
  useEffect(() => {
    if (profileEditorReady) profileEditorRef.current?.contentWindow?.postMessage({ type: 'polcord-profile-activity-update', profile: { ...profile, activityIcon: activityIcon(profile) } }, location.origin)
  }, [profileEditorReady, profile?.activity_name, profile?.activity_details, profile?.activity_started_at, profile?.activity_updated_at])
  useEffect(() => { setProfileAppearance(savedAppearance(user?.id)) }, [user?.id])
  useEffect(() => {
    const timer = window.setInterval(() => setRecadoNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const server = servers.find((item) => item.id === serverId)
  const serverTagInfo = (tag) => tag ? servers.find((item) => item.tag === tag) : null
  const channel = channels.find((item) => item.id === channelId)
  useEffect(() => {
    setHideAnnouncementContent(localStorage.getItem(announcementVisibilityKey(user?.id, serverId)) === '1')
  }, [user?.id, serverId])
  const myRole = members.find((item) => item.user_id === user?.id)?.role
  const ownerBypass = isServerOwner(myRole)
  const isServerLeader = ownerBypass || myRole === 'admin' || !hasSupabase
  // Dono ignora cargos por completo: a regra vale antes de qualquer verificação de permissão.
  const myPerms = ownerBypass ? OWNER_PERMISSIONS : isServerLeader ? { administrator: true } : myRolePerms
  const effectivePerms = useMemo(() => resolveChannelPermissions({
    overwrites: channel?.permission_overwrites,
    assignedRoleIds: new Set((memberRolesMap[user?.id] || []).map((item) => item.id)),
    serverRoles,
    basePermissions: myPerms,
    isOwner: ownerBypass,
    memberId: user?.id,
  }), [channel?.permission_overwrites, memberRolesMap, serverRoles, myPerms, ownerBypass, user?.id])
  const can = (key) => hasPermission(channel ? effectivePerms : myPerms, key)
  canManageRef.current = can('manage_channels')
  const canManage = can('manage_guild')
  const canManageRoles = can('manage_roles')
  const roleEditor = { isLeader: isServerLeader, isOwner: ownerBypass, position: myRolePosition, permissions: myPerms }

  useEffect(() => {
    if (!hasSupabase || !user?.id || !serverId) { setMyRolePerms({}); setMyRolePosition(-1); return undefined }
    let active = true
    void Promise.all([
      supabase.from('roles').select('id,permissions,is_everyone,position').eq('server_id', serverId),
      supabase.from('member_roles').select('role_id').eq('server_id', serverId).eq('user_id', user.id),
    ]).then(([rolesResult, assignedResult]) => {
      if (!active) return
      const assigned = new Set((assignedResult.data || []).map((item) => item.role_id))
      const rows = rolesResult.data || []
      const everyone = rows.find((role) => role.is_everyone)
      const base = everyone ? rows : [{ is_everyone: true, permissions: EVERYONE_PERMISSIONS, position: -1 }, ...rows]
      setMyRolePerms(mergeRolePermissions(base, assigned))
      let top = -1
      for (const role of base) if (role.is_everyone || assigned.has(role.id)) top = Math.max(top, role.position || 0)
      setMyRolePosition(top)
    })
    return () => { active = false }
  }, [user?.id, serverId, hasSupabase])

  // Cargos de todos os membros do servidor, para as pílulas do cartão de perfil.
  const refreshMemberRoles = useCallback(async () => {
    if (!supabase || !serverId) { setMemberRolesMap({}); setServerRoles([]); return }
    const [rolesResult, assignmentsResult] = await Promise.all([
      supabase.from('roles').select('id,name,color,position,is_everyone').eq('server_id', serverId),
      supabase.from('member_roles').select('role_id,user_id').eq('server_id', serverId),
    ])
    const roles = rolesResult.data || []
    const byId = Object.fromEntries(roles.map((role) => [role.id, role]))
    const map = {}
    for (const row of assignmentsResult.data || []) {
      const role = byId[row.role_id]
      if (!role || role.is_everyone) continue
      ;(map[row.user_id] ||= []).push(role)
    }
    for (const list of Object.values(map)) list.sort((a, b) => (b.position || 0) - (a.position || 0))
    setServerRoles(roles)
    setMemberRolesMap(map)
  }, [serverId])
  useEffect(() => { void refreshMemberRoles() }, [refreshMemberRoles])
  async function changeMemberRole(userId, roleId, remove) {
    if (!canManageRoles || !serverId || !userId || !roleId) return
    const query = supabase.from('member_roles')
    const { error } = remove
      ? await query.delete().eq('server_id', serverId).eq('user_id', userId).eq('role_id', roleId)
      : await query.insert({ server_id: serverId, user_id: userId, role_id: roleId })
    if (error) return notify(error.message)
    notify(remove ? 'Cargo removido' : 'Cargo adicionado')
    setRoleMenuFor(null)
    setRoleSearch('')
    await refreshMemberRoles()
  }
  const previewMember = visibleMembers.find((item) => item.user_id === memberPreview?.userId)
  function previewPosition(anchor, side) {
    if (!anchor?.isConnected) return null
    const rect = anchor.getBoundingClientRect()
    const width = 300
    const height = Math.min(520, window.innerHeight - 24)
    const left = side === 'left'
      ? Math.max(12, rect.left - width - 10)
      : Math.max(12, Math.min(rect.right + 10, window.innerWidth - width - 12))
    const top = Math.max(12, Math.min(rect.top, window.innerHeight - height - 12))
    return { left, top }
  }
  useEffect(() => {
    if (!memberPreview) return undefined
    const reposition = () => {
      const position = previewPosition(memberPreviewAnchorRef.current, memberPreview.side)
      if (position) setMemberPreview((current) => current ? { ...current, ...position } : current)
    }
    window.addEventListener('resize', reposition)
    return () => window.removeEventListener('resize', reposition)
  }, [memberPreview?.userId, memberPreview?.side])
  function toggleMemberPreview(event, userId, side = 'right') {
    event.stopPropagation()
    if (memberPreview?.userId === userId) {
      setMemberPreview(null)
      return
    }
    memberPreviewAnchorRef.current = event.currentTarget
    setMemberPreview({ userId, side, fromMembers: side === 'left', ...previewPosition(event.currentTarget, side) })
    setProfileOpen(false)
    setStatusMenuOpen(false)
  }
  const call = useVoiceCall(supabase, user, (error) => setNotice(error))
  useEffect(() => { setSoundboardOpen(false) }, [serverId, call.joined])
  useEffect(() => {
    const refresh = () => setSettingsVersion((version) => version + 1)
    window.addEventListener('polcord-settings-change', refresh)
    return () => window.removeEventListener('polcord-settings-change', refresh)
  }, [])
  useEffect(() => {
    const shortcut = (event) => {
      if (event.key === 'Escape') {
        setDialog(null)
        setProfileEditorOpen(false)
        setRecadoOpen(false)
        setProfileOpen(false)
        setStatusMenuOpen(false)
        setServerMenu(false)
        setContext(null)
        setMemberPreview(null)
        setSoundboardOpen(false)
        return
      }
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.key === ',') { event.preventDefault(); setDialog({ kind: 'settings' }); return }
      if (!event.shiftKey) return
      if (event.key.toLowerCase() === 'm') { event.preventDefault(); call.toggleMute() }
      if (event.key.toLowerCase() === 'd') { event.preventDefault(); call.toggleDeafen() }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [call.toggleMute, call.toggleDeafen])
  const canModerateVoiceUser = (targetId) => !!targetId && targetId !== user?.id && (rolePower[myRole] || 0) > (rolePower[members.find((member) => member.user_id === targetId)?.role] || 1)
  function openCallModerationMenu(event, targetId, targetChannel) {
    if (!canModerateVoiceUser(targetId) || targetChannel !== call.channelId) return
    event.preventDefault()
    event.stopPropagation()
    setCallModerationMenu({ targetId, targetChannel, x: Math.min(event.clientX, innerWidth - 230), y: Math.min(event.clientY, innerHeight - 60) })
  }

  const notify = useCallback((message) => {
    setNotice(message)
    if (message) window.setTimeout(() => setNotice((current) => current === message ? '' : current), 6000)
  }, [])
  function requireBackend() {
    if (hasSupabase) return true
    notify('Prévia visual: conecte um projeto Supabase para salvar alterações.')
    return false
  }
  function applyStoreDecoration(product) {
    const decoration = cleanAppearance({ decoration: product }).decoration
    if (!decoration || !profile?.id) return
    setProfileAppearance((current) => {
      const next = cleanAppearance({ ...current, decoration })
      localStorage.setItem(`polcord.profile-editor.${profile.id}`, JSON.stringify(next))
      return next
    })
  }
  async function activateMembership(planId) {
    if (!supabase || !user?.id) {
      notify('Faça login para adquirir um plano.')
      return false
    }
    if (!['plus', 'pro'].includes(planId)) {
      notify('Plano inválido.')
      return false
    }
    const rpcResult = await supabase.rpc('activate_membership', { p_plan: planId })
    let activationData = rpcResult.data
    if (rpcResult.error) {
      const fallbackChanges = { membership_plan: planId, membership_activated_at: new Date().toISOString() }
      const fallbackResult = await supabase.from('profiles').update(fallbackChanges).eq('id', user.id).select('membership_plan,membership_activated_at').single()
      if (fallbackResult.error) {
        notify(rpcResult.error.message?.includes('activate_membership') ? 'Aplique a migração de membership no Supabase antes de adquirir o VIP.' : rpcResult.error.message)
        return false
      }
      activationData = fallbackResult.data
    }
    const activated = Array.isArray(activationData) ? activationData[0] : activationData
    const changes = {
      membership_plan: activated?.membership_plan || planId,
      membership_activated_at: activated?.membership_activated_at || new Date().toISOString(),
    }
    setProfile((current) => ({ ...current, ...changes }))
    setMembers((current) => current.map((member) => member.user_id === user.id ? { ...member, profiles: { ...member.profiles, ...changes } } : member))
    setMessages((current) => current.map((message) => message.author_id === user.id ? { ...message, profiles: { ...message.profiles, ...changes } } : message))
    return true
  }

  useEffect(() => {
    if (!profileEditorOpen) return
    const onMessage = async (event) => {
      if (event.origin !== location.origin || event.source !== profileEditorRef.current?.contentWindow) return
      if (event.data?.type === 'polcord-profile-close') { setProfileEditorOpen(false); return }
      if (event.data?.type === 'polcord-profile-avatar-upload') {
        if (event.data.file instanceof File) await uploadAvatar(event.data.file)
        return
      }
      if (event.data?.type === 'polcord-profile-banner-upload') {
        if (event.data.file instanceof File) await uploadBanner(event.data.file)
        return
      }
      if (event.data?.type === 'polcord-profile-avatar-remove') { await removeProfileImage('avatar'); return }
      if (event.data?.type === 'polcord-profile-banner-remove') { await removeProfileImage('banner'); return }
      if (event.data?.type === 'polcord-profile-appearance-update') {
        const appearance = cleanAppearance({ ...profileAppearance, ...event.data.appearance })
        const changes = { pronouns: appearance.pronouns || null, profile_tag: appearance.region || null, bio: appearance.bio || null }
        setProfileAppearance(appearance)
        if (supabase && user?.id) {
          const { error } = await supabase.from('profiles').update(changes).eq('id', user.id)
          if (error) { notify(error.message); return }
        }
        setProfile(current => ({ ...current, ...changes }))
        setMembers(current => current.map(member => member.user_id === user?.id ? { ...member, profiles: { ...member.profiles, ...changes } } : member))
        setMessages(current => current.map(message => message.author_id === user?.id ? { ...message, profiles: { ...message.profiles, ...changes } } : message))
        return
      }
      if (event.data?.type === 'polcord-profile-music-update') {
        const music = cleanAppearance({ music: event.data.music }).music
        if (!user?.id) return
        const changes = { music_provider: music?.provider || 'youtube', music_video_id: music?.provider === 'youtube' ? music.videoId : null, music_spotify_id: music?.provider === 'spotify' ? music.spotifyId : null, music_title: music?.title || null, music_channel: music?.channel || null, music_image_url: music?.provider === 'spotify' ? music.imageUrl || null : null, music_external_url: music?.provider === 'spotify' ? music.externalUrl || null : null,
          music_clip_seconds: music?.clipSeconds || 30, music_start_seconds: music?.startSeconds || 0, music_duration_seconds: music?.durationSeconds || null, music_lyrics_override: music?.lyricsOverride || null }
        if (supabase) {
          const { error } = await supabase.from('profiles').update(changes).eq('id', user.id)
          if (error) {
            if (music?.provider === 'spotify') { notify('Aplique a migração do Spotify no Supabase antes de salvar.'); return }
            const { error: legacyError } = await supabase.from('profiles').update({ music_video_id: changes.music_video_id, music_title: changes.music_title, music_channel: changes.music_channel }).eq('id', user.id)
            if (legacyError) { notify(legacyError.message); return }
            notify('Trecho salvo neste aparelho. A sincronização completa aguarda a migração do Supabase.')
          }
        }
        setProfile(current => ({ ...current, ...changes }))
        setMembers(current => current.map(member => member.user_id === user.id ? { ...member, profiles: { ...member.profiles, ...changes } } : member))
        return
      }
      if (event.data?.type === 'polcord-profile-recado-update') {
        await saveRecado({ text: String(event.data.text || '').slice(0, 128), emoji: profile?.custom_status_emoji || '', duration: 'day' })
        return
      }
      if (event.data?.type !== 'polcord-profile-update' || !user?.id) return
      const incoming = event.data.profile || {}
      const display_name = typeof incoming.name === 'string' ? incoming.name.trim().slice(0, 40) : ''
      const username = typeof incoming.username === 'string' ? incoming.username.trim().slice(0, 40) : ''
      const status = incoming.status
      if (!display_name || !username || !['online', 'idle', 'dnd', 'invisible'].includes(status)) return
      const changes = { display_name, username, status }
      if (supabase) {
        const { error } = await supabase.from('profiles').update(changes).eq('id', user.id)
        if (error) { notify(error.message); return }
      }
      setProfile((current) => ({ ...current, ...changes }))
      setMembers((current) => current.map((member) => member.user_id === user.id ? { ...member, profiles: { ...member.profiles, ...changes } } : member))
      setMessages((current) => current.map((message) => message.author_id === user.id ? { ...message, profiles: { ...message.profiles, ...changes } } : message))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [profileEditorOpen, user?.id, notify])

  useEffect(() => {
    if (serversLoaded && !serverId && !homeOpen) setHomeOpen(true)
  }, [serversLoaded, serverId, homeOpen])
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setBetaUser(data.session?.user?.user_metadata?.is_beta ? data.session.user : null)
      setAuthReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      setBetaUser(next?.user?.user_metadata?.is_beta ? next.user : null)
      if (next) setKnownAccounts(rememberAccount(next))
    })
    return () => data.subscription.unsubscribe()
  }, [supabase])
  useEffect(() => {
    if (!session?.user?.id) return
    const touch = () => { if (document.visibilityState === 'visible') void registerCurrentDevice(session.user.id) }
    void registerCurrentDevice(session.user.id, true)
    const timer = window.setInterval(touch, 5 * 60_000)
    document.addEventListener('visibilitychange', touch)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', touch) }
  }, [session?.user?.id])
  useEffect(() => {
    if (session?.user?.id === profile?.id) setKnownAccounts(rememberAccount(session, profile))
  }, [session?.user?.id, profile?.id, profile?.display_name, profile?.username, profile?.avatar_url])

  const loadServers = useCallback(async () => {
    if (!supabase || !user) return
    const [{ data, error }, profileResult, colorsResult] = await Promise.all([
      supabase.from('servers').select('id,name,icon_url,owner_id,created_at,icon_color,description,features,games,private_profile,tag,tag_badge,tag_color').order('created_at'),
      supabase.from('profiles').select('*').eq('id', user.id).single(),
      supabase.from('servers').select('id,icon_color'),
    ])
    if (error) return notify(error.message)
    const savedColors = readServerColors()
    const databaseColors = Object.fromEntries((colorsResult.data || []).map((item) => [item.id, item.icon_color]))
    const serverRows = (data || []).map((item) => ({ ...item, icon_color: validServerColor(databaseColors[item.id] || savedColors[item.id]) }))
    setServers(serverRows)
    setProfile(profileResult.data)
    if (profileResult.data?.is_unavailable) {
      // Conta excluída: o perfil ficou indisponível, então a sessão atual é encerrada.
      try { localStorage.removeItem(`polcord.profile-editor.${user.id}`) } catch { /* storage indisponível */ }
      setSession(null); setProfile(null); setServers([]); setCategories([]); setChannels([]); setMembers([]); setMessages([])
      return
    }
    setRecadoEnabled(!!profileResult.data && Object.prototype.hasOwnProperty.call(profileResult.data, 'custom_status'))
    // Contas novas não entram automaticamente em nenhum servidor.
    setServerId((current) => serverRows.some((item) => item.id === current) ? current : null)
    setServersLoaded(true)
    // Conta recém-criada (inclusive quando o e-mail exigiu confirmação e o usuário entrou depois).
    const onboardingDone = localStorage.getItem(`visionx.onboarding.done.${user.id}`) === '1'
    const createdAt = profileResult.data?.created_at ? new Date(profileResult.data.created_at).getTime() : 0
    if (!onboardingDone && !serverRows.length && createdAt && Date.now() - createdAt < 24 * 60 * 60 * 1000) setOnboarding(true)
  }, [user?.id, notify])
  useEffect(() => { if (user) loadServers() }, [user?.id, loadServers])

  const loadServer = useCallback(async (id) => {
    if (!supabase || !id) return
    const [cat, chan, mem] = await Promise.all([
      supabase.from('categories').select('*').eq('server_id', id).order('position'),
      supabase.from('channels').select('*').eq('server_id', id).order('position'),
      supabase.from('server_members').select('user_id,role,profiles(*)').eq('server_id', id),
    ])
    if (cat.error || chan.error || mem.error) return notify(cat.error?.message || chan.error?.message || mem.error?.message)
    setCategories(cat.data || [])
    setChannels(chan.data || [])
    setMembers(mem.data || [])
    setChannelId((current) => chan.data.some((item) => item.id === current) ? current : chan.data.find((item) => item.type === 'text')?.id || chan.data[0]?.id || null)
  }, [notify])
  useEffect(() => { loadServer(serverId) }, [serverId, loadServer])

  useEffect(() => {
    if (!supabase || !messages.length) return undefined
    let active = true
    const codes = [...new Set(messages.map((item) => inviteCodeFromText(item.content)).filter(Boolean))]
    if (!codes.length) return undefined
    void fetchInvitePreviewsCached(supabase, codes).then((previews) => {
      if (!active) return
      setInvitePreviews((current) => ({ ...current, ...previews }))
    })
    return () => { active = false }
  }, [messages])

  useEffect(() => {
    if (!supabase || !serverId) return
    const channel = supabase.channel(`profiles:${serverId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, ({ new: updated }) => {
        if (updated.id === user?.id) setProfile((current) => ({ ...current, ...updated }))
        if (updated.is_unavailable) setMembers((current) => removeServerMember(current, updated.id))
        else setMembers((current) => current.map((member) => member.user_id === updated.id ? { ...member, profiles: { ...member.profiles, ...updated } } : member))
        setMessages((current) => current.map((message) => message.author_id === updated.id ? { ...message, profiles: { ...message.profiles, ...updated } } : message))
      }).subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [serverId, user?.id])

  // Reusa o canal já inscrito (ou cria um e mantém em cache) para avisar entradas/saídas na hora.
  const notifyServerMembersChanged = useCallback(async (targetServerId, payload) => {
    if (!supabase || !targetServerId) return
    let channel = null
    const cached = membersChannelRef.current
    if (cached?.serverId === targetServerId && cached.channel?.state === 'joined') channel = cached.channel
    if (!channel) {
      channel = supabase.channel(`server-members:${targetServerId}`)
      await new Promise((resolve) => {
        const timer = window.setTimeout(resolve, 900)
        channel.subscribe((status) => {
          if (status === 'SUBSCRIBED' || ['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) {
            window.clearTimeout(timer)
            resolve()
          }
        })
      })
      membersChannelRef.current = { serverId: targetServerId, channel }
    }
    try { await channel.send({ type: 'broadcast', event: 'members-changed', payload }) } catch { /* fallback pelo realtime do banco */ }
  }, [])

  useEffect(() => {
    if (!supabase || !serverId) return undefined
    let active = true
    let eventVersion = 0
    let pendingSync = false
    const refreshMembers = async () => {
      if (!active || pendingSync) return
      pendingSync = true
      const startedAtVersion = eventVersion
      try {
        const { data, error } = await supabase.from('server_members').select('user_id,role,profiles(*)').eq('server_id', serverId)
        if (!active || error || startedAtVersion !== eventVersion) return
        setMembers(data || [])
      } finally {
        pendingSync = false
      }
    }
    const channel = supabase.channel(`server-members:${serverId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'server_members', filter: `server_id=eq.${serverId}` }, async ({ eventType, new: row, old }) => {
        const userId = row?.user_id || old?.user_id
        if (!userId || !active) return
        eventVersion += 1
        if (eventType === 'DELETE') {
          setMembers((current) => removeServerMember(current, userId))
          setMemberRolesMap((current) => { const next = { ...current }; delete next[userId]; return next })
          return
        }
        if (eventType === 'INSERT') {
          const insertVersion = eventVersion
          const { data: people } = await fetchProfilesCached(supabase, [userId])
          const person = people?.[0]
          if (!active || insertVersion !== eventVersion) return
          setMembers((current) => upsertServerMember(current, { ...row, profiles: person || {} }))
          return
        }
        setMembers((current) => upsertServerMember(current, row))
      })
      .on('broadcast', { event: 'members-changed' }, ({ payload }) => {
        if (!active || !payload) return
        eventVersion += 1
        if (payload.action === 'leave' && payload.userId) {
          setMembers((current) => removeServerMember(current, payload.userId))
          setMemberRolesMap((current) => { const next = { ...current }; delete next[payload.userId]; return next })
          return
        }
        if (payload.action === 'join' && payload.userId && payload.profile) {
          setMembers((current) => upsertServerMember(current, { server_id: serverId, user_id: payload.userId, role: payload.role || 'member', profiles: payload.profile }))
        }
        void refreshMembers()
      })
      .subscribe((status) => { if (status === 'SUBSCRIBED') { membersChannelRef.current = { serverId, channel }; void refreshMembers() } })
    const onVisible = () => { if (document.visibilityState === 'visible') void refreshMembers() }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    const refreshTimer = window.setInterval(() => { if (document.visibilityState === 'visible') void refreshMembers() }, 2_000)
    return () => {
      active = false
      window.clearInterval(refreshTimer)
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
      if (membersChannelRef.current?.channel === channel) membersChannelRef.current = null
      void supabase.removeChannel(channel)
    }
  }, [serverId])

  useEffect(() => {
    const voiceChannelIds = channels.filter(isCallChannel).map((item) => item.id)
    if (!supabase || !serverId || !voiceChannelIds.length) { setVoicePeers([]); setVoiceModeration({}); return }
    let active = true
    let eventVersion = 0
    let moderationVersion = 0
    const loadVoicePeers = async () => {
      const startedAtVersion = eventVersion
      const { data, error } = await supabase.from('call_peers')
        .select('channel_id,user_id,joined_at,heartbeat_at,mic_muted,deafened,sharing_screen,profiles(id,username,display_name,avatar_url)').in('channel_id', voiceChannelIds)
      if (!active) return
      if (error) return notify(error.message)
      if (startedAtVersion !== eventVersion) return
      const cutoff = Date.now() - 35_000
      setVoicePeers((data || []).filter((peer) => new Date(peer.heartbeat_at).getTime() > cutoff))
    }
    const loadVoiceModeration = async () => {
      const startedAtVersion = moderationVersion
      const { data, error } = await supabase.from('call_moderation').select('channel_id,user_id').in('channel_id', voiceChannelIds)
      if (!active || error || startedAtVersion !== moderationVersion) return
      setVoiceModeration(Object.fromEntries((data || []).map((row) => [`${row.channel_id}:${row.user_id}`, true])))
    }
    const realtime = supabase.channel(`voice-participants:${serverId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'call_peers' }, ({ eventType, new: row, old }) => {
        const changed = row?.channel_id ? row : old
        if (!voiceChannelIds.includes(changed?.channel_id) || !changed.user_id) return
        eventVersion += 1
        setVoicePeers((current) => {
          const kept = current.filter((peer) => peer.channel_id !== changed.channel_id || peer.user_id !== changed.user_id)
          return eventType === 'DELETE' ? kept : [...kept, { ...current.find((peer) => peer.channel_id === changed.channel_id && peer.user_id === changed.user_id), ...row }]
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'call_moderation' }, ({ eventType, new: row, old }) => {
        const changed = row?.channel_id ? row : old
        if (!voiceChannelIds.includes(changed?.channel_id) || !changed.user_id) return
        moderationVersion += 1
        setVoiceModeration((current) => ({ ...current, [`${changed.channel_id}:${changed.user_id}`]: eventType !== 'DELETE' }))
      }).subscribe((status) => { if (status === 'SUBSCRIBED') { void loadVoicePeers(); void loadVoiceModeration() } })
    const refresh = window.setInterval(() => { void loadVoicePeers(); void loadVoiceModeration() }, 5_000)
    return () => { active = false; clearInterval(refresh); void supabase.removeChannel(realtime) }
  }, [serverId, channels, notify])

  const loadMessages = useCallback(async (id) => {
    if (!supabase || !id) return
    const version = ++messageLoadVersionRef.current
    const { data, error } = await supabase.from('messages')
      .select('id,channel_id,author_id,content,kind,attachment_path,attachment_name,attachment_kind,attachment_mime,attachment_size,created_at,edited_at,profiles:profiles!messages_author_id_fkey(*)')
      .eq('channel_id', id).order('created_at', { ascending: false }).limit(50)
    if (error) return notify(error.message)
    const rows = (data || []).reverse()
    const messageIds = rows.map((item) => item.id)
    const pollIds = rows.filter((item) => item.kind === 'poll').map((item) => item.id)
    const [optionsResult, votesResult, reactionsResult] = await Promise.all([
      pollIds.length ? supabase.from('message_poll_options').select('id,message_id,label,position').in('message_id', pollIds).order('position') : Promise.resolve({ data: [] }),
      pollIds.length ? supabase.from('message_poll_votes').select('message_id,user_id,option_id').in('message_id', pollIds) : Promise.resolve({ data: [] }),
      messageIds.length ? supabase.from('message_reactions').select('message_id,user_id,emoji').in('message_id', messageIds) : Promise.resolve({ data: [] }),
    ])
    if (optionsResult.error || votesResult.error || reactionsResult.error) return notify(optionsResult.error?.message || votesResult.error?.message || reactionsResult.error?.message)
    const enriched = await Promise.all(rows.map(async (item) => {
      const pollOptions = (optionsResult.data || []).filter((option) => option.message_id === item.id)
      const pollVotes = (votesResult.data || []).filter((vote) => vote.message_id === item.id)
      const reactions = (reactionsResult.data || []).filter((reaction) => reaction.message_id === item.id)
      if (!item.attachment_path) return { ...item, pollOptions, pollVotes, reactions }
      const attachmentUrl = await createSignedUrlCached(supabase, 'chat-attachments', item.attachment_path, 1800)
      return { ...item, pollOptions, pollVotes, reactions, attachmentUrl }
    }))
    if (version === messageLoadVersionRef.current) {
      setMessages(enriched)
      const pinsResult = await supabase.from('message_pins').select('message_id').eq('channel_id', id).order('created_at', { ascending: false })
      if (!pinsResult.error) setPinnedMessageIds((pinsResult.data || []).map((pin) => pin.message_id))
    }
  }, [notify])
  useEffect(() => {
    if (!supabase) { setMessages(demoMessages.filter((item) => item.channel_id === channelId)); setPinnedMessageIds([]); return }
    if (!channelId) return
    setMessages([])
    setPinnedMessageIds([])
    setPinnedPanelOpen(false)
    loadMessages(channelId)
    const subscription = supabase.channel(`messages:${channelId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `channel_id=eq.${channelId}` }, ({ eventType, new: row }) => {
        void loadMessages(channelId)
        if (eventType !== 'INSERT' || row?.author_id === user?.id) return
        const settings = readSettings()
        const mentioned = row?.content?.includes(`@${profile?.username}`)
        if (!allowsAlert(user?.id, row.channel_id, settings, mentioned, serverId)) return
        if (settings.sounds !== false && settings.eventSounds?.[mentioned ? 'mention' : 'message'] !== false) playSettingsSound(settings.sound, settings.soundVolume)
        if (document.hidden && settings.systemNotifications && window.Notification?.permission === 'granted') new Notification('Nova mensagem no Vision X', { body: (row?.content || 'Nova mensagem').slice(0, 120) })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_poll_options' }, () => loadMessages(channelId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_poll_votes' }, () => loadMessages(channelId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, () => loadMessages(channelId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_pins', filter: `channel_id=eq.${channelId}` }, () => loadMessages(channelId))
      .subscribe()
    const refreshLinks = window.setInterval(() => loadMessages(channelId), 20 * 60 * 1000)
    return () => { window.clearInterval(refreshLinks); void supabase.removeChannel(subscription) }
  }, [channelId, loadMessages, user?.id, profile?.username])
  useEffect(() => {
    if (!supabase || !serverId || !channels.length) return
    const subscription = supabase.channel(`alerts:${serverId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: row }) => {
        if (row.author_id === user?.id || row.channel_id === channelId) return
        const target = channels.find((item) => item.id === row.channel_id)
        if (!target) return
        const settings = readSettings()
        const mentioned = row.content?.includes(`@${profile?.username}`)
        if (!allowsAlert(user?.id, row.channel_id, settings, mentioned)) return
        if (settings.inAppAlerts !== false) notify(`Nova mensagem em #${target.name}`)
        if (settings.sounds !== false && settings.eventSounds?.[mentioned ? 'mention' : 'message'] !== false) playSettingsSound(settings.sound, settings.soundVolume)
        if (document.hidden && settings.systemNotifications && window.Notification?.permission === 'granted') new Notification(`Mensagem em #${target.name}`, { body: (row.content || 'Nova mensagem').slice(0, 120) })
      }).subscribe()
    return () => { void supabase.removeChannel(subscription) }
  }, [serverId, channels, channelId, user?.id, profile?.username, notify])
  useEffect(() => { messageEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [messages.length, channelId])
  useEffect(() => {
    if (hasSupabase && serverId && channelId && !location.pathname.startsWith('/invite/')) {
      history.replaceState(null, '', `/server/${serverId}/channel/${channelId}`)
    }
  }, [serverId, channelId])

  const canViewChannels = can('view_channels')
  const groups = useMemo(() => {
    if (!canViewChannels) return []
    const sorted = [...channels].sort((a, b) => a.position - b.position)
    const result = []
    for (const type of ['text', 'voice']) {
      const items = sorted.filter((item) => !item.category_id && (type === 'voice' ? isCallChannel(item) : item.type === type))
      if (items.length) result.push({ id: type, name: type === 'text' ? 'Canais de texto' : 'Canais de voz', items })
    }
    for (const category of categories) {
      const items = sorted.filter((item) => item.category_id === category.id)
      result.push({ id: category.id, name: category.name, items })
    }
    return result
  }, [channels, categories, canViewChannels])

  async function reorderChannel(dragId, targetGroupId, targetItemId, after) {
    if (!dragId || !requireBackend() || !can('manage_channels')) return
    const ordered = groups.flatMap((group) => group.items.map((item) => item.id))
    const from = ordered.indexOf(dragId)
    if (from < 0) return
    ordered.splice(from, 1)
    let insertAt
    if (targetItemId && ordered.includes(targetItemId)) insertAt = ordered.indexOf(targetItemId) + (after ? 1 : 0)
    else {
      const group = groups.find((item) => item.id === targetGroupId)
      const lastId = [...(group?.items || [])].reverse().find((item) => item.id !== dragId && ordered.includes(item.id))?.id
      insertAt = lastId ? ordered.indexOf(lastId) + 1 : ordered.length
    }
    ordered.splice(insertAt, 0, dragId)

    const dragged = channels.find((item) => item.id === dragId)
    if (isCinemaChannel(dragged) && targetGroupId === 'text') return notify('O canal Modo Cinema não pode ser movido para texto.')
    const realCategory = categories.some((category) => category.id === targetGroupId)
    const nextCategoryId = realCategory ? targetGroupId : null
    const nextType = targetGroupId === 'text' ? 'text' : targetGroupId === 'voice' ? 'voice' : dragged.type
    const updates = ordered.map((id, index) => ({
      id,
      position: index,
      category_id: id === dragId ? nextCategoryId : channels.find((item) => item.id === id)?.category_id ?? null,
      type: id === dragId ? nextType : channels.find((item) => item.id === id)?.type ?? 'text',
    }))
    setChannels((current) => current.map((item) => {
      const next = updates.find((update) => update.id === item.id)
      return next ? { ...item, position: next.position, category_id: next.category_id, type: next.type } : item
    }))
    const results = await Promise.all(updates.map((update) => supabase.from('channels')
      .update({ position: update.position, category_id: update.category_id, type: update.type })
      .eq('id', update.id)))
    if (results.some((result) => result.error)) {
      notify('Não foi possível salvar a nova ordem dos canais.')
      await loadServer(serverId)
      return
    }
    notify('Canal movido.')
  }

  function channelPointerDown(event, item) {
    if (!canManageRef.current || event.button !== 0) return
    const ref = { dragId: item.id, startX: event.clientX, startY: event.clientY, active: false }
    ref.timer = setTimeout(() => {
      if (ref.active) return
      ref.active = true
      channelDragRef.current = ref
      setChannelDragId(item.id)
    }, 220)
    channelDragRef.current = ref
  }
  function channelPointerMove(event) {
    const ref = channelDragRef.current
    if (!ref || ref.active) return
    if (Math.hypot(event.clientX - ref.startX, event.clientY - ref.startY) < 8) return
    clearTimeout(ref.timer)
    ref.active = true
    setChannelDragId(ref.dragId)
  }
  const reorderChannelRef = useRef(null)
  reorderChannelRef.current = reorderChannel
  useEffect(() => {
    const move = (event) => {
      channelPointerMove(event)
      if (!channelDragRef.current?.active) return
      const element = document.elementFromPoint(event.clientX, event.clientY)
      const row = element?.closest?.('[data-channel-id]')
      const group = element?.closest?.('[data-group-id]')
      const next = row && group
        ? { groupId: group.getAttribute('data-group-id'), itemId: row.getAttribute('data-channel-id'), after: event.clientY > row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2 }
        : group ? { groupId: group.getAttribute('data-group-id'), itemId: null, after: false } : null
      if (!next) return
      channelDropRef.current = next
      setChannelDrop((current) => current?.groupId === next.groupId && current?.itemId === next.itemId && current?.after === next.after ? current : next)
    }
    const up = async () => {
      const ref = channelDragRef.current
      const target = channelDropRef.current
      if (ref?.timer) clearTimeout(ref.timer)
      channelDragRef.current = null
      channelDropRef.current = null
      setChannelDragId(null)
      setChannelDrop(null)
      if (!ref?.active || !target) return
      justReorderedRef.current = true
      setTimeout(() => { justReorderedRef.current = false }, 50)
      await reorderChannelRef.current?.(ref.dragId, target.groupId, target.itemId, target.after)
    }
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', up)
    document.addEventListener('pointercancel', up)
    return () => {
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', up)
      document.removeEventListener('pointercancel', up)
    }
  }, [])

  const filteredMessages = useMemo(() => search.trim()
    ? messages.filter((item) => item.content.toLowerCase().includes(search.toLowerCase()))
    : messages, [messages, search])
  const [recentEmojis, setRecentEmojis] = useState(readRecentEmojis)
  const [expressionPicker, setExpressionPicker] = useState(null)
  const [messageMenu, setMessageMenu] = useState(null)
  const messageMenuRef = useRef(null)
  const messagePressTimerRef = useRef(null)
  const messageSheetDragRef = useRef(null)
  const quickReactions = useMemo(() => quickReactionEmojis(messages, 4, recentEmojis), [messages, recentEmojis])
  const voiceParticipants = useMemo(() => {
    const grouped = {}
    for (const peer of voicePeers) {
      if (peer.user_id === user?.id && (!call.joined || call.channelId !== peer.channel_id)) continue
      const participants = (grouped[peer.channel_id] ||= [])
      participants.push(peer)
    }
    if (call.joined && call.channelId && user?.id) {
      const current = grouped[call.channelId] ||= []
      if (!current.some((peer) => peer.user_id === user.id)) current.push({ user_id: user.id, profiles: profile })
    }
    for (const [id, participants] of Object.entries(grouped)) grouped[id] = sortCallParticipants(participants)
    return grouped
  }, [voicePeers, call.joined, call.channelId, user?.id, profile])

  async function submitMessage(event) {
    event?.preventDefault()
    if (!can('send_messages')) return notify('Você não tem permissão para enviar mensagens neste servidor.')
    if (sendingMessage || (!draft.trim() && !selectedAttachment) || !channel || channel.type !== 'text' || !user || !requireBackend()) return
    setSendingMessage(true)
    let uploadedPath = null
    let messageSaved = false
    try {
      const content = draft.trim() || (selectedAttachment?.kind === 'photo' ? 'Foto' : selectedAttachment?.file.name.slice(0, 255))
      if (!can('mention_everyone') && /@(everyone|here)\b/i.test(content)) return notify('Você não tem permissão para mencionar @everyone ou @here neste servidor.')
      const row = { channel_id: channel.id, author_id: user.id, content }
      if (selectedAttachment) {
        const { file, kind } = selectedAttachment
        const extension = file.name.split('.').pop()?.toLowerCase()
        const allowed = kind === 'photo' ? photoExtensions : documentExtensions
        if (!allowed.has(extension) || file.size < 1 || file.size > 10 * 1024 * 1024) {
          notify('Escolha um arquivo válido de até 10 MB.'); return
        }
        uploadedPath = `${channel.id}/${user.id}/${crypto.randomUUID()}.${extension}`
        const mime = attachmentMimeByExtension[extension]
        const { error: uploadError } = await supabase.storage.from('chat-attachments').upload(uploadedPath, file, { contentType: mime, upsert: false })
        if (uploadError) { notify(uploadError.message); return }
        Object.assign(row, { attachment_path: uploadedPath, attachment_name: file.name.slice(0, 255), attachment_kind: kind, attachment_mime: mime, attachment_size: file.size })
      }
      const { error } = await supabase.from('messages').insert(row)
      if (error) {
        if (uploadedPath) await supabase.storage.from('chat-attachments').remove([uploadedPath])
        notify(error.message); return
      }
      messageSaved = true
      setDraft('')
      setSelectedAttachment(null)
      await loadMessages(channel.id)
    } catch (error) {
      if (uploadedPath && !messageSaved) await supabase.storage.from('chat-attachments').remove([uploadedPath])
      notify(error.message || 'Não foi possível enviar a mensagem.')
    }
    finally { setSendingMessage(false) }
  }
  async function submitVoiceMessage(event) {
    event?.preventDefault()
    const content = voiceDraft.trim()
    if (!content || voiceSending || !channel || !user || !requireBackend()) return
    setVoiceSending(true)
    const { error } = await supabase.from('messages').insert({ channel_id: channel.id, author_id: user.id, content })
    if (error) notify(error.message)
    else { setVoiceDraft(''); await loadMessages(channel.id) }
    setVoiceSending(false)
  }
  async function toggleMessageReaction(item, emoji) {
    if (!user || !requireBackend()) return
    if (!can('add_reactions')) return notify('Você não tem permissão para adicionar reações neste servidor.')
    const active = item.reactions?.some((reaction) => reaction.user_id === user.id && reaction.emoji === emoji)
    const query = supabase.from('message_reactions')
    const { error } = active
      ? await query.delete().eq('message_id', item.id).eq('user_id', user.id).eq('emoji', emoji)
      : await query.insert({ message_id: item.id, user_id: user.id, emoji })
    if (error) notify(error.message)
    else { if (!active) { rememberEmoji(emoji); setRecentEmojis(readRecentEmojis()) } await loadMessages(channelId) }
  }
  async function editMessage(item) {
    if (!requireBackend()) return
    const content = window.prompt('Editar mensagem', item.content)?.trim()
    if (!content || content === item.content || content.length > 4000) return
    const { error } = await supabase.from('messages').update({ content }).eq('id', item.id).eq('author_id', user.id)
    if (error) notify(error.message)
    else await loadMessages(channelId)
  }
  function markMessageUnread(item) {
    if (!item?.channel_id) return
    setUnread((current) => ({ ...current, [item.channel_id]: true }))
    notify('Canal marcado como não lido')
  }
  function showMessageReactions(item) {
    const summary = groupMessageReactions(item.reactions).map((reaction) => `${reaction.emoji} ${reaction.users.length}`).join(' · ')
    if (summary) notify(summary)
  }
  async function removeMessageReactions(item, all = false) {
    if (!requireBackend()) return
    if (!all && !user?.id) return
    const query = supabase.from('message_reactions').delete().eq('message_id', item.id)
    const result = all ? await query : await query.eq('user_id', user.id)
    if (result.error) notify(result.error.message)
    else await loadMessages(channelId)
  }
  async function copyMessageLink(item) {
    const link = `${location.origin}/server/${serverId}/channel/${channelId}#message-${item.id}`
    try { await navigator.clipboard?.writeText(link); notify('Link da mensagem copiado') } catch { notify('Não foi possível copiar o link') }
  }
  function forwardMessage(item) {
    const author = displayName(item.profiles)
    const text = String(item.content || item.attachment_name || 'Mensagem com anexo').trim()
    setDraft((value) => `${value}${value ? '\n' : ''}> Encaminhado de ${author}:\n> ${text}\n`)
    requestAnimationFrame(() => composerInputRef.current?.focus())
  }
  function replyToMessage(item) {
    const excerpt = item.content.replace(/\s+/g, ' ').slice(0, 100)
    const mention = item.profiles?.username || displayName(item.profiles)
    setDraft((value) => `${value}${value ? '\n' : ''}> ${excerpt}\n@${mention} `)
    requestAnimationFrame(() => composerInputRef.current?.focus())
  }
  function openMessageMenu(event, item) {
    event.preventDefault()
    event.stopPropagation()
    const rect = event.currentTarget?.getBoundingClientRect?.()
    const x = rect ? Math.max(8, Math.min(rect.right - 248, window.innerWidth - 256)) : Math.max(8, Math.min(event.clientX, window.innerWidth - 256))
    const menuHeight = Math.min(660, window.innerHeight - 16)
    const anchorTop = rect ? rect.top : event.clientY
    const anchorBottom = rect ? rect.bottom : event.clientY
    const above = anchorTop >= menuHeight + 8
    const y = above ? anchorTop - 8 : Math.min(anchorBottom + 8, window.innerHeight - 8)
    setMessageMenu({ x, y, above, item })
  }
  function openMobileMessageMenu(item) {
    setMessageMenu({ sheet: true, expanded: false, item })
  }
  function startMessagePress(event, item) {
    if (event.pointerType !== 'touch') return
    window.clearTimeout(messagePressTimerRef.current)
    messagePressTimerRef.current = window.setTimeout(() => openMobileMessageMenu(item), 520)
  }
  function cancelMessagePress() {
    window.clearTimeout(messagePressTimerRef.current)
    messagePressTimerRef.current = null
  }
  function startMessageSheetDrag(event) {
    if (!messageMenu?.sheet) return
    messageSheetDragRef.current = { y: event.clientY }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  function moveMessageSheetDrag(event) {
    const drag = messageSheetDragRef.current
    if (!drag || !messageMenu?.sheet) return
    if (drag.y - event.clientY > 48) setMessageMenu((current) => current ? { ...current, expanded: true } : current)
  }
  function endMessageSheetDrag() { messageSheetDragRef.current = null }
  function openExpressionPicker(event, tab) {
    event.preventDefault()
    event.stopPropagation()
    const rect = event.currentTarget?.getBoundingClientRect?.()
    const left = rect ? Math.max(12, Math.min(rect.left - 180, window.innerWidth - 572)) : 12
    setExpressionPicker({ tab, left, bottom: rect ? window.innerHeight - rect.top + 10 : 60 })
  }
  async function pickExpression(item) {
    if (!item) return
    if (item.emoji) {
      setDraft((value) => value + item.emoji)
      rememberEmoji(item.emoji)
      setRecentEmojis(readRecentEmojis())
      setExpressionPicker(null)
      requestAnimationFrame(() => composerInputRef.current?.focus())
      return
    }
    setExpressionPicker(null)
    if (!can('send_messages')) return notify('Você não tem permissão para enviar mensagens neste servidor.')
    if (!channel || channel.type !== 'text' || !user || !requireBackend() || !item.url) return notify('Não foi possível enviar a figurinha.')
    try {
      const response = await fetch(item.url)
      if (!response.ok) throw new Error('Não foi possível baixar a figurinha.')
      const blob = await response.blob()
      const extension = blob.type === 'image/gif' ? 'gif' : blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg'
      const isEmoji = item.expressionType === 'emoji'
      const file = new File([blob], `${isEmoji ? 'emoji-' : ''}${item.name || 'figurinha'}.${extension}`, { type: blob.type || 'image/png' })
      const path = `${channel.id}/${user.id}/${crypto.randomUUID()}.${extension}`
      const { error: uploadError } = await supabase.storage.from('chat-attachments').upload(path, file, { contentType: file.type, upsert: false })
      if (uploadError) return notify(uploadError.message)
      const { error } = await supabase.from('messages').insert({
        channel_id: channel.id, author_id: user.id, content: isEmoji ? 'Emoji' : 'Figurinha',
        attachment_path: path, attachment_name: file.name.slice(0, 255), attachment_kind: 'sticker',
        attachment_mime: file.type, attachment_size: file.size,
      })
      if (error) { await supabase.storage.from('chat-attachments').remove([path]); return notify(error.message) }
      notify(isEmoji ? 'Emoji enviado' : 'Figurinha enviada')
    } catch (error) { notify(error.message || 'Não foi possível enviar a figurinha.') }
  }
  useEffect(() => {
    if (!expressionPicker) return undefined
    const close = (event) => { if (!(event.target instanceof Element) || !event.target.closest('.xp-pop, .pc-expr-trigger')) setExpressionPicker(null) }
    const escape = (event) => { if (event.key === 'Escape') setExpressionPicker(null) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape) }
  }, [expressionPicker])

  useEffect(() => {
    if (!messageMenu || messageMenu.sheet || !messageMenuRef.current) return
    const header = document.querySelector('.pc-chat-head')?.getBoundingClientRect()
    const minTop = (header?.bottom ?? 32) + 8
    // O menu é global e pode sobrepor as mensagens, mas nunca invade o cabeçalho.
    // Limitar pelo composer fazia o menu ser cortado quando a mensagem estava perto do topo.
    const maxTop = window.innerHeight - 8
    const height = Math.min(messageMenuRef.current.scrollHeight, Math.max(80, maxTop - minTop))
    const top = Math.min(Math.max(messageMenu.y, minTop), Math.max(minTop, maxTop - height))
    if (top !== messageMenu.y || height !== messageMenu.height) setMessageMenu((current) => current ? { ...current, y: top, height } : current)
  }, [messageMenu?.item?.id, messageMenu?.y, messageMenu?.reactionPicker])
  useEffect(() => {
    if (!messageMenu) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const close = (event) => { if (event?.target instanceof Element && event.target.closest('.pc-message-menu')) return; setMessageMenu(null) }
    const onKey = (event) => { if (event.key === 'Escape') setMessageMenu(null) }
    window.addEventListener('pointerdown', close, true)
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('pointerdown', close, true); window.removeEventListener('keydown', onKey) }
  }, [messageMenu])
  function MessageMenu() {
    if (!messageMenu?.item) return null
    const item = messageMenu.item
    const own = item.author_id === user?.id
    const hasReactions = Array.isArray(item.reactions) && item.reactions.length > 0
    const canEdit = own && !['photo', 'sticker'].includes(item.attachment_kind)
    const rows = [
      { icon: <SmilePlus size={16} />, label: 'Adicionar reação', chevron: true, action: () => setMessageMenu((current) => current ? { ...current, reactionPicker: true } : current), keepOpen: true },
      ...(hasReactions ? [{ icon: <Smile size={16} />, label: 'Ver reações', chevron: true, action: () => showMessageReactions(item) }] : []),
      { sep: true },
      ...(canEdit ? [{ icon: <Pencil size={16} />, label: 'Editar mensagem', action: () => editMessage(item) }] : []),
      { icon: <Reply size={16} />, label: 'Responder', action: () => replyToMessage(item) },
      { icon: <Forward size={16} />, label: 'Encaminhar como rascunho', action: () => forwardMessage(item) },
      { sep: true },
      { icon: <Copy size={16} />, label: 'Copiar texto', action: () => navigator.clipboard?.writeText(item.content || '') },
      { icon: <Pin size={16} />, label: pinnedMessageIds.includes(item.id) ? 'Desafixar mensagem' : 'Fixar mensagem', action: () => togglePinnedMessage(item) },
      { icon: <BellOff size={16} />, label: 'Marcar como não lido', action: () => markMessageUnread(item) },
      { icon: <Link2 size={16} />, label: 'Copiar link da mensagem', action: () => void copyMessageLink(item) },
      { sep: true },
      ...(hasReactions ? [{ icon: <Smile size={16} />, label: 'Remover minhas reações', chevron: true, action: () => void removeMessageReactions(item), danger: true }, { icon: <X size={16} />, label: 'Remover todas as reações', action: () => void removeMessageReactions(item, true), danger: true }] : []),
      ...(own || can('manage_messages') ? [...(hasReactions ? [{ sep: true }] : []), { icon: <Trash2 size={16} />, label: 'Excluir mensagem', action: () => deleteMessage(item), danger: true }] : []),
    ]
    return createPortal(<div ref={messageMenuRef} className={`pc-message-menu ${messageMenu.sheet ? `pc-message-menu-sheet ${messageMenu.expanded ? 'expanded' : ''}` : ''}`} style={messageMenu.sheet ? undefined : { left: messageMenu.x, top: messageMenu.y, height: messageMenu.height, maxHeight: messageMenu.height, overflowY: 'hidden', transform: undefined }} onPointerDown={(event) => { event.stopPropagation(); startMessageSheetDrag(event) }} onPointerMove={moveMessageSheetDrag} onPointerUp={endMessageSheetDrag} onPointerCancel={endMessageSheetDrag} role="menu" aria-label="Opções da mensagem">
      {messageMenu.sheet && <div className="pc-message-sheet-grabber" aria-hidden="true" />}
      <div className="pc-message-menu-emojis">{quickReactions.map((emoji) => <button key={emoji} type="button" title={`Reagir com ${emoji}`} onClick={() => { void toggleMessageReaction(item, emoji); setMessageMenu(null) }}>{emoji}</button>)}</div>
      {messageMenu.reactionPicker && <div className="pc-message-menu-reaction-grid" role="group" aria-label="Escolha uma reação">{quickReactionEmojis(messages, 16, recentEmojis).map((emoji) => <button key={emoji} type="button" onClick={() => { void toggleMessageReaction(item, emoji); setMessageMenu(null) }}>{emoji}</button>)}</div>}
      {rows.map((row, index) => row.sep ? <hr key={`sep-${index}`} /> : <button key={row.label} type="button" role="menuitem" className={`${row.danger ? 'danger' : ''} ${row.noop ? 'noop' : ''}`} onClick={() => { row.action?.(); if (!row.keepOpen) setMessageMenu(null) }}>{row.icon}<span>{row.label}</span>{row.chevron && <ChevronRight size={15} className="pc-message-menu-chevron" />}</button>)}
    </div>, document.body)
  }
  async function togglePinnedMessage(item) {
    if (!hasSupabase) {
      setPinnedMessageIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [item.id, ...current])
      return
    }
    if (!can('pin_messages')) return notify('Você não tem permissão para fixar mensagens neste canal.')
    const pinned = pinnedMessageIds.includes(item.id)
    const result = pinned
      ? await supabase.from('message_pins').delete().eq('message_id', item.id).eq('channel_id', channelId)
      : await supabase.from('message_pins').insert({ message_id: item.id, channel_id: channelId, pinned_by: user.id })
    if (result.error) notify(result.error.message)
    else setPinnedMessageIds((current) => pinned ? current.filter((id) => id !== item.id) : [item.id, ...current])
  }
  async function deleteMessage(item) {
    if (!requireBackend()) return
    if (item.author_id !== user?.id && !can('manage_messages')) return notify('Você não tem permissão para gerenciar mensagens neste servidor.')
    const { error } = await supabase.from('messages').delete().eq('id', item.id)
    if (error) notify(error.message)
    else {
      if (item.attachment_path) await supabase.storage.from('chat-attachments').remove([item.attachment_path])
      await loadMessages(channelId)
    }
  }
  async function createPoll(event) {
    event.preventDefault()
    const question = pollQuestion.trim()
    const options = pollOptions.map((option) => option.trim()).filter(Boolean)
    if (creatingPoll || !question || options.length < 2 || !channel || channel.type !== 'text' || !user || !requireBackend()) return
    setCreatingPoll(true)
    try {
      const { data: message, error } = await supabase.from('messages').insert({ channel_id: channel.id, author_id: user.id, content: question, kind: 'poll' }).select('id').single()
      if (error) { notify(error.message); return }
      const { error: optionsError } = await supabase.from('message_poll_options').insert(options.map((label, position) => ({ message_id: message.id, label, position })))
      if (optionsError) {
        await supabase.from('messages').delete().eq('id', message.id)
        notify(optionsError.message); return
      }
      setPollOpen(false)
      setPollQuestion('')
      setPollOptions(['', ''])
      await loadMessages(channel.id)
    } catch (error) { notify(error.message || 'Não foi possível publicar a enquete.') }
    finally { setCreatingPoll(false) }
  }
  async function votePoll(messageId, optionId, currentVote) {
    if (votingPollId || !user || !requireBackend()) return
    setVotingPollId(messageId)
    try {
      const result = currentVote === optionId
        ? await supabase.from('message_poll_votes').delete().eq('message_id', messageId).eq('user_id', user.id)
        : await supabase.from('message_poll_votes').upsert({ message_id: messageId, user_id: user.id, option_id: optionId }, { onConflict: 'message_id,user_id' })
      if (result.error) notify(result.error.message)
      else await loadMessages(channelId)
    } catch (error) { notify(error.message || 'Não foi possível registrar o voto.') }
    finally { setVotingPollId(null) }
  }
  function chooseAttachment(event, kind) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const extension = file.name.split('.').pop()?.toLowerCase()
    if (!(kind === 'photo' ? photoExtensions : documentExtensions).has(extension) || file.size < 1 || file.size > 10 * 1024 * 1024) {
      notify('Escolha uma foto ou documento válido de até 10 MB.'); return
    }
    setSelectedAttachment({ kind, file })
  }
  async function createServer(name, icon, color, template) {
    if (!requireBackend()) return
    const serverName = String(name || template?.name || 'Novo servidor').trim().slice(0, 80) || 'Novo servidor'
    let iconPath = null, iconUrl = null
    if (icon) {
      if (!['image/png', 'image/jpeg', 'image/gif'].includes(icon.type) || icon.size < 1 || icon.size > 10 * 1024 * 1024) return notify('Use JPEG, PNG ou GIF de até 10 MB.')
      const extension = icon.type === 'image/png' ? 'png' : icon.type === 'image/gif' ? 'gif' : 'jpg'
      iconPath = `${user.id}/server-icons/${crypto.randomUUID()}.${extension}`
      const { error: uploadError } = await supabase.storage.from('avatars').upload(iconPath, icon, { contentType: icon.type })
      if (uploadError) return notify(uploadError.message)
      iconUrl = supabase.storage.from('avatars').getPublicUrl(iconPath).data.publicUrl
    }
    const iconColor = validServerColor(color)
    let result = await supabase.from('servers').insert({ name: serverName, owner_id: user.id, icon_url: iconUrl, icon_color: iconColor }).select().single()
    if (result.error && (result.error.code === 'PGRST204' || /icon_color/i.test(result.error.message))) {
      result = await supabase.from('servers').insert({ name: serverName, owner_id: user.id, icon_url: iconUrl }).select().single()
    }
    const { data, error } = result
    if (error && iconPath) await supabase.storage.from('avatars').remove([iconPath])
    if (error) return notify(error.message)
    rememberServerColor(data.id, iconColor)
    if (template?.guild) {
      const imported = await applyDiscordTemplate(template.guild, data.id)
      notify(`Modelo importado: ${imported.roles} cargos, ${imported.categories} categorias e ${imported.channels} canais.`)
    }
    await loadServers()
    await loadServer(data.id)
    setServerId(data.id)
    setHomeOpen(false)
    setDialog(null)
  }
  async function createChannel(name, type = 'text', categoryId = null) {
    if (!requireBackend() || !serverId) return
    if (!can('manage_channels')) return notify('Você não tem permissão para gerenciar canais neste servidor.')
    const existingCinema = type === 'voice' && name.trim().toLocaleLowerCase('pt-BR') === 'modo cinema'
      ? channels.find(isCinemaChannel)
      : null
    if (existingCinema) {
      setChannelId(existingCinema.id)
      setDialog(null)
      notify('Este servidor já possui um canal Modo Cinema.')
      return
    }
    const { data, error } = await supabase.from('channels').insert({ server_id: serverId, category_id: categoryId, name, type, position: channels.length }).select().single()
    if (error) return notify(error.message)
    await loadServer(serverId)
    setChannelId(data.id)
    setDialog(null)
  }
  async function createCategory(name) {
    if (!requireBackend() || !serverId) return
    const { error } = await supabase.from('categories').insert({ server_id: serverId, name, position: categories.length })
    if (error) return notify(error.message)
    await loadServer(serverId)
    setDialog(null)
  }
  async function joinServer(code) {
    if (!requireBackend()) return
    const parsed = code.trim().split('/').pop()
    const { data, error } = await supabase.rpc('join_server_by_code', { invite_code: parsed })
    if (error) return notify(error.message)
    void notifyServerMembersChanged(data, { action: 'join', userId: user.id, role: 'member', profile })
    await loadServers()
    setServerId(data)
    setHomeOpen(false)
    setDialog(null)
    history.replaceState(null, '', '/')
  }
  async function createInvite() {
    if (!requireBackend() || !serverId) return
    if (!can('create_instant_invite')) return notify('Você não tem permissão para criar convites neste servidor.')
    const { data, error } = await supabase.from('server_invites').insert({ server_id: serverId, created_by: user.id }).select('code').single()
    if (error) return notify(error.message)
    const link = `${location.origin}/invite/${data.code}`
    await navigator.clipboard.writeText(link)
    notify('Link de convite copiado')
  }
  async function leaveServer() {
    if (!requireBackend() || !serverId || !user?.id) return
    if (server?.owner_id === user.id || myRole === 'owner') return notify('O dono não pode sair do próprio servidor.')
    if (!window.confirm(`Sair do servidor ${server?.name || ''}?`)) return
    if (call.joined && channels.some((item) => item.id === call.channelId)) await call.leave()
    const leavingServerId = serverId
    const { error } = await supabase.from('server_members').delete().eq('server_id', leavingServerId).eq('user_id', user.id)
    if (error) return notify(error.message)
    await notifyServerMembersChanged(leavingServerId, { action: 'leave', userId: user.id })
    setServerMenu(false)
    setServers((current) => current.filter((item) => item.id !== leavingServerId))
    setCategories([])
    setChannels([])
    setMembers([])
    setMessages([])
    setServerId(null)
    setHomeOpen(true)
    notify('Você saiu do servidor.')
  }
  async function updateStatus(status, onlyIfOnline = false) {
    if (!onlyIfOnline && !requireBackend()) return false
    if (!user?.id) return false
    if (supabase) {
      let query = supabase.from('profiles').update({ status }).eq('id', user.id)
      if (onlyIfOnline) query = query.eq('status', 'online')
      const { data, error } = await query.select('id').maybeSingle()
      if (error) { notify(error.message); return false }
      if (onlyIfOnline && !data) return false
    }
    setProfile((current) => onlyIfOnline && current?.status !== 'online' ? current : { ...current, status })
    setMembers((current) => current.map((member) => member.user_id === user.id ? { ...member, profiles: { ...member.profiles, status } } : member))
    setMessages((current) => current.map((message) => message.author_id === user.id ? { ...message, profiles: { ...message.profiles, status } } : message))
    if (!onlyIfOnline) setProfileOpen(false)
    return true
  }
  function rememberAutoAway(value) {
    autoAwayRef.current = value
    try {
      const key = `polcord.auto-away.${user?.id}`
      if (value) localStorage.setItem(key, '1')
      else localStorage.removeItem(key)
    } catch { /* continua funcionando sem armazenamento da sessão */ }
  }
  useEffect(() => {
    if (!user?.id) return
    let active = true
    let checking = false
    let restoring = false
    let previousCursor = null
    let lastMouseMove = Date.now()
    try { autoAwayRef.current = localStorage.getItem(`polcord.auto-away.${user.id}`) === '1' } catch { /* usa somente a memória */ }

    const registerActivity = () => {
      lastMouseMove = Date.now()
      if (!autoAwayRef.current || restoring || profile?.status !== 'idle') return
      restoring = true
      // Limpa a marca antes de esperar a rede para nao repetir a chamada.
      rememberAutoAway(false)
      void updateStatus('online').finally(() => { restoring = false })
    }
    const onVisibility = () => { if (!document.hidden) registerActivity() }
    const check = async () => {
      if (checking || restoring) return
      checking = true
      try {
        const cursor = await window.polcordDesktop?.cursorPosition?.()
        if (!active) return
        if (cursorMoved(previousCursor, cursor)) registerActivity()
        if (cursor) previousCursor = cursor
        if (shouldAutoAway(profile?.status, lastMouseMove)) {
          rememberAutoAway(true)
          const updated = await updateStatus('idle', true)
          if (!updated) rememberAutoAway(false)
        }
      } finally { checking = false }
    }
    const activityEvents = ['mousemove', 'mousedown', 'keydown', 'pointerdown', 'touchstart']
    activityEvents.forEach((event) => window.addEventListener(event, registerActivity, { passive: true }))
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', registerActivity)
    void check()
    const interval = window.setInterval(check, window.polcordDesktop?.cursorPosition ? 250 : 1000)
    return () => {
      active = false
      activityEvents.forEach((event) => window.removeEventListener(event, registerActivity))
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', registerActivity)
      window.clearInterval(interval)
    }
  }, [user?.id, profile?.status])
  async function saveRecado({ text, emoji, duration }) {
    const custom_status = text.trim().slice(0, 128) || null
    const custom_status_emoji = custom_status ? emoji.trim().slice(0, 16) || null : null
    const hours = { hour: 1, four_hours: 4, day: 24 }[duration]
    const custom_status_expires_at = custom_status && hours ? new Date(Date.now() + hours * 60 * 60 * 1000).toISOString() : null
    const changes = { custom_status, custom_status_emoji, custom_status_expires_at }
    if (supabase) {
      const { error } = await supabase.from('profiles').update(changes).eq('id', user.id)
      if (error) { notify(error.message); return false }
    }
    setProfile((current) => ({ ...current, ...changes }))
    setMembers((current) => current.map((member) => member.user_id === user.id ? { ...member, profiles: { ...member.profiles, ...changes } } : member))
    setMessages((current) => current.map((message) => message.author_id === user.id ? { ...message, profiles: { ...message.profiles, ...changes } } : message))
    setRecadoOpen(false)
    notify(custom_status ? 'Recado salvo' : 'Recado removido')
    return true
  }
  async function uploadProfileImage(file, kind) {
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/gif'].includes(file.type) || file.size > 10 * 1024 * 1024) return notify('Use JPEG, PNG ou GIF de até 10 MB.')
    if (!requireBackend()) return
    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/gif' ? 'gif' : 'jpg'
    const path = `${user.id}/${kind === 'banner' ? 'banners/' : ''}${crypto.randomUUID()}.${extension}`
    const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type })
    if (uploadError) return notify(uploadError.message)
    const { data } = supabase.storage.from('avatars').getPublicUrl(path)
    const field = kind === 'banner' ? 'banner_url' : 'avatar_url'
    const { error } = await supabase.from('profiles').update({ [field]: data.publicUrl }).eq('id', user.id)
    if (error) return notify(error.message)
    setProfile((current) => ({ ...current, [field]: data.publicUrl }))
    setMembers((current) => current.map((member) => member.user_id === user.id ? { ...member, profiles: { ...member.profiles, [field]: data.publicUrl } } : member))
    if (kind === 'avatar') setMessages((current) => current.map((message) => message.author_id === user.id ? { ...message, profiles: { ...message.profiles, avatar_url: data.publicUrl } } : message))
    profileEditorRef.current?.contentWindow?.postMessage(kind === 'banner' ? { type: 'polcord-profile-banner-update', bannerUrl: data.publicUrl } : { type: 'polcord-profile-avatar-update', avatarUrl: data.publicUrl }, location.origin)
    notify(kind === 'banner' ? 'Banner atualizado' : 'Foto de perfil atualizada')
  }
  async function uploadAvatar(file) { return uploadProfileImage(file, 'avatar') }
  async function uploadBanner(file) { return uploadProfileImage(file, 'banner') }
  async function removeProfileImage(kind) {
    if (!requireBackend() || !user?.id) return
    const field = kind === 'banner' ? 'banner_url' : 'avatar_url'
    const { error } = await supabase.from('profiles').update({ [field]: null }).eq('id', user.id)
    if (error) return notify(error.message)
    setProfile((current) => ({ ...current, [field]: null }))
    setMembers((current) => current.map((member) => member.user_id === user.id ? { ...member, profiles: { ...member.profiles, [field]: null } } : member))
    if (kind === 'avatar') setMessages((current) => current.map((message) => message.author_id === user.id ? { ...message, profiles: { ...message.profiles, avatar_url: null } } : message))
    profileEditorRef.current?.contentWindow?.postMessage(kind === 'banner' ? { type: 'polcord-profile-banner-update', bannerUrl: null } : { type: 'polcord-profile-avatar-update', avatarUrl: null }, location.origin)
    notify(kind === 'banner' ? 'Banner removido' : 'Foto de perfil removida')
  }
  async function channelAction(action, selected) {
    setContext(null)
    if (action === 'read') { setUnread((current) => ({ ...current, [selected.id]: false })); return }
    if (action === 'invite') return createInvite()
    if (!can('manage_channels') || !requireBackend()) return
    if (action === 'duplicate') return isCinemaChannel(selected) ? notify('Cada servidor pode ter apenas um canal Modo Cinema.') : createChannel(`${selected.name}-cópia`, selected.type, selected.category_id)
    if (action === 'edit') return isCinemaChannel(selected) ? notify('O nome do canal Modo Cinema é fixo.') : setDialog({ kind: 'edit-channel', value: selected.name, channel: selected })
    if (action === 'delete') {
      if (!window.confirm(`Excluir o canal ${selected.name}?`)) return
      const { error } = await supabase.from('channels').delete().eq('id', selected.id)
      if (error) return notify(error.message)
      await loadServer(serverId)
    }
  }

  async function activateAccount(account) {
    if (!supabase || accountBusy || !account) return
    if (account.id === user?.id) { setAccountMenuOpen(false); setAccountsModalOpen(false); setProfileOpen(false); return }
    setAccountBusy(true)
    setProfile(null); setServers([]); setCategories([]); setChannels([]); setMembers([]); setMessages([])
    const { data, error } = await supabase.auth.setSession({ access_token: account.accessToken, refresh_token: account.refreshToken })
    setAccountBusy(false)
    if (error || !data.session) { setKnownAccounts(forgetAccount(account.id)); return notify('Esta sessão expirou. Entre novamente nessa conta.') }
    setAccountMenuOpen(false); setAccountsModalOpen(false); setProfileOpen(false); setAccountOptionsId(null)
  }

  async function addAccountSession(nextSession, isNew = false) {
    setKnownAccounts(rememberAccount(nextSession))
    setOnboarding(isNew)
    setProfile(null); setServers([]); setCategories([]); setChannels([]); setMembers([]); setMessages([])
    const { error } = await supabase.auth.setSession({ access_token: nextSession.access_token, refresh_token: nextSession.refresh_token })
    if (error) return notify(error.message)
    setAddingAccount(false); setAccountsModalOpen(false); setProfileOpen(false); setAccountMenuOpen(false)
  }

  async function removeAccount(account) {
    if (!supabase) return notify('Prévia sem conta conectada')
    if (!account || accountBusy) return
    setAccountBusy(true)
    if (account.id !== user?.id) {
      const { error: sessionError } = await accountAuth.auth.setSession({ access_token: account.accessToken, refresh_token: account.refreshToken })
      if (!sessionError) await accountAuth.auth.signOut({ scope: 'local' })
    } else {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) { setAccountBusy(false); return notify(error.message) }
      setProfile(null); setServers([]); setCategories([]); setChannels([]); setMembers([]); setMessages([])
    }
    const remaining = forgetAccount(account.id)
    setKnownAccounts(remaining)
    setAccountBusy(false); setAccountOptionsId(null); setAccountMenuOpen(false); setProfileOpen(false)
    if (account.id === user?.id && remaining.length) void activateAccount(remaining[0])
    if (!remaining.length) setAccountsModalOpen(false)
  }

  async function leaveAccount() {
    if (testerMode) {
      disableTesterMode()
      setDialog(null); setProfileOpen(false)
      return
    }
    if (betaMode && !hasSupabase) {
      disableBetaMode()
      setDialog(null); setProfileOpen(false)
      return
    }
    if (!supabase) return
    await supabase.auth.signOut({ scope: 'local' })
    setSession(null); setProfile(null); setServers([]); setCategories([]); setChannels([]); setMembers([]); setMessages([])
    setDialog(null); setProfileOpen(false)
    if (user?.id) setKnownAccounts(forgetAccount(user.id))
  }
  async function deleteAccount() {
    if (!supabase || !user?.id) return false
    const serverIds = servers.map((item) => item.id).filter(Boolean)
    const deletedUserId = user.id
    const { error } = await supabase.rpc('delete_user_account')
    if (error) { notify(error.message); return false }
    await Promise.all(serverIds.map((id) => notifyServerMembersChanged(id, { action: 'leave', userId: deletedUserId })))
    await leaveAccount()
    notify('Conta excluída')
    return true
  }

  function enableBetaMode(nextUser) {
    try { sessionStorage.setItem('polcord.beta-user', nextUser.id) } catch { /* sessão local indisponível */ }
    setBetaUser(nextUser)
    setTesterMode(false)
    setSession(null)
    setAuthReady(true)
    setProfile(nextUser)
    setServers(demoServers)
    setServerId('sample2')
    setCategories(demoCategories)
    setChannels(demoChannels)
    setMembers([{ user_id: nextUser.id, role: 'owner', profiles: nextUser }])
    setChannelId('general')
    setMessages(betaMessagesFor(nextUser))
    setServersLoaded(true)
    setOnboarding(false)
    setAddingAccount(false)
  }

  async function authenticateBeta(username, create) {
    if (hasSupabaseConfigured && accountAuth && supabaseClient) {
      const credentials = betaAuthCredentials(username)
      if (credentials.error) return notify(credentials.error)
      const response = await fetch('/api/beta-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: credentials.user.username, create: !!create }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) return notify(payload.error || 'Não foi possível iniciar a sessão beta.')
      const nextSession = payload.session
      if (!nextSession?.access_token || !nextSession?.refresh_token) return notify('O servidor não devolveu uma sessão beta válida.')
      setBetaUser(nextSession.user)
      try { sessionStorage.setItem('polcord.beta-user', nextSession.user.id) } catch { /* sessão temporária indisponível */ }
      await addAccountSession(nextSession, payload.created === true)
      return
    }
    const accounts = readBetaAccounts()
    const result = betaAccountAction(username, accounts, create)
    if (result.error) return notify(result.error)
    if (create) {
      try { localStorage.setItem(betaAccountsKey, JSON.stringify([...accounts, result.user])) } catch { return notify('Não foi possível salvar a conta beta neste aparelho.') }
    }
    enableBetaMode(result.user)
  }

  function disableBetaMode() {
    try { sessionStorage.removeItem('polcord.beta-user') } catch { /* sessão local indisponível */ }
    setBetaUser(null)
    setSession(null)
    setAuthReady(!hasSupabaseConfigured)
    setProfile(hasSupabaseConfigured ? null : demoUser)
    setServers(hasSupabaseConfigured ? [] : demoServers)
    setCategories(hasSupabaseConfigured ? [] : demoCategories)
    setChannels(hasSupabaseConfigured ? [] : demoChannels)
    setMembers(hasSupabaseConfigured ? [] : demoMembers)
    setMessages(hasSupabaseConfigured ? [] : demoMessages)
    setServersLoaded(false)
  }

  async function enableTesterMode() {
    if (hasSupabaseConfigured) {
      await authenticateBeta('Beta Tester', true)
      return
    }
    try { sessionStorage.setItem('polcord.tester-mode', '1') } catch { /* sessão local indisponível */ }
    setTesterMode(true)
    setSession(null)
    setAuthReady(true)
    setProfile(testerUser)
    setServers(demoServers)
    setServerId('sample2')
    setCategories(demoCategories)
    setChannels(demoChannels)
    setMembers(testerMembers)
    setChannelId('general')
    setMessages(testerMessages)
    setServersLoaded(true)
    setOnboarding(false)
    setAddingAccount(false)
  }

  function disableTesterMode() {
    try { sessionStorage.removeItem('polcord.tester-mode') } catch { /* sessão local indisponível */ }
    setTesterMode(false)
    setSession(null)
    setAuthReady(!hasSupabaseConfigured)
    setProfile(hasSupabaseConfigured ? null : demoUser)
    setServers(hasSupabaseConfigured ? [] : demoServers)
    setCategories(hasSupabaseConfigured ? [] : demoCategories)
    setChannels(hasSupabaseConfigured ? [] : demoChannels)
    setMembers(hasSupabaseConfigured ? [] : demoMembers)
    setMessages(hasSupabaseConfigured ? [] : demoMessages)
    setServersLoaded(false)
  }

  if (!authReady) return <div className="loading-page">Carregando Vision X...</div>
  if (hasSupabase && onboarding && session) return <>
    <DeferredScreen><Onboarding user={user} profile={profile} onNotice={notify} onComplete={() => { setOnboarding(false); setHomeOpen(true); setDialog(null) }} /></DeferredScreen>
    {notice && <div className="toast">{notice}</div>}
  </>
  if (hasSupabase && (!session || addingAccount)) return <><AuthScreen onNotice={notify} onAuthenticated={addAccountSession} onTester={addingAccount ? null : enableTesterMode} onBetaLogin={addingAccount ? null : authenticateBeta} onCancel={session && addingAccount ? () => setAddingAccount(false) : null} switchingAccount={addingAccount} />{notice && <div className="toast">{notice}</div>}</>
  const currentRecado = activeRecado(profile, recadoNow)
  const accountList = [...knownAccounts].sort((a, b) => Number(b.id === user?.id) - Number(a.id === user?.id))
  const currentCallParticipants = voiceParticipants[channel?.id] || []
  const callRemote = sortCallParticipants(call.remote.map((peer) => {
    const participant = currentCallParticipants.find((item) => item.user_id === peer.id)
    const presenceVideo = call.remoteVideo?.[peer.id]
    const videoActive = presenceVideo
      ? (presenceVideo.camera || presenceVideo.screen || Boolean(participant?.sharing_screen))
      : undefined
    return { ...peer, ...participant, id: peer.id, user_id: peer.id, videoActive }
  }))
  const callParticipantCount = call.joined && call.channelId === channel?.id ? callRemote.length + 1 : 0
  const callGridColumns = Math.max(1, Math.ceil(Math.sqrt(callParticipantCount)))
  const callGridRows = Math.max(1, Math.ceil(callParticipantCount / callGridColumns))
  const callViewOpen = isCallChannel(channel)
  const callStage = call.joined && call.channelId === channel?.id ? selectCallStage({
    localScreen: call.screenStream,
    localCamera: call.cameraStream,
    remote: callRemote,
    sharingIds: new Set(currentCallParticipants.filter((peer) => peer.sharing_screen).map((peer) => peer.user_id)),
  }) : null
  const callStageProfile = callStage?.ownerId === 'local' ? profile : visibleMembers.find((item) => item.user_id === callStage?.ownerId)?.profiles
  const callTab = call.deafened ? 'deafen' : (call.muted || call.serverMuted) ? 'mute' : call.screenStream ? 'screen' : call.cameraStream ? 'camera' : null
  const onCallTabChange = (tab) => {
    if (tab === 'mute' && !can('speak')) return notify('Você não tem permissão para falar neste servidor.')
    if ((tab === 'camera' || tab === 'screen') && !can('video')) return notify('Você não tem permissão para usar vídeo neste servidor.')
    if (tab === 'mute') call.toggleMute()
    else if (tab === 'deafen') call.toggleDeafen()
    else if (tab === 'camera') void call.toggleCamera()
    else if (tab === 'screen') void call.toggleScreen()
  }

  function VoiceChatPanel() {
    return <aside className="pc-voice-chat" aria-label={`Chat de ${channel.name}`}>
      <header><span><MessageCircle size={16} /> {channel.name}</span><button type="button" aria-label="Fechar chat da chamada" title="Fechar chat" onClick={() => setVoiceChatOpen(false)}><X size={18} /></button></header>
      <div className="pc-voice-chat-messages">
        {messages.length ? messages.map((item) => <article key={item.id} className="pc-voice-chat-message">
          <Avatar profile={item.profiles} size={30} showPresence={false} />
          <div><div className="pc-voice-chat-meta"><b>{displayName(item.profiles)}</b><time>{formatTime(item.created_at)}</time></div><p>{item.kind === 'poll' ? `[Enquete] ${item.content}` : item.attachment_kind ? `[${item.attachment_kind === 'photo' ? 'Foto' : item.attachment_kind === 'sticker' ? 'Figurinha' : 'Arquivo'}] ${item.content}` : item.content}</p></div>
        </article>) : <div className="pc-voice-chat-empty"><MessageCircle size={42} /><h3>Bem-vindo(a) a {channel.name}!</h3><p>Este é o começo do chat deste canal.</p></div>}
      </div>
      <form className="pc-voice-chat-composer" onSubmit={submitVoiceMessage}>
        <input value={voiceDraft} maxLength={4000} placeholder={`Conversar em ${channel.name}`} onChange={(event) => setVoiceDraft(event.target.value)} />
        <button type="submit" aria-label="Enviar mensagem" disabled={voiceSending || !voiceDraft.trim()}><Send size={18} /></button>
      </form>
    </aside>
  }

  return <div className="pc-shell" onClick={() => { if (context) setContext(null); if (callModerationMenu) setCallModerationMenu(null); if (serverMenu) setServerMenu(false); if (attachmentMenuOpen) setAttachmentMenuOpen(false); if (memberPreview) setMemberPreview(null); if (profileOpen) { setProfileOpen(false); setStatusMenuOpen(false) } }}>
    <header className="pc-topline">{!homeOpen && server && <span className="pc-top-server"><span className="pc-top-server-icon" style={{ background: validServerColor(server.icon_color) }}>{server.icon_url ? <img src={server.icon_url} alt="" /> : initials(server.name)}</span><strong>{server.name}</strong></span>}<span className="pc-top-spacer" />{!hasSupabase && <span className="pc-demo-tag">Prévia sem Supabase</span>}</header>
    <div className={`app pc-app ${showMembers && !callViewOpen ? '' : 'members-hidden'} ${homeOpen ? 'home-open' : ''}`}>
      <nav className="rail pc-rail" aria-label="Servidores">
        <div className="rail-list">
          <button type="button" className={`rail-item pc-server pc-polcord-home ${homeOpen ? 'active' : ''}`} title="Home do Vision X" aria-label="Abrir Home do Vision X" aria-current={homeOpen ? 'page' : undefined} onClick={() => { setHomeOpen(true); setMobileNav(false) }}>
            <span className="pc-server-tile" aria-hidden="true"><img src="/vision-x-home.png" alt="" /></span>
            {homeUnread.people > 0 && <span className="pc-badge pc-badge-people" aria-label={`${homeUnread.people} ${homeUnread.people === 1 ? 'pessoa' : 'pessoas'} com mensagens não lidas`}>{homeUnread.people > 99 ? '99+' : homeUnread.people}</span>}
          </button>
          <span className="pc-polcord-divider" role="separator" aria-orientation="horizontal" />
          {servers.map((item) => <button key={item.id} className={`rail-item pc-server ${!homeOpen && serverId === item.id ? 'active' : ''}`} title={item.name} onClick={() => { setHomeOpen(false); setServerId(item.id) }}>
            <span className="pc-server-tile" style={{ background: validServerColor(item.icon_color) }}>{item.icon_url ? <img src={item.icon_url} alt="" /> : initials(item.name)}</span>
          </button>)}
        </div>
        <button className="pc-rail-action" aria-label="Criar servidor" title="Criar servidor" onClick={() => setDialog({ kind: 'server', value: `Servidor de ${displayName(profile)}` })}><Plus size={22} /></button>
        <button className="pc-rail-action" aria-label="Entrar por convite" title="Entrar por convite" onClick={() => setDialog({ kind: 'join' })}><Link size={20} /></button>
        <button className="pc-rail-action" aria-label="Loja" title="Loja" onClick={() => setStoreOpen(true)}><Store size={20} /></button>
      </nav>

      {storeOpen && <DeferredScreen><StoreView profile={profile} onClose={() => setStoreOpen(false)} onNotice={notify} onAcquire={applyStoreDecoration} onActivateMembership={activateMembership} /></DeferredScreen>}

      {homeOpen && <HomeHub servers={servers} profile={profile} profileDecoration={profileAppearance.decoration} members={visibleMembers} messages={messages} requestedSection={homeSectionRequest} onRequestedSectionHandled={() => setHomeSectionRequest(null)} onNotice={notify} renderMemberProfileCard={renderMemberProfileCard} friendIds={friendIds} blockedIds={blockedIds} sentRequests={sentRequests} incomingRequests={incomingRequests} pendingRequests={pendingRequests.map((request) => ({ ...request, profile: pendingProfiles[request.requester_id] }))} onSendFriendRequest={sendFriendRequest} onRespondFriendRequest={respondFriendRequest} onCancelFriendRequest={cancelFriendRequest} onToggleBlock={toggleBlock} onUnreadChange={handleHomeUnread} onJoinServer={joinServer} onOpenServer={(targetId) => { setServerId(targetId); setHomeOpen(false); setMobileNav(false) }} call={call} callChannelName={channels.find((item) => item.id === call.channelId)?.name} onOpenCall={() => { setHomeOpen(false); setChannelId(call.channelId); setMobileNav(false) }} onOpenProfile={() => { setMobileNav(false); setShowMembers(false); setProfileOpen((open) => !open) }} onOpenSettings={() => setDialog({ kind: 'settings' })} soundboardOpen={soundboardOpen} soundboardVolume={soundboardVolume} soundboardTriggerRef={soundboardTriggerRef} onToggleSoundboard={() => setSoundboardOpen((open) => !open)} />}

      {(mobileNav || showMembers) && <div className="pc-mobile-scrim" onClick={() => { setMobileNav(false); setShowMembers(false) }} />}
      <aside className={`sidebar pc-sidebar ${mobileNav ? 'mobile-open' : ''} ${channelDragId ? 'reordering' : ''}`} onClick={(event) => event.stopPropagation()}>
        <div className="pc-server-heading"><div className="pc-server-name-row"><span>{server?.name || 'Seus servidores'}</span><button type="button" className="pc-server-menu-toggle" aria-label="Opções do servidor" aria-haspopup="menu" aria-expanded={serverMenu} onClick={(event) => { event.stopPropagation(); setServerMenu(!serverMenu) }}><ChevronDown size={24} /></button></div>
          {serverMenu && <div className="pc-server-menu" role="menu" onClick={(event) => event.stopPropagation()}>
            <button role="menuitem" onClick={() => { setServerMenu(false); createInvite() }}><Link size={16} /> Convidar para o servidor</button>
            <button role="menuitem" onClick={() => { setServerMenu(false); setServerSettingsOpen(true) }}><Settings size={16} /> Ajustes do servidor</button>
            <hr />
            <button role="menuitem" onClick={() => { setServerMenu(false); setDialog({ kind: 'channel' }) }}><Plus size={16} /> Criar Canal</button>
            <button role="menuitem" onClick={() => { setServerMenu(false); setDialog({ kind: 'category' }) }}><Plus size={16} /> Criar Categoria</button>
            <button role="menuitem" onClick={() => { setServerMenu(false); setServerAlertsOpen(false); setHomeOpen(true); setHomeSectionRequest({ id: Date.now(), section: 'events' }) }}><CalendarDays size={16} /> Abrir agenda pessoal</button>
            <hr />
            <button role="menuitem" aria-expanded={serverAlertsOpen} onClick={() => setServerAlertsOpen((open) => !open)}><Bell size={16} /> Ajustes de notificações <ChevronRight size={15} style={{ transform: serverAlertsOpen ? 'rotate(90deg)' : undefined }} /></button>
            {serverAlertsOpen && <fieldset className="pc-alert-options" aria-label="Notificações do servidor">{[['all', 'Todas as mensagens'], ['mentions', 'Apenas @menções'], ['none', 'Nada']].map(([value, label]) => <label key={value}><span>{label}</span><input type="radio" name="server-alert" checked={serverAlerts(user?.id, server?.id) === value} onChange={() => { localStorage.setItem(serverAlertKey(user?.id, server?.id), value); setSettingsVersion((version) => version + 1) }} /></label>)}</fieldset>}
            <button role="menuitemcheckbox" aria-checked={hideAnnouncementContent} onClick={() => { const next = !hideAnnouncementContent; setHideAnnouncementContent(next); localStorage.setItem(announcementVisibilityKey(user?.id, server?.id), next ? '1' : '0') }}><LockKeyhole size={16} /> Ocultar conteúdo dos avisos <span className="pc-menu-switch" data-checked={hideAnnouncementContent} aria-hidden="true"><span /></span></button>
            {server && user?.id && server.owner_id !== user.id && myRole !== 'owner' && <>
              <hr />
              <button role="menuitem" onClick={() => void leaveServer()}><LogOut size={16} /> Sair do servidor</button>
            </>}
            <button role="menuitemcheckbox" aria-checked={hideMutedChannels} onClick={() => setHideMutedChannels(!hideMutedChannels)}><BellOff size={16} /> Ocultar canais silenciados <span className="pc-menu-switch" data-checked={hideMutedChannels} aria-hidden="true"><span /></span></button>
          </div>}
        </div>
        <div className="pc-channel-scroll">
          {!canViewChannels && <div className="pc-no-channel-access">Você não tem permissão para ver os canais deste servidor.</div>}
          {canViewChannels && <button className="pc-event-link" onClick={() => { setHomeOpen(true); setHomeSectionRequest({ id: Date.now(), section: 'events' }); setMobileNav(false) }}><CalendarDays size={24} strokeWidth={2} /> Eventos</button>}
          {groups.map((group) => <section key={group.id} data-group-id={group.id} className={`pc-channel-group ${channelDrop?.groupId === group.id && !channelDrop.itemId ? 'drop-group' : ''}`}>
            <div className="pc-group-heading"><span>{group.name}</span>{can('manage_channels') && <button title={`Criar canal em ${group.name}`} onClick={() => setDialog({ kind: 'channel', categoryId: group.id === 'text' || group.id === 'voice' ? null : group.id, type: group.id === 'voice' ? 'voice' : 'text' })}><Plus size={16} /></button>}</div>
            {group.items.filter((item) => !hideMutedChannels || !mutedChannels.includes(item.id)).map((item) => <div key={item.id}><div data-channel-id={item.id} className={`pc-channel-row ${isCallChannel(item) || can('manage_channels') ? 'has-actions' : ''} ${isCinemaChannel(item) ? 'cinema' : ''} ${channelDragId === item.id ? 'dragging' : ''} ${channelDrop?.itemId === item.id ? (channelDrop.after ? 'drop-after' : 'drop-before') : ''}`}><button className={`pc-channel ${channelId === item.id ? 'selected' : ''} ${unread[item.id] ? 'unread' : ''}`} onPointerDown={(event) => channelPointerDown(event, item)} onClick={() => { if (justReorderedRef.current) return; setChannelId(item.id); setMobileNav(false); if (isCallChannel(item) && !can('connect')) return notify('Você não tem permissão para conectar em canais de voz neste servidor.'); if (isCallChannel(item) && !call.connecting && (!call.joined || call.channelId !== item.id)) void call.join(item.id) }}
              onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); setContext({ x: Math.min(event.clientX, innerWidth - 235), y: Math.min(event.clientY, innerHeight - 390), channel: item }) }}>
              {item.is_private ? <LockKeyhole size={17} /> : isCinemaChannel(item) ? <Popcorn size={18} /> : item.type === 'voice' ? <Volume2 size={18} /> : <Hash size={18} />}
              <span>{item.name}</span>{mutedChannels.includes(item.id) && <BellOff size={13} className="pc-channel-end" />}
            </button>{(isCallChannel(item) || can('manage_channels')) && <div className="pc-channel-hover-actions">{isCallChannel(item) && <button type="button" title="Bate-papo" aria-label={`Abrir bate-papo de ${item.name}`} aria-pressed={voiceChatOpen && channelId === item.id} onClick={(event) => { event.stopPropagation(); event.currentTarget.blur(); setChannelId(item.id); setMobileNav(false); setVoiceChatOpen((open) => !(voiceChatOpen && channelId === item.id)) }}><MessagesSquare size={16} /></button>}{can('manage_channels') && <button type="button" title="Configurar canal" aria-label={`Configurar canal ${item.name}`} onClick={(event) => { event.stopPropagation(); event.currentTarget.blur(); channelAction('edit', item) }}><Cog size={16} /></button>}</div>}</div>{isCallChannel(item) && voiceParticipants[item.id]?.length > 0 && <div className="pc-voice-participants">{voiceParticipants[item.id].map((peer) => {
              const isMe = peer.user_id === user?.id
              const participant = isMe ? profile : profileWithPresence(peer.profiles || members.find((member) => member.user_id === peer.user_id)?.profiles, onlineUserIds, user?.id)
              const inMyCall = item.id === call.channelId
              const isModerated = !!voiceModeration[`${item.id}:${peer.user_id}`] || (inMyCall && (isMe ? call.serverMuted : call.remoteServerMuted[peer.user_id]))
              const micMuted = inMyCall && isMe ? call.muted || call.serverMuted : peer.mic_muted || isModerated || (inMyCall && call.remoteMuted[peer.user_id])
              const headsetMuted = inMyCall && isMe ? call.deafened : peer.deafened
              const sharingScreen = inMyCall && isMe ? !!call.screenStream : peer.sharing_screen
              return <div className="pc-voice-participant" key={peer.user_id} title={canModerateVoiceUser(peer.user_id) && inMyCall ? 'Clique com o botão direito para moderar' : displayName(participant)} onContextMenu={(event) => openCallModerationMenu(event, peer.user_id, item.id)}><Avatar profile={participant} size={22} /><span className="pc-voice-name">{displayName(participant)}</span><span className="pc-voice-statuses">{micMuted && <MicOff size={14} className={isModerated ? 'moderated' : ''} aria-label="Microfone desativado" />}{headsetMuted && <HeadphoneOff size={14} aria-label="Áudio desativado" />}{sharingScreen && <span className="pc-voice-live">Ao vivo</span>}</span></div>
            })}</div>}</div>)}
          </section>)}
        </div>
        {!homeOpen && <UserDock profile={profile} avatar={<Avatar profile={profile} size={36} freezeGif />} call={call} channelName={channels.find((item) => item.id === call.channelId)?.name} onOpenCall={() => { setChannelId(call.channelId); setMobileNav(false) }} onOpenProfile={() => { setMobileNav(false); setShowMembers(false); setProfileOpen((open) => !open) }} onOpenSettings={() => setDialog({ kind: 'settings' })} soundboardOpen={soundboardOpen} soundboardVolume={soundboardVolume} soundboardTriggerRef={soundboardTriggerRef} onToggleSoundboard={() => setSoundboardOpen((open) => !open)} />}
      </aside>

      <main className="main pc-main">
        {isCinemaChannel(channel) ? <DeferredScreen><CinemaChannel channel={channel} call={call} onOpenChannels={() => setMobileNav(true)} onNotice={notify} /></DeferredScreen>
          : channel?.type === 'voice' ? <div className="pc-voice-layout"><div className="pc-voice-page">
          <div className="pc-chat-head"><button className="pc-mobile-menu" title="Canais" onClick={() => setMobileNav(true)}><Menu size={20} /></button><Volume2 size={20} /><b>{channel.name}</b><div className="pc-head-spacer" /><button className={`pc-icon ${voiceChatOpen ? 'active' : ''}`} title="Chat do canal" aria-label="Abrir chat do canal" aria-pressed={voiceChatOpen} onClick={() => setVoiceChatOpen((open) => !open)}><MessagesSquare size={19} /></button>{can('manage_channels') && <button className="pc-icon" title="Configurações do canal" aria-label="Configurações do canal" onClick={() => channelAction('edit', channel)}><Cog size={19} /></button>}</div>
          <div className={`pc-voice-content ${callStage ? 'has-stage' : ''}`} data-participant-count={callParticipantCount || undefined} style={{ '--pc-call-columns': callGridColumns, '--pc-call-rows': callGridRows }}>
            {call.joined && call.channelId === channel.id ? <>{callStage && <div className="pc-call-stage"><video ref={(el) => { if (el && el.srcObject !== callStage.stream) el.srcObject = callStage.stream }} autoPlay muted playsInline /><span>{displayName(callStageProfile)}</span></div>}<div className="pc-call-participants"><div className={`pc-call-card ${call.speaking.local ? 'speaking' : ''}`}><Avatar profile={profile} size={74} /><span className="pc-call-name">{displayName(profile)}</span>{call.deafened && <div className="pc-call-muted" title="Áudio desativado" aria-label="Áudio desativado"><HeadphoneOff size={15} /></div>}{!call.deafened && (call.muted || call.serverMuted) && <div className={`pc-call-muted ${call.serverMuted ? 'moderated' : ''}`} title={call.serverMuted ? 'Silenciado pela moderação' : 'Microfone desativado'} aria-label={call.serverMuted ? 'Silenciado pela moderação' : 'Microfone desativado'}><MicOff size={15} /></div>}{!callStage && (call.screenStream || call.cameraStream) && <video ref={(el) => { const stream = call.screenStream || call.cameraStream; if (el && el.srcObject !== stream) el.srcObject = stream }} autoPlay muted playsInline />}</div>
            {callRemote.map((peer) => <div className={`pc-call-card ${call.speaking[peer.id] ? 'speaking' : ''}`} key={peer.id} onContextMenu={(event) => openCallModerationMenu(event, peer.id, channel.id)}>
              <Avatar profile={visibleMembers.find((item) => item.user_id === peer.id)?.profiles} size={74} />
              <span className="pc-call-name">{displayName(visibleMembers.find((item) => item.user_id === peer.id)?.profiles)}</span>
              {peer.deafened && !call.remoteServerMuted[peer.id] && <div className="pc-call-muted" title="Áudio desativado" aria-label="Áudio desativado"><HeadphoneOff size={15} /></div>}{!peer.deafened && (call.remoteMuted[peer.id] || call.remoteServerMuted[peer.id]) && <div className={`pc-call-muted ${call.remoteServerMuted[peer.id] ? 'moderated' : ''}`} title={call.remoteServerMuted[peer.id] ? 'Silenciado pela moderação' : 'Microfone desativado'} aria-label={call.remoteServerMuted[peer.id] ? 'Silenciado pela moderação' : 'Microfone desativado'}><MicOff size={15} /></div>}
              <audio ref={(el) => { if (!el) return; if (peer.stream && el.srcObject !== peer.stream) el.srcObject = peer.stream; const sink = readSettings().speakerId || ''; if (el.setSinkId && el.dataset.sinkId !== sink) { el.dataset.sinkId = sink; void el.setSinkId(sink).catch(() => {}) } }} autoPlay muted={call.deafened} data-settings-version={settingsVersion} />
              {!callStage && peer.videoActive !== false && peer.videoReady !== false && hasVideo(peer.stream) && <video ref={(el) => { if (el && el.srcObject !== peer.stream) el.srcObject = peer.stream }} autoPlay muted playsInline />}
            </div>)}</div></> : <div className="pc-voice-empty"><Volume2 size={30} /><h2>{call.connecting ? 'Conectando à chamada...' : 'Entre na chamada de voz'}</h2><p>{channel.name}</p><button className="primary-button" disabled={call.connecting || !can('connect')} onClick={() => void call.join(channel.id)}>{call.connecting ? 'Aguarde...' : can('connect') ? 'Entrar na chamada' : 'Você não pode entrar nesta chamada'}</button></div>}
          </div>
          {call.joined && call.channelId === channel.id && <div className="pc-call-actions"><DeferredScreen><CallControls call={call} onChange={onCallTabChange} onNotice={notify} /></DeferredScreen><button className="pc-call-hangup" onClick={() => void call.leave()} title="Encerrar chamada" aria-label="Encerrar chamada"><span className="pc-hangup-icon" aria-hidden="true" /></button></div>}
        </div>{voiceChatOpen && VoiceChatPanel()}</div>
          : <div className="chat pc-chat"><div className="chat-head pc-chat-head"><button className="pc-mobile-menu" title="Canais" onClick={() => setMobileNav(true)}><Menu size={20} /></button><Hash size={21} /><b className="chat-title">{channel?.name || 'Selecione um canal'}</b><span className="chat-topic">{server?.name}</span><div className="pc-head-spacer" /><button className="pc-icon" title="Notificações" onClick={() => notify('Configurações de notificação disponíveis por canal.')}><Bell size={19} /></button><button className={`pc-icon ${pinnedPanelOpen ? 'active' : ''}`} title="Mensagens fixadas" aria-label="Mensagens fixadas" aria-pressed={pinnedPanelOpen} onClick={() => setPinnedPanelOpen((open) => !open)}><Pin size={19} /></button><button className="pc-icon" title="Membros" aria-pressed={showMembers} onClick={() => setShowMembers(!showMembers)}><Users size={19} /></button><div className="pc-search"><Search size={16} /><SearchBar icon={false} placeholder={`Buscar em ${server?.name || 'Vision X'}`} value={search} onValueChange={setSearch} /></div>{pinnedPanelOpen && <div className="pc-pinned-panel"><header><Pin size={16} /><strong>Mensagens fixadas</strong></header>{pinnedMessageIds.length ? pinnedMessageIds.map((id) => { const pinned = messages.find((item) => item.id === id); return pinned ? <button type="button" key={id} onClick={() => { setPinnedPanelOpen(false); document.getElementById(`message-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}><span>{displayName(pinned.profiles)}</span><small>{pinned.content || pinned.attachment_name || 'Mensagem com anexo'}</small></button> : null }) : <p>Este canal não tem mensagens fixadas.</p>}</div>}</div>
            <div key={channelId || 'empty-channel'} className="messages pc-messages"><div className="pc-chat-intro"><div className="pc-intro-symbol"><Hash size={27} /></div><h1>Bem-vindo a #{channel?.name || 'geral'}!</h1><p>Este é o começo deste canal.</p></div><div className={`pc-messages-content ${filteredMessages.length ? 'has-content' : ''}`}>{filteredMessages.map((item, index) => {
              const votes = item.pollVotes || []
              const ownVote = votes.find((vote) => vote.user_id === user?.id)?.option_id
              const isEmojiAttachment = item.attachment_kind === 'sticker' && item.attachment_name?.startsWith('emoji-')
              const defaultContent = item.attachment_kind === 'photo' ? 'Foto' : isEmojiAttachment ? 'Emoji' : item.attachment_kind === 'sticker' ? 'Figurinha' : item.attachment_name
              const hideAnnouncement = hideAnnouncementContent && (channel?.is_announcement || String(channel?.name || '').toLocaleLowerCase('pt-BR') === 'avisos') && item.kind !== 'poll'
              const reactionGroups = groupMessageReactions(item.reactions)
              return <article id={`message-${item.id}`} key={item.id} className={`msg pc-message ${pinnedMessageIds.includes(item.id) ? 'is-pinned' : ''}`} style={{ '--message-index': Math.min(index, 12) }} onPointerDown={(event) => startMessagePress(event, item)} onPointerUp={cancelMessagePress} onPointerCancel={cancelMessagePress} onPointerLeave={cancelMessagePress} onContextMenu={(event) => { if (!item.attachment_kind && reactionGroups.length > 0) openMessageMenu(event, item) }}><button type="button" className="pc-message-author-avatar" aria-label={`Abrir perfil de ${displayName(item.profiles)}`} onClick={(event) => toggleMemberPreview(event, item.author_id)}><Avatar profile={item.profiles} size={38} showPresence={false} /></button><div><div className="pc-message-meta"><button type="button" aria-label={`Abrir perfil de ${displayName(item.profiles)}`} onClick={(event) => toggleMemberPreview(event, item.author_id)}>{displayName(item.profiles)}</button>{pinnedMessageIds.includes(item.id) && <Pin size={12} title="Mensagem fixada" />}<time>{formatTime(item.created_at)}</time></div>
                {item.kind === 'poll' ? <div className="pc-poll"><strong>{item.content}</strong><div className="pc-poll-options">{(item.pollOptions || []).map((option) => { const count = votes.filter((vote) => vote.option_id === option.id).length; const percent = votes.length ? Math.round(count / votes.length * 100) : 0; return <button key={option.id} type="button" className={ownVote === option.id ? 'selected' : ''} aria-pressed={ownVote === option.id} disabled={votingPollId === item.id} onClick={() => votePoll(item.id, option.id, ownVote)}><span className="pc-poll-option-fill" style={{ width: `${percent}%` }} /><span className="pc-poll-option-label">{option.label}</span><span className="pc-poll-option-count">{percent}%</span></button> })}</div><small>{votes.length} {votes.length === 1 ? 'voto' : 'votos'} · Escolha uma opção para votar</small></div> : <>
                  {item.attachment_kind === 'sticker' && item.attachmentUrl && <img className={`pc-message-sticker ${isEmojiAttachment ? 'pc-message-emoji' : ''}`} src={item.attachmentUrl} alt={isEmojiAttachment ? item.attachment_name.slice(6) : item.attachment_name || 'Figurinha'} loading="lazy" />}
                  {item.attachment_kind === 'photo' && item.attachmentUrl && <a className="pc-message-photo" href={item.attachmentUrl} target="_blank" rel="noopener noreferrer"><img src={item.attachmentUrl} alt={item.attachment_name || 'Foto enviada'} loading="lazy" /></a>}
                  {item.attachment_kind === 'document' && item.attachmentUrl && <a className="pc-message-document" href={item.attachmentUrl} target="_blank" rel="noopener noreferrer"><FileText size={23} /><span>{item.attachment_name}</span><small>{item.attachment_size ? `${Math.max(1, Math.round(item.attachment_size / 1024))} KB` : ''}</small></a>}
                  {item.attachment_path && !item.attachmentUrl && <p>Não foi possível abrir este arquivo.</p>}
                  {item.attachment_kind !== 'sticker' && (!item.attachment_path || item.content !== defaultContent) && (hideAnnouncement ? <p className="pc-announcement-hidden">Conteúdo do aviso oculto</p> : inviteCodeFromText(item.content) ? <ServerInviteCard preview={invitePreviews[inviteCodeFromText(item.content)]} isMember={serverInviteIsMember(invitePreviews[inviteCodeFromText(item.content)], servers)} onJoin={joinServer} onOpen={(targetId) => { setServerId(targetId); setHomeOpen(false); setMobileNav(false) }} /> : <p>{item.content}{item.edited_at && <small className="pc-message-edited"> (editada)</small>}</p>)}
                </>}{reactionGroups.length > 0 && <div className="pc-message-reactions">{reactionGroups.map((reaction) => <button type="button" key={reaction.emoji} className={reaction.users.includes(user?.id) ? 'active' : ''} aria-pressed={reaction.users.includes(user?.id)} disabled={!can('add_reactions')} onClick={() => toggleMessageReaction(item, reaction.emoji)}><span>{reaction.emoji}</span>{reaction.users.length}</button>)}</div>}</div><div className="pc-message-actions" role="toolbar" aria-label="Ações da mensagem">{can('add_reactions') && quickReactions.map((emoji) => <button type="button" className="pc-message-quick-reaction" key={emoji} title={`Reagir com ${emoji}`} aria-label={`Reagir com ${emoji}`} onClick={() => toggleMessageReaction(item, emoji)}>{emoji}</button>)}{item.author_id === user?.id && <button type="button" title="Editar mensagem" aria-label="Editar mensagem" onClick={() => editMessage(item)}><Pencil size={15} /></button>}<button type="button" title="Responder" aria-label="Responder" onClick={() => replyToMessage(item)}><Reply size={16} /></button>{(item.author_id === user?.id || can('manage_messages')) && <button type="button" className="danger" title="Excluir mensagem" aria-label="Excluir mensagem" onClick={() => deleteMessage(item)}><Trash2 size={15} /></button>}<button type="button" className="pc-message-menu-trigger" title="Mais opções" aria-label="Mais opções da mensagem" aria-expanded={messageMenu?.item?.id === item.id} onClick={(event) => openMessageMenu(event, item)}><MoreHorizontal size={16} /></button></div></article>
            })}<div ref={messageEndRef} /></div></div>
            <form className="pc-composer" onSubmit={submitMessage} onClick={(event) => event.stopPropagation()}>
              {selectedAttachment && <div className="pc-attachment-chip"><span>{selectedAttachment.kind === 'photo' ? <ImageIcon size={16} /> : <FileText size={16} />}{selectedAttachment.file.name}</span><button type="button" aria-label="Remover anexo" onClick={() => setSelectedAttachment(null)}><X size={15} /></button></div>}
              <div className="pc-attachment-anchor"><button type="button" title="Anexos" aria-label="Anexos" aria-haspopup="menu" aria-expanded={attachmentMenuOpen} disabled={!can('attach_files') && !can('create_polls')} onClick={() => setAttachmentMenuOpen((open) => !open)}><Plus size={20} /></button>
                {attachmentMenuOpen && <div className="pc-attachment-menu" role="menu" aria-label="Anexos">{can('attach_files') && <button type="button" role="menuitem" onClick={() => { setAttachmentMenuOpen(false); photoInputRef.current?.click() }}><ImageIcon size={18} /> Foto</button>}{can('create_polls') && <button type="button" role="menuitem" onClick={() => { setAttachmentMenuOpen(false); setPollOpen(true) }}><ListChecks size={18} /> Enquete</button>}{can('attach_files') && <button type="button" role="menuitem" onClick={() => { setAttachmentMenuOpen(false); documentInputRef.current?.click() }}><FileText size={18} /> Documentos</button>}</div>}
                <input ref={photoInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(event) => chooseAttachment(event, 'photo')} />
                <input ref={documentInputRef} type="file" accept=".pdf,.doc,.docx,.txt,.odt,.rtf" hidden onChange={(event) => chooseAttachment(event, 'document')} />
              </div>
              <textarea ref={composerInputRef} value={draft} maxLength={4000} spellCheck={readSettings().spellcheck} disabled={!can('send_messages')} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submitMessage() } }} placeholder={can('send_messages') ? `Conversar em # ${channel?.name || 'canal'}` : 'Você não tem permissão para enviar mensagens neste canal'} rows={1} /><button type="button" className="pc-expr-trigger" title="Figurinhas" aria-label="Figurinhas" disabled={!can('send_messages')} onClick={(event) => openExpressionPicker(event, 'sticker')}><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-face-slightly-smiling-plus preview-icon"><path d="M13.267 2.08a10 10 0 108.653 8.653"/><path d="M15 10V9"/><path d="M16 5h6"/><path d="M16.472 15a6 6 0 01-8.943 0"/><path d="M19 2v6"/><path d="M9 10V9"/></svg></button><button type="submit" title="Enviar" disabled={!can('send_messages') || sendingMessage || (!draft.trim() && !selectedAttachment)}><Send size={18} /></button>
            </form>
          </div>}
      </main>

      {showMembers && !callViewOpen && <aside className={`members pc-members ${showMembers ? 'mobile-open' : ''}`}><h3>MEMBROS — {activeMembers.length}</h3>{activeMembers.map((item) => <button key={item.user_id} className={`pc-member ${memberPreview?.fromMembers && memberPreview?.userId === item.user_id ? 'selected' : ''}`} aria-expanded={memberPreview?.fromMembers && memberPreview?.userId === item.user_id} onClick={(event) => toggleMemberPreview(event, item.user_id, 'left')}><Avatar profile={item.profiles} size={33} /><span><b>{displayName(item.profiles)}</b><small className="pc-member-recado">{activeActivity(item.profiles, recadoNow)?.details || (activeRecado(item.profiles, recadoNow) ? `${item.profiles?.custom_status_emoji || ''} ${activeRecado(item.profiles, recadoNow)}`.trim() : item.profiles?.status === 'idle' ? 'Ausente' : item.profiles?.status === 'dnd' ? 'Não perturbe' : item.profiles?.status === 'invisible' ? 'Invisível' : 'Disponível')}</small></span></button>)}</aside>}
    </div>

    {previewMember && renderMemberProfileCard(previewMember, { style: { left: memberPreview.left, top: memberPreview.top }, onClose: () => setMemberPreview(null), onShowProfile: () => { setMemberPreview(null); setHomeOpen(true); setHomeSectionRequest({ id: Date.now(), section: 'profile', personId: previewMember.user_id }) } })}

    {profileOpen && <div className={`pc-profile-pop ${profileAppearance.decoration ? 'has-store-decoration' : ''}`} style={{ '--profile-pop-bg': profileAppearance.theme, '--profile-pop-banner': profileAppearance.banner, '--pc-profile-decoration': profileAppearance.decoration ? `url("${profileAppearance.decoration.assetUrl}")` : 'none', '--pc-profile-decoration-accent': profileAppearance.decoration?.accent || '#c8d5ff' }} onClick={(event) => event.stopPropagation()}>
      <div className="pc-profile-pop-scroll">
      <div className="pc-profile-banner" style={profileAppearance.decoration?.type === 'banner' ? { backgroundImage: `url("${profileAppearance.decoration.assetUrl}")` } : profile?.banner_url ? { backgroundImage: `url("${profile.banner_url}")` } : undefined} />
      {profileAppearance.decoration && profileAppearance.decoration.type === 'effect' && <img className="pc-profile-effect-decoration" src={profileAppearance.decoration.assetUrl} alt="" aria-hidden="true" />}
      <div className="pc-profile-body"><div className="pc-profile-avatar-row"><span className="pc-profile-avatar-stage"><Avatar profile={profile} size={72} showPresence={false} freezeGif={false} />{profileAppearance.decoration && (profileAppearance.decoration.type === 'avatar' || profileAppearance.decoration.type === 'bundle') && <img src={profileAppearance.decoration.assetUrl} alt="" aria-hidden="true" />}</span>{recadoEnabled ? <button type="button" className={`pc-profile-recado pc-recado-bubble ${currentRecado || profileAppearance.thought ? 'has-recado' : ''}`} onClick={() => setRecadoOpen(true)}>{currentRecado ? profile?.custom_status_emoji && <span className="pc-recado-emoji" aria-hidden="true">{profile.custom_status_emoji}</span> : profileAppearance.thought ? null : <span className="pc-recado-plus"><Plus size={12} /></span>}<span className="pc-recado-text">{currentRecado || profileAppearance.thought || 'Adicionar recado'}</span></button> : profileAppearance.thought && <div className="pc-profile-recado pc-recado-bubble has-recado"><span className="pc-recado-text">{profileAppearance.thought}</span></div>}</div><div className="pc-profile-name-row"><h2 style={{ fontWeight: profileAppearance.style === 'normal' ? 500 : 800, fontStyle: profileAppearance.style === 'italic' ? 'italic' : 'normal', letterSpacing: profileAppearance.style === 'spaced' ? '2px' : undefined }}>{displayName(profile)}</h2></div><p className="pc-profile-username"><span>{profile?.username || ''}</span>{profileAppearance.pronouns && <span className="pc-profile-pronouns"><span className="pc-profile-separator">•</span>{profileAppearance.pronouns}</span>}{profileAppearance.region && <button type="button" className="pc-profile-tag" style={tagStyle(serverTagInfo(profileAppearance.region))} aria-label={`Editar tag ${profileAppearance.region}`} onClick={() => { setProfileOpen(false); setStatusMenuOpen(false); setProfileEditorOpen(true) }}><span>{[serverTagInfo(profileAppearance.region)?.tag_badge, profileAppearance.region].filter(Boolean).join(' ')}</span></button>}</p>
        {profileAppearance.bio && <div className="pc-profile-detail"><strong>Bio</strong><p>{profileAppearance.bio}</p></div>}
        {activeActivity(profile, recadoNow) && <div className="pc-profile-detail"><strong>Atividade</strong><ActivityCard activity={activeActivity(profile, recadoNow)} /></div>}
        {profileAppearance.music && <div className="pc-profile-detail pc-profile-music"><strong>Música</strong><ProfileMusicPlayer key={`${profileAppearance.music.provider}:${profileAppearance.music.spotifyId || profileAppearance.music.videoId}`} music={profileAppearance.music} ownerName={displayName(profile)} showSpotifyActions={false} /></div>}
        {profileAppearance.activity.length > 0 && <div className="pc-profile-detail"><strong>Atividades</strong>{profileAppearance.activity.map((item, index) => <p key={`${item.name}-${index}`}>{item.name}{item.date && <small> · {item.date}</small>}</p>)}</div>}
        <div className="pc-profile-actions">
          <button onClick={() => { setProfileOpen(false); setStatusMenuOpen(false); setProfileEditorOpen(true) }}><span className="pc-profile-action-icon"><Settings size={16} /></span>Editar perfil</button>
          <button type="button" className="pc-status-action-button" aria-haspopup="menu" aria-expanded={statusMenuOpen} onClick={() => setStatusMenuOpen((open) => !open)}><span className="pc-profile-action-icon" aria-hidden="true"><span className={`pc-dot ${profile?.status || 'online'}`} /></span>{statusLabels[profile?.status] || 'Disponível'}<ChevronRight size={16} /></button>
          {statusMenuOpen && <div className="pc-status-menu" role="menu" aria-label="Status">
            {[['online', 'Disponível'], ['idle', 'Ausente'], ['dnd', 'Não Perturbe'], ['invisible', 'Invisível']].filter(([status]) => status !== (profile?.status || 'online')).map(([status, title]) => <button key={status} type="button" role="menuitem" onClick={() => { setStatusMenuOpen(false); rememberAutoAway(false); updateStatus(status) }}>
              <span className="pc-status-icon-slot" aria-hidden="true">{status === 'idle' ? <svg className="pc-status-icon idle" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" /></svg> : status === 'dnd' ? <span className="pc-status-icon dnd"><span /></span> : <span className={`pc-dot ${status}`} />}</span>
              {title}</button>)}
          </div>}
          <button type="button" ref={accountTrigger} aria-controls="account-switch-menu" aria-expanded={accountMenuOpen} onClick={() => { setAccountMenuOpen((open) => !open); setStatusMenuOpen(false) }}><span className="pc-profile-action-icon" aria-hidden="true"><ArrowLeftRight size={16} /></span>Mudar de conta<ChevronRight className="pc-account-chevron" size={16} /></button>

        </div>
      </div>
      </div>
    </div>}
          {profileOpen && accountMenuOpen && <div ref={accountFlyout} id="account-switch-menu" className="pc-profile-actions pc-account-switch-menu" onClick={(event) => event.stopPropagation()}>
            {accountList.map((account) => <button type="button" key={account.id} disabled={accountBusy} onClick={() => activateAccount(account)}><Avatar profile={{ display_name: account.name, avatar_url: account.avatarUrl }} size={25} showPresence={false} freezeGif /><span>{account.name}</span>{account.id === user?.id && <span className="pc-account-check">✓</span>}</button>)}
            <button type="button" className="pc-account-manage-link" onClick={() => { setAccountsModalOpen(true); setAccountMenuOpen(false); setProfileOpen(false) }}>Gerenciar contas</button>
          </div>}
    {accountsModalOpen && <div className="pc-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setAccountsModalOpen(false); setAccountOptionsId(null) } }} onClick={(event) => event.stopPropagation()}><section className="pc-modal pc-accounts-modal" role="dialog" aria-modal="true" aria-labelledby="pc-accounts-title"><div className="pc-modal-head"><h2 id="pc-accounts-title">Gerenciar contas</h2><button type="button" aria-label="Fechar" onClick={() => { setAccountsModalOpen(false); setAccountOptionsId(null) }}><X size={20} /></button></div><p>Troque de contas, entre ou saia.</p><div className="pc-accounts-list">{accountList.map((account) => <div className="pc-account-row" key={account.id}><button type="button" className="pc-account-identity" disabled={accountBusy} onClick={() => activateAccount(account)}><Avatar profile={{ display_name: account.name, avatar_url: account.avatarUrl }} size={40} showPresence={false} freezeGif /><span><strong>{account.name}</strong><small>{account.id === user?.id ? 'Conta ativa' : 'Trocar para esta conta'}</small></span></button><button type="button" className="pc-account-options-trigger" aria-label={`Opções de ${account.name}`} aria-expanded={accountOptionsId === account.id} onClick={() => setAccountOptionsId((id) => id === account.id ? null : account.id)}><MoreHorizontal size={22} /></button>{accountOptionsId === account.id && <div className="pc-account-options"><button type="button" disabled={accountBusy} onClick={() => removeAccount(account)}>Sair</button></div>}</div>)}</div><button type="button" className="pc-add-account" onClick={() => { setAccountsModalOpen(false); setAddingAccount(true) }}>Adicionar uma conta</button></section></div>}
    {recadoOpen && <RecadoDialog profile={profile} now={recadoNow} onClose={() => setRecadoOpen(false)} onSave={saveRecado} />}
    {pollOpen && <div className="pc-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPollOpen(false) }} onClick={(event) => event.stopPropagation()}><form className="pc-modal pc-poll-modal" onSubmit={createPoll}><div className="pc-modal-head"><h2>Criar enquete</h2><button type="button" aria-label="Fechar" onClick={() => setPollOpen(false)}><X size={19} /></button></div><p>Publique uma pergunta para os membros votarem.</p><label>Pergunta<input autoFocus required maxLength={180} value={pollQuestion} onChange={(event) => setPollQuestion(event.target.value)} placeholder="Qual é a sua pergunta?" /></label>{pollOptions.map((option, index) => <label key={index}>Opção {index + 1}<input required maxLength={100} value={option} onChange={(event) => setPollOptions((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder={`Resposta ${index + 1}`} /></label>)}{pollOptions.length < 5 && <button type="button" className="pc-poll-add" onClick={() => setPollOptions((current) => [...current, ''])}><Plus size={16} /> Adicionar opção</button>}<footer><button type="button" onClick={() => setPollOpen(false)}>Cancelar</button><button type="submit" className="primary-button" disabled={creatingPoll}>{creatingPoll ? 'Publicando...' : 'Publicar enquete'}</button></footer></form></div>}
    {callModerationMenu && <div className="pc-context pc-call-moderation-menu" style={{ left: callModerationMenu.x, top: callModerationMenu.y }} onClick={(event) => event.stopPropagation()}>
      <button onClick={async () => {
        const { targetId, targetChannel } = callModerationMenu
        const shouldMute = !call.remoteServerMuted[targetId]
        setCallModerationMenu(null)
        if (await call.moderateMute(targetId, targetChannel, shouldMute)) notify(shouldMute ? 'Usuário silenciado na chamada' : 'Microfone liberado na chamada')
      }}>{call.remoteServerMuted[callModerationMenu.targetId] ? 'Permitir falar na chamada' : 'Silenciar na chamada'}</button>
    </div>}
    {context && <div className="pc-context pc-channel-context" style={{ left: Math.max(4, context.x), top: Math.max(4, context.y), maxHeight: `calc(100dvh - ${Math.max(4, context.y) + 4}px)`, overflowY: 'auto' }} onClick={(event) => event.stopPropagation()}>
      <button onClick={() => channelAction('read', context.channel)}>Marcar como lida</button>
      <button onClick={() => channelAction('invite', context.channel)}>Convite para o canal</button><hr />
      {mutedChannels.includes(context.channel.id)
        ? <button onClick={() => changeMute(context.channel.id, null)}>Reativar canal</button>
        : <button aria-expanded={!!context.mute} onClick={() => setContext({ ...context, alerts: false, mute: !context.mute })}>Silenciar canal<ChevronRight size={15} style={{ transform: context.mute ? 'rotate(90deg)' : undefined }} /></button>}
      {context.mute && <fieldset className="pc-alert-options" aria-label="Duração do silêncio">
        {muteChoices.map(([minutes, label]) => <button key={minutes} onClick={() => changeMute(context.channel.id, minutes)}>{label}</button>)}
      </fieldset>}
      <button aria-expanded={!!context.alerts} onClick={() => setContext({ ...context, mute: false, alerts: !context.alerts })}>
        <span>Config. de notificação<small className="pc-alert-caption">{alertLabels[channelAlerts(user?.id, context.channel.id) === 'inherit' ? (readSettings().mentionsOnly ? 'mentions' : 'all') : channelAlerts(user?.id, context.channel.id)]}</small></span>
        <ChevronRight size={15} style={{ transform: context.alerts ? 'rotate(90deg)' : undefined }} />
      </button>
      {context.alerts && <fieldset className="pc-alert-options" aria-label="Notificações do canal">
        {Object.entries(alertLabels).map(([value, label]) => <label key={value}>
          <span>{label}{value === 'inherit' && <small className="pc-alert-caption">{alertLabels[readSettings().mentionsOnly ? 'mentions' : 'all']}</small>}</span>
          <input type="radio" name="channel-alert" checked={channelAlerts(user?.id, context.channel.id) === value} onChange={() => {
            localStorage.setItem(alertKey(user?.id, context.channel.id), value)
            setContext({ ...context, alerts: false })
          }} />
        </label>)}
      </fieldset>}<hr />
      {can('manage_channels') && <><button onClick={() => channelAction('edit', context.channel)}>Editar canal</button><button onClick={() => channelAction('duplicate', context.channel)}>Duplicar canal</button><button onClick={() => { setContext(null); setDialog({ kind: 'channel', type: isCinemaChannel(context.channel) ? 'cinema' : context.channel.type, value: isCinemaChannel(context.channel) ? 'Modo Cinema' : '' }) }}>Criar canal de {isCinemaChannel(context.channel) ? 'cinema' : context.channel.type === 'voice' ? 'voz' : 'texto'}</button><button className="danger" onClick={() => channelAction('delete', context.channel)}>Excluir canal</button></>}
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
