import { lazy, Suspense, useMemo, useRef, useState, useEffect } from 'react'
import {
  Bell, Bookmark, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Compass, Copy, FileText, Film, Heart, Home, Image as ImageIcon,
  ListChecks, MessageCircle, MoreHorizontal, Paperclip, Phone, Search, Send, Share2, Smile,
  Plus, Users, Video, X, Pause, Play, Volume2, VolumeX, Maximize2,
} from 'lucide-react'
import { hasSupabase, supabase } from './supabase'
import { inviteCodeFromText, serverInviteIsMember } from './serverInvite.js'
import ServerInviteCard from './ServerInviteCard.jsx'
import UserDock from './UserDock.jsx'
import { adjacentStory, readStoryInteractions, saveStoryInteractions, storyId } from './storyInteractions.js'
import { useAvatarImage } from './avatarImage.js'
import SearchField from './SearchField.jsx'
import { autoResizeTextarea } from './autoResize.js'
import { createSignedUrlCached, directConversationKey, fetchInvitePreviewsCached, fetchProfilesCached } from './queryCache.js'
import { deletePostMedia, loadPostMedia, savePostMedia, serializePosts } from './postMediaStorage.js'
import './home-hub.css'
import './friends.css'

const sectionLabels = { feed: 'Pulse X', discover: 'Descobrir', friends: 'Amigos', saved: 'Salvos', events: 'Eventos' }
const storageKey = (id) => `polcord.home.posts.${id || 'local'}`
const directSummaryCache = new Map()
const directHistoryCache = new Map()
const ExpressionPicker = lazy(() => import('./ExpressionPicker.jsx'))

function nameOf(person) { return person?.display_name || person?.username || 'Usuário' }
function initials(person) { return nameOf(person).split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() }
function directExpressionToken(item) {
  if ((!item?.url && !item?.storage_path) || !item?.expressionType) return null
  return `[[polcord-expression|${item.expressionType}|${encodeURIComponent(item.url || '')}|${encodeURIComponent(item.name || item.expressionType)}|${encodeURIComponent(item.storage_path || '')}]]`
}
function parseDirectExpression(value) {
  const match = String(value || '').match(/^\[\[polcord-expression\|([^|]+)\|([^|]*)\|([^|\]]+)(?:\|([^\]]*))?\]\]$/)
  if (!match) return null
  return { type: match[1], url: decodeURIComponent(match[2]), name: decodeURIComponent(match[3]), storagePath: decodeURIComponent(match[4] || '') }
}
function Avatar({ person, size = 40, showPresence = false }) {
  const imageUrl = useAvatarImage(person?.avatar_url)
  return <span className="pc-hub-avatar" style={{ width: size, height: size }}>{imageUrl ? <img src={imageUrl} alt="" /> : initials(person)}{showPresence && person?.status && <i className={`pc-hub-presence ${person.status}`} />}</span>
}
function DirectExpression({ expression }) {
  const [src, setSrc] = useState(expression.url || '')
  const [failed, setFailed] = useState(!expression.url)
  const retriedRef = useRef(false)
  const storageRef = useMemo(() => {
    if (expression.storagePath) return { bucket: expression.type === 'sticker' ? 'server-stickers' : 'server-emojis', path: expression.storagePath }
    try {
      const url = new URL(expression.url)
      const marker = '/storage/v1/object/sign/'
      const start = url.pathname.indexOf(marker)
      if (start < 0) return null
      const value = url.pathname.slice(start + marker.length)
      const separator = value.indexOf('/')
      if (separator < 0) return null
      return { bucket: decodeURIComponent(value.slice(0, separator)), path: decodeURIComponent(value.slice(separator + 1)) }
    } catch { return null }
  }, [expression.storagePath, expression.type, expression.url])
  const refreshUrl = async () => {
    if (!supabase || !storageRef) return false
    const signedUrl = await createSignedUrlCached(supabase, storageRef.bucket, storageRef.path, 3600)
    if (!signedUrl) return false
    setSrc(signedUrl)
    setFailed(false)
    return true
  }
  useEffect(() => {
    retriedRef.current = false
    setSrc(expression.url || '')
    setFailed(!expression.url)
    if (!expression.url) void refreshUrl()
  }, [expression.name, expression.storagePath, expression.type, expression.url])
  const handleError = () => {
    if (retriedRef.current) { setFailed(true); return }
    retriedRef.current = true
    void refreshUrl().then((refreshed) => { if (!refreshed) setFailed(true) }).catch(() => setFailed(true))
  }
  return <div className={`pc-hub-direct-expression ${expression.type === 'sticker' ? 'is-sticker' : ''} ${failed ? 'is-fallback' : ''}`}>{!failed && src && <img src={src} alt="" onError={handleError} />}{failed && <span className="pc-hub-direct-expression-fallback">:{expression.name}:</span>}</div>
}

function DirectAttachment({ message }) {
  const [url, setUrl] = useState(message.attachment_url || '')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!message.attachment_path || !supabase) return undefined
    let active = true
    void createSignedUrlCached(supabase, 'direct-attachments', message.attachment_path, 1800).then((signed) => {
      if (!active) return
      if (signed) setUrl(signed)
      else setFailed(true)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [message.attachment_path])
  if (!url) return <span className="pc-hub-direct-file">{failed ? 'Anexo indisponível' : 'Carregando anexo…'}</span>
  if (message.attachment_mime?.startsWith('image/')) return <a className="pc-hub-direct-image" href={url} target="_blank" rel="noreferrer" aria-label={`Abrir ${message.attachment_name || 'imagem'}`}><img src={url} alt={message.attachment_name || 'Imagem enviada'} /></a>
  return <a className="pc-hub-direct-file" href={url} target="_blank" rel="noreferrer"><Paperclip size={16} />{message.attachment_name || 'Abrir anexo'}</a>
}
function useViewportAutoplay(videoRef, enabled) {
  useEffect(() => {
    if (!enabled || !videoRef.current || typeof IntersectionObserver === 'undefined') return undefined
    const video = videoRef.current
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
        video.muted = true
        void video.play().catch(() => {})
      } else {
        video.pause()
      }
    }, { threshold: [0, 0.5, 1] })
    observer.observe(video)
    return () => { observer.disconnect(); video.pause() }
  }, [videoRef, enabled])
}

function ViewportAutoplayVideo({ src, label }) {
  const videoRef = useRef(null)
  useViewportAutoplay(videoRef, true)
  return <video ref={videoRef} src={src} autoPlay muted loop playsInline preload="metadata" aria-label={label} />
}

function GlassVideoPlayer({ src, label = 'Vídeo', className = '', autoPlay = true }) {
  const shouldAutoplay = autoPlay && !label.toLowerCase().includes('pré-visualização')
  const shouldLoop = !label.toLowerCase().includes('pré-visualização')
  const videoRef = useRef(null)
  const [playing, setPlaying] = useState(shouldAutoplay)
  const [muted, setMuted] = useState(shouldAutoplay)
  const [progress, setProgress] = useState(0)
  const [duration, setDuration] = useState(0)
  const [controlsVisible, setControlsVisible] = useState(false)
  const controlsTimer = useRef(null)
  useViewportAutoplay(videoRef, shouldAutoplay)
  const revealControls = () => {
    setControlsVisible(true)
    window.clearTimeout(controlsTimer.current)
    controlsTimer.current = window.setTimeout(() => setControlsVisible(false), 1400)
  }
  useEffect(() => () => window.clearTimeout(controlsTimer.current), [])
  const togglePlayback = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) { void video.play(); setPlaying(true) } else { video.pause(); setPlaying(false) }
  }
  const formatTime = (value) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`
  return <div className={`pc-glass-video ${controlsVisible ? 'controls-visible' : ''} ${className}`} onPointerMove={revealControls} onPointerLeave={() => { window.clearTimeout(controlsTimer.current); setControlsVisible(false) }}>
    <video ref={videoRef} src={src} autoPlay={shouldAutoplay} muted={muted} loop={shouldLoop} playsInline preload="metadata" aria-label={label} onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)} onTimeUpdate={(event) => setProgress(event.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
    <div className="pc-glass-video-controls" aria-hidden={!controlsVisible}>
      <button type="button" onClick={togglePlayback} aria-label={playing ? 'Pausar vídeo' : 'Reproduzir vídeo'}>{playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}</button>
      <input type="range" min="0" max={duration || 0} step="0.01" value={Math.min(progress, duration || 0)} onChange={(event) => { const value = Number(event.target.value); if (videoRef.current) videoRef.current.currentTime = value; setProgress(value) }} aria-label="Progresso do vídeo" />
      <span>{formatTime(progress)} / {formatTime(duration)}</span>
      <button type="button" onClick={() => setMuted((value) => !value)} aria-label={muted ? 'Ativar som' : 'Silenciar vídeo'}>{muted ? <VolumeX /> : <Volume2 />}</button>
      <button type="button" onClick={() => videoRef.current?.requestFullscreen?.()} aria-label="Tela cheia"><Maximize2 /></button>
    </div>
  </div>
}
const TEST_POST_IDS = new Set(['polcord-welcome', 'polcord-community'])
function seedPosts() {
  return []
}
function readPosts(profile) {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey(profile?.id)) || 'null')
    const posts = Array.isArray(stored) ? stored.filter((post) => !TEST_POST_IDS.has(post?.id)) : seedPosts(profile)
    return posts
  }
  catch { return seedPosts(profile) }
}

export default function HomeHub({ profile, profileDecoration = null, members, servers = [], messages, requestedSection, onRequestedSectionHandled, onNotice, renderMemberProfileCard, friendIds = new Set(), blockedIds = new Set(), sentRequests = new Set(), incomingRequests = new Set(), pendingRequests = [], onSendFriendRequest, onRespondFriendRequest, onCancelFriendRequest, onToggleBlock, onUnreadChange, onOpenProfile, onOpenSettings, onJoinServer, onOpenServer, call, callChannelName, onOpenCall, soundboardOpen, soundboardVolume, soundboardTriggerRef, onToggleSoundboard }) {
  const [dmProfiles, setDmProfiles] = useState([])
  const people = useMemo(() => {
    const seen = new Set(), rows = [profile, ...dmProfiles, ...(members || []).map((item) => item.profiles)].filter(Boolean)
    return rows.filter((person) => { const key = person.id || person.username || nameOf(person); if (seen.has(key)) return false; seen.add(key); return true })
  }, [profile, members, dmProfiles])
  const [section, setSection] = useState('feed')
  const [sectionMenuOpen, setSectionMenuOpen] = useState(false)
  const [topMenuOpen, setTopMenuOpen] = useState(null)
  const [mobilePublishOpen, setMobilePublishOpen] = useState(false)
  const [publishStep, setPublishStep] = useState('choose')
  const [exploreQuery, setExploreQuery] = useState('')
  const [exploreSearchOpen, setExploreSearchOpen] = useState(false)
  const [selectedPerson, setSelectedPerson] = useState(null)
  const [selectedProfile, setSelectedProfile] = useState(null)
  const [selectedPostId, setSelectedPostId] = useState(null)
  const [directDraft, setDirectDraft] = useState('')
  const [directAttachment, setDirectAttachment] = useState(null)
  const directFileInput = useRef(null)
  useEffect(() => { setDirectAttachment(null) }, [selectedPerson?.id])
  const [expressionPicker, setExpressionPicker] = useState(null)
  useEffect(() => {
    if (!expressionPicker) return undefined
    const closeOnOutsidePointer = (event) => {
      if (!(event.target instanceof Element) || !event.target.closest('.xp-pop, .pc-hub-direct-expression-trigger')) setExpressionPicker(null)
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [expressionPicker])
  const [directMessages, setDirectMessages] = useState([])
  const [directSummaries, setDirectSummaries] = useState([])
  const [invitePreviews, setInvitePreviews] = useState({})
  const [sendingDirect, setSendingDirect] = useState(false)
  const [draft, setDraft] = useState('')
  const hubComposerRef = useRef(null)
  useEffect(() => { autoResizeTextarea(hubComposerRef.current) }, [draft])
  const [audience, setAudience] = useState('Público')
  const [attachment, setAttachment] = useState(null)
  useEffect(() => () => {
    if (attachment?.url?.startsWith('blob:')) URL.revokeObjectURL(attachment.url)
  }, [attachment?.url])
  const [posts, setPosts] = useState(() => readPosts(profile, people))
  useEffect(() => {
    let active = true
    const stored = readPosts(profile)
    void Promise.all(stored.map(async (post) => {
      const media = post.attachment
      if (!media || !['image', 'video'].includes(media.kind)) return null
      try {
        if (media.mediaKey) {
          const blob = await loadPostMedia(media.mediaKey)
          return blob ? { id: post.id, mediaKey: media.mediaKey, url: URL.createObjectURL(blob) } : null
        }
        if (media.url?.startsWith('data:')) {
          const blob = await fetch(media.url).then((response) => response.blob())
          await savePostMedia(post.id, blob)
          return { id: post.id, mediaKey: post.id, url: URL.createObjectURL(blob) }
        }
      } catch { /* Mantém a publicação mesmo se a mídia antiga não puder ser recuperada. */ }
      return null
    })).then((loaded) => {
      if (!active) { loaded.forEach((item) => item?.url && URL.revokeObjectURL(item.url)); return }
      const byId = new Map(loaded.filter(Boolean).map((item) => [item.id, item]))
      if (byId.size) setPosts((current) => current.map((post) => {
        const media = byId.get(post.id)
        return media ? { ...post, attachment: { ...post.attachment, mediaKey: media.mediaKey, url: media.url } } : post
      }))
    })
    return () => { active = false }
  }, [profile?.id])
  useEffect(() => {
    const videos = [...document.querySelectorAll('.pc-explore-grid video, .pc-saved-grid video')]
    if (!videos.length || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting, intersectionRatio }) => {
      target.muted = true
      if (isIntersecting && intersectionRatio >= 0.5) void target.play().catch(() => {})
      else target.pause()
    }), { threshold: [0, 0.5, 1] })
    videos.forEach((video) => { video.muted = true; video.loop = true; video.playsInline = true; observer.observe(video) })
    return () => { observer.disconnect(); videos.forEach((video) => video.pause()) }
  }, [posts, section])
  const [storyPerson, setStoryPerson] = useState(null)
  const [storyComposer, setStoryComposer] = useState(false)
  const [storyCreateMode, setStoryCreateMode] = useState('options')
  const [storyPollQuestion, setStoryPollQuestion] = useState('')
  const [storyPollOptions, setStoryPollOptions] = useState(['', ''])
  const storyFileRef = useRef(null)
  // No app desktop, os controles nativos da janela não aparecem durante os stories.
  useEffect(() => {
    const desktop = window.polcordDesktop
    if (!desktop?.titleBar) return undefined
    if (desktop.setWindowButtons) desktop.setWindowButtons(!storyPerson)
    else desktop.setTitleBarColors?.('#000000', storyPerson ? '#000000' : '#eeeeee')
    return () => {
      if (desktop.setWindowButtons) desktop.setWindowButtons(true)
      else desktop.setTitleBarColors?.('#000000', '#eeeeee')
    }
  }, [storyPerson])
  const [storyComment, setStoryComment] = useState('')
  const [storyInteractions, setStoryInteractions] = useState(() => readStoryInteractions(profile?.id))
  const [dbStories, setDbStories] = useState([])
  const [friendQuery, setFriendQuery] = useState('')
  const [friendFilter, setFriendFilter] = useState('available')
  const [addFriendOpen, setAddFriendOpen] = useState(false)
  const [addSelected, setAddSelected] = useState(null)
  const [addQuery, setAddQuery] = useState('')
  const [addMessage, setAddMessage] = useState('')
  const [addResults, setAddResults] = useState([])
  const [pendingOpen, setPendingOpen] = useState(false)
  const outgoingRequests = useMemo(() => [...sentRequests].map((id) => ({ id, requester_id: profile?.id, addressee_id: id, profile: people.find((person) => person.id === id) || null, outgoing: true })), [sentRequests, people, profile?.id])
  const allPending = useMemo(() => [...pendingRequests.map((request) => ({ ...request, outgoing: false })), ...outgoingRequests], [pendingRequests, outgoingRequests])
  const fileInput = useRef(null)
  const fileKind = useRef('image')
  const directEnd = useRef(null)
  useEffect(() => {
    try { localStorage.setItem(storageKey(profile?.id), serializePosts(posts)) }
    catch { /* O feed continua utilizável mesmo quando o armazenamento local estiver cheio. */ }
  }, [posts, profile?.id])

  useEffect(() => {
    if (!hasSupabase || !profile?.id) return undefined
    let active = true
    const cached = directSummaryCache.get(profile.id)
    setDirectSummaries(cached?.data || [])
    async function loadDirectSummaries() {
      const { data, error } = await supabase.rpc('get_direct_conversation_summaries')
      if (!active) return
      if (!error) {
        setDirectSummaries(data || [])
        directSummaryCache.set(profile.id, { data: data || [], expiresAt: Date.now() + 30_000 })
        return
      }
      // Compatibilidade: projetos que ainda não aplicaram a migration continuam funcionais.
      const fallback = await supabase.from('direct_messages').select('*').or(`sender_id.eq.${profile.id},recipient_id.eq.${profile.id}`).order('created_at', { ascending: true }).limit(500)
      if (!active || fallback.error) return onNotice('Não foi possível carregar as conversas.')
      const summaries = new Map()
      for (const message of fallback.data || []) {
        const peerId = message.sender_id === profile.id ? message.recipient_id : message.sender_id
        const current = summaries.get(peerId)
        summaries.set(peerId, { peer_id: peerId, last_message_id: message.id, last_content: message.content, last_created_at: message.created_at, unread_count: (current?.unread_count || 0) + (message.recipient_id === profile.id && !message.read_at ? 1 : 0) })
      }
      const rows = [...summaries.values()]
      setDirectSummaries(rows)
      directSummaryCache.set(profile.id, { data: rows, expiresAt: Date.now() + 30_000 })
    }
    if (!cached || cached.expiresAt <= Date.now()) void loadDirectSummaries()
    const channel = supabase.channel(`direct-messages:${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'direct_messages' }, ({ eventType, new: row, old }) => {
        const id = row?.id || old?.id
        if (!id) return
        if (eventType === 'DELETE') {
          setDirectMessages((current) => current.filter((item) => item.id !== id))
          void loadDirectSummaries()
          return
        }
        if (row.sender_id !== profile.id && row.recipient_id !== profile.id) return
        rememberDirectMessage(row)
      }).subscribe()
    return () => { active = false; void supabase.removeChannel(channel) }
  }, [profile?.id, onNotice])

  useEffect(() => {
    if (profile?.id && directSummaries.length) directSummaryCache.set(profile.id, { data: directSummaries, expiresAt: Date.now() + 30_000 })
  }, [directSummaries, profile?.id])

  useEffect(() => {
    if (!hasSupabase || !profile?.id || !selectedPerson?.id) { if (!hasSupabase) setDirectMessages([]); return undefined }
    let active = true
    const key = directConversationKey(profile.id, selectedPerson.id)
    const cached = directHistoryCache.get(key)
    setDirectMessages(cached?.data || [])
    if (cached && cached.expiresAt > Date.now()) return undefined
    async function loadHistory() {
      let result = await supabase.from('direct_messages').select('*').eq('conversation_key', key).order('created_at', { ascending: true }).limit(500)
      if (result.error) result = await supabase.from('direct_messages').select('*').or(`and(sender_id.eq.${profile.id},recipient_id.eq.${selectedPerson.id}),and(sender_id.eq.${selectedPerson.id},recipient_id.eq.${profile.id})`).order('created_at', { ascending: true }).limit(500)
      if (!active || result.error) return
      const rows = result.data || []
      directHistoryCache.set(key, { data: rows, expiresAt: Date.now() + 30_000 })
      setDirectMessages(rows)
    }
    void loadHistory()
    return () => { active = false }
  }, [selectedPerson?.id, profile?.id])

  // Busca os perfis das conversas mesmo antes do servidor/membros carregarem.
  useEffect(() => {
    if (!hasSupabase || !profile?.id || (!directMessages.length && !directSummaries.length)) return undefined
    const ids = new Set()
    directSummaries.forEach((item) => ids.add(item.peer_id))
    for (const item of directMessages) {
      if (item.sender_id !== profile.id) ids.add(item.sender_id)
      if (item.recipient_id !== profile.id) ids.add(item.recipient_id)
    }
    const known = new Set(people.map((person) => String(person.id || person.username)))
    const missing = [...ids].filter((id) => id && !known.has(String(id)))
    if (!missing.length) return undefined
    let active = true
    void fetchProfilesCached(supabase, missing).then(({ data }) => {
      if (!active || !data?.length) return
      setDmProfiles((current) => {
        const byId = new Map(current.map((item) => [String(item.id), item]))
        data.forEach((item) => byId.set(String(item.id), item))
        return [...byId.values()]
      })
    })
    return () => { active = false }
  }, [directMessages, directSummaries, profile?.id, people])

  useEffect(() => {
    if (!hasSupabase || (!directMessages.length && !directSummaries.length)) return undefined
    let active = true
    const codes = [...new Set([...directMessages.map((item) => item.content), ...directSummaries.map((item) => item.last_content)].map(inviteCodeFromText).filter(Boolean))]
    if (!codes.length) return undefined
    void fetchInvitePreviewsCached(supabase, codes).then((previews) => {
      if (!active) return
      setInvitePreviews((current) => ({ ...current, ...previews }))
    })
    return () => { active = false }
  }, [directMessages, directSummaries])

  const filteredPeople = people.filter((person) => person.id !== profile?.id)
  const selectedMessages = selectedPerson ? directMessages.filter((item) =>
    (item.sender_id === profile?.id && item.recipient_id === selectedPerson.id)
    || (item.sender_id === selectedPerson.id && item.recipient_id === profile?.id)) : []
  const unreadByPerson = useMemo(() => {
    return Object.fromEntries(directSummaries.filter((item) => item.unread_count > 0).map((item) => [item.peer_id, item.unread_count]))
  }, [directSummaries])
  const unreadDirectCount = Object.values(unreadByPerson).reduce((total, count) => total + count, 0)
  const unreadPeopleCount = Object.keys(unreadByPerson).length
  useEffect(() => { onUnreadChange?.({ people: unreadPeopleCount, messages: unreadDirectCount }) }, [unreadPeopleCount, unreadDirectCount, onUnreadChange])
  const selectedMember = selectedPerson ? members.find((item) => item.user_id === selectedPerson.id) || { user_id: selectedPerson.id, role: 'member', profiles: selectedPerson } : null
  const storyPeople = useMemo(() => {
    const seen = new Set()
    return dbStories.filter((story) => story.user_id === profile?.id || friendIds.has(story.user_id)).map((story) => story.profiles).filter((person) => {
      const id = storyId(person)
      if (!id || seen.has(id)) return false
      seen.add(id)
      return true
    })
  }, [dbStories, friendIds, profile?.id])
  const currentStory = storyPerson ? (() => {
    const id = storyId(storyPerson)
    const row = dbStories.find((story) => story.user_id === id)
    const local = storyInteractions[id] || {}
    return { ...local, media: row?.media_url || local.media || '', caption: row?.caption || local.caption || '', kind: row?.kind || local.kind || 'image', pollOptions: row?.poll_options || local.pollOptions || [], pollVotes: row?.poll_votes || local.pollVotes || {}, storyId: row?.id || local.storyId }
  })() : { liked: false, comments: [], media: '', caption: '' }
  const visiblePosts = posts.filter((post) => {
    if (section === 'saved' && !post.saved) return false
    return true
  })
  const selectedPost = selectedPostId ? posts.find((post) => post.id === selectedPostId) : null
  const explorePosts = useMemo(() => [...posts].sort(() => Math.random() - 0.5), [posts])
  const explorePeople = useMemo(() => {
    const query = exploreQuery.trim().toLocaleLowerCase('pt-BR')
    return people.filter((person) => person.id !== profile?.id && (!query || `${nameOf(person)} ${person.username || ''}`.toLocaleLowerCase('pt-BR').includes(query))).slice(0, 12)
  }, [exploreQuery, people, profile?.id])
  const friendPeople = people.filter((person) => person.id !== profile?.id && friendIds.has(person.id))
  const matchesFriend = (person) => `${nameOf(person)} ${person.username || ''}`.toLocaleLowerCase('pt-BR').includes(friendQuery.toLocaleLowerCase('pt-BR'))
  const onlineFriends = friendPeople.filter((person) => person.status !== 'offline' && person.status !== 'invisible' && matchesFriend(person))
  const offlineFriends = friendPeople.filter((person) => (person.status === 'offline' || person.status === 'invisible') && matchesFriend(person))
  const sharePeople = [...friendPeople.filter((person) => person.status !== 'offline' && person.status !== 'invisible'), ...friendPeople.filter((person) => person.status === 'offline' || person.status === 'invisible')]

  useEffect(() => {
    if (!hasSupabase || !supabase || !profile?.id) { setDbStories([]); return undefined }
    let active = true
    const loadStories = async () => {
      void supabase.rpc('cleanup_expired_stories')
      const allowedStoryOwners = [...new Set([profile.id, ...friendIds].filter(Boolean))]
      if (!allowedStoryOwners.length) { setDbStories([]); return }
      const { data, error } = await supabase.from('stories').select('id,user_id,media_url,caption,created_at,expires_at,storage_path,kind,poll_options,poll_votes')
        .in('user_id', allowedStoryOwners)
        .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(100)
      if (!active || error) return
      const ids = [...new Set((data || []).map((item) => item.user_id))]
      const { data: profiles } = ids.length ? await fetchProfilesCached(supabase, ids) : { data: [] }
      const byId = Object.fromEntries((profiles || []).map((item) => [item.id, item]))
      setDbStories((data || []).map((item) => ({ ...item, profiles: byId[item.user_id] || { id: item.user_id } })))
    }
    void loadStories()
    const channel = supabase.channel(`stories:${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stories' }, () => void loadStories())
      .subscribe()
    return () => { active = false; void supabase.removeChannel(channel) }
  }, [profile?.id, friendIds])

  useEffect(() => {
    if (!hasSupabase || !addFriendOpen || addQuery.trim().length < 2) { setAddResults([]); return undefined }
    let active = true
    const timer = setTimeout(() => {
      const term = `%${addQuery.trim()}%`
      void supabase.from('profiles').select('id,username,display_name,avatar_url,status,custom_status').or(`username.ilike.${term},display_name.ilike.${term}`).neq('id', profile?.id).limit(12).then(({ data, error }) => {
        if (!active || error) return
        setAddResults(data || [])
      })
    }, 250)
    return () => { active = false; clearTimeout(timer) }
  }, [addQuery, addFriendOpen, profile?.id])

  function addFriendState(personId) {
    if (friendIds.has(personId)) return 'friend'
    if (sentRequests.has(personId)) return 'sent'
    if (incomingRequests.has(personId)) return 'incoming'
    return 'none'
  }
  function addFriendButton(person) {
    const state = addFriendState(person.id)
    if (state === 'friend') return <button type="button" disabled className="is-done">Amigos</button>
    if (state === 'sent') return <button type="button" disabled className="is-pending">Pendente</button>
    if (state === 'incoming') return <button type="button" onClick={() => onRespondFriendRequest?.(person.id, true)}>Aceitar pedido</button>
    return <button type="button" onClick={() => { setAddSelected(person); setAddQuery(''); setAddResults([]) }}>Adicionar</button>
  }
  function sendAddFriend(person) {
    if (!person) return onNotice('Digite um nome de usuário ou escolha alguém na lista.')
    void onSendFriendRequest?.(person.id, addMessage)
    setAddFriendOpen(false); setAddSelected(null); setAddQuery(''); setAddMessage(''); setAddResults([])
  }

  function cycleAudience() {
    setAudience((current) => {
      const options = ['Público', 'Amigos', 'Storys']
      return options[(options.indexOf(current) + 1) % options.length]
    })
  }
  async function addPost() {
    const text = draft.trim()
    if (!text && !attachment) return
    if (audience === 'Storys') {
      if (attachment?.kind === 'poll') {
        if (!await saveMyStory('', null, 'poll', attachment.options, attachment.question)) return
      } else if (attachment?.file) {
        const file = attachment.file
        if (file.size > 12 * 1024 * 1024) return onNotice('Use uma imagem ou vídeo de até 12 MB para o story.')
        if (!myStoryId || !hasSupabase || !supabase) return onNotice('Não foi possível publicar o story agora.')
        const extension = (file.name.split('.').pop() || (attachment.kind === 'video' ? 'mp4' : 'png')).replace(/[^a-z0-9]/gi, '').slice(0, 8) || (attachment.kind === 'video' ? 'mp4' : 'png')
        const path = `${myStoryId}/${crypto.randomUUID()}.${extension}`
        const { error: uploadError } = await supabase.storage.from('stories').upload(path, file, { contentType: file.type, upsert: false })
        if (uploadError) return onNotice(uploadError.message)
        const { data } = supabase.storage.from('stories').getPublicUrl(path)
        if (!await saveMyStory(data.publicUrl, path, attachment.kind, [], text)) return
      } else return onNotice('Escolha uma imagem, vídeo ou enquete para publicar no story.')
      setDraft(''); setAttachment(null); setMobilePublishOpen(false); setPublishStep('choose'); setAudience('Público')
      return
    }
    const id = crypto.randomUUID()
    let savedAttachment = attachment
    if (attachment?.file && ['image', 'video'].includes(attachment.kind)) {
      try {
        await savePostMedia(id, attachment.file)
        savedAttachment = { kind: attachment.kind, name: attachment.name, mediaKey: id, url: URL.createObjectURL(attachment.file) }
      } catch { onNotice('Não foi possível salvar a mídia neste dispositivo.'); return }
    }
    setPosts((current) => [{ id, author: profile, text, time: 'Agora', likes: 0, liked: false, saved: false, comments: [], attachment: savedAttachment }, ...current])
    setDraft(''); setAttachment(null); setMobilePublishOpen(false); setPublishStep('choose'); setAudience('Público'); setSection('feed'); onNotice('Publicação criada')
  }
  function chooseFile(file) {
    if (!file) return
    const kind = fileKind.current
    const maxSize = kind === 'video' ? 50 * 1024 * 1024 : 12 * 1024 * 1024
    if (file.size > maxSize) return onNotice(`Escolha um arquivo de até ${maxSize / 1024 / 1024} MB para a Home.`)
    if ((kind === 'image' && file.type.startsWith('image/')) || (kind === 'video' && file.type.startsWith('video/'))) {
      setAttachment({ kind, name: file.name, file, url: URL.createObjectURL(file) })
      setPublishStep('preview')
    } else { setAttachment({ kind, name: file.name }); setPublishStep('preview') }
  }
  function closeAttachmentPreview() {
    setAttachment(null)
    setMobilePublishOpen(false)
    setPublishStep('choose')
  }
  function returnToPublishChooser() {
    setAttachment(null)
    setPublishStep('choose')
    setMobilePublishOpen(true)
  }
  function openPicker(kind) {
    if (!fileInput.current) return
    fileKind.current = kind
    fileInput.current.accept = kind === 'image' ? 'image/*' : kind === 'video' ? 'video/*' : '*/*'
    fileInput.current.click()
  }
  function addPoll() {
    const question = prompt('Pergunta da enquete:')?.trim()
    if (!question) return
    const first = prompt('Primeira opção:')?.trim(), second = prompt('Segunda opção:')?.trim()
    if (!first || !second) return onNotice('A enquete precisa de duas opções.')
    setAttachment({ kind: 'poll', question, options: [{ label: first, votes: 0 }, { label: second, votes: 0 }] })
    setPublishStep('preview')
  }
  function updatePost(id, change) { setPosts((current) => current.map((post) => post.id === id ? { ...post, ...change(post) } : post)) }
  function addComment(id, value) {
    const text = value.trim(); if (!text) return
    updatePost(id, (post) => ({ comments: [...post.comments, { id: crypto.randomUUID(), author: profile, text }] }))
  }
  function openStory(person) { setStoryPerson(person); setStoryComment('') }
  function openDirectExpressionPicker(event) {
    event.preventDefault()
    event.stopPropagation()
    const rect = event.currentTarget?.getBoundingClientRect?.()
    setExpressionPicker(rect ? { tab: 'emoji', left: Math.max(12, Math.min(rect.left - 180, window.innerWidth - 572)), bottom: window.innerHeight - rect.top + 10 } : { tab: 'emoji', left: 12, bottom: 60 })
  }
  function pickDirectExpression(item) {
    if (!item) return
    if (item.emoji) setDirectDraft((value) => `${value}${item.emoji}`)
    else if (directExpressionToken(item)) setDirectDraft((value) => `${value}${value ? ' ' : ''}${directExpressionToken(item)}`)
    setExpressionPicker(null)
  }
  const myStoryId = storyId(profile)
  const myStory = dbStories.find((story) => story.user_id === myStoryId)
  async function saveMyStory(media, storagePath = null, kind = 'image', pollOptions = [], caption = '') {
    if ((!media && kind !== 'poll') || !myStoryId || !hasSupabase || !supabase) return false
    const { error } = await supabase.from('stories').insert({ user_id: myStoryId, media_url: media, caption, storage_path: storagePath, kind, poll_options: pollOptions, poll_votes: {} })
    if (error) { onNotice(error.message); return false }
    setDbStories((current) => [...current.filter((story) => story.user_id !== myStoryId), { id: crypto.randomUUID(), user_id: myStoryId, media_url: media, caption, storage_path: storagePath, kind, poll_options: pollOptions, poll_votes: {}, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 86400000).toISOString(), profiles: profile || { id: myStoryId } }])
    setStoryComposer(false); setStoryCreateMode('options'); setStoryPollQuestion(''); setStoryPollOptions(['', ''])
    onNotice('História publicada.')
    return true
  }
  async function chooseStoryFile(file) {
    if (!file) return
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) return onNotice('Use uma imagem ou vídeo para a história.')
    if (file.size > 12 * 1024 * 1024) return onNotice('Use uma imagem ou vídeo de até 12 MB.')
    const kind = file.type.startsWith('video/') ? 'video' : 'image'
    const reader = new FileReader()
    reader.onload = () => {
      setAudience('Storys')
      setAttachment({ kind, name: file.name, file, url: reader.result })
      setStoryComposer(false)
      setStoryCreateMode('options')
      setPublishStep('preview')
    }
    reader.readAsDataURL(file)
  }
  async function savePollStory(event) {
    event.preventDefault()
    const question = storyPollQuestion.trim()
    const options = storyPollOptions.map((option) => option.trim()).filter(Boolean)
    if (!question || options.length < 2) return onNotice('A enquete precisa de uma pergunta e pelo menos duas opções.')
    setAudience('Storys')
    setAttachment({ kind: 'poll', question, options: options.map((label) => ({ label, votes: 0 })) })
    setStoryComposer(false)
    setStoryCreateMode('options')
    setPublishStep('preview')
  }
  async function removeMyStory() {
    if (!myStory || !supabase) return
    if (myStory.storage_path) await supabase.storage.from('stories').remove([myStory.storage_path])
    const { error } = await supabase.from('stories').delete().eq('id', myStory.id)
    if (error) { onNotice(error.message); return }
    setDbStories((current) => current.filter((story) => story.id !== myStory.id))
    setStoryComposer(false)
    setStoryPerson(null)
    onNotice('História removida.')
  }
  async function voteStory(optionIndex) {
    const story = dbStories.find((item) => item.user_id === storyPerson?.id)
    if (!story || optionIndex < 0 || optionIndex >= (story.poll_options || []).length || !profile?.id) return
    if (!hasSupabase || !supabase) {
      setDbStories((current) => current.map((item) => item.id === story.id ? { ...item, poll_votes: { ...(item.poll_votes || {}), [profile.id]: optionIndex } } : item))
      return
    }
    const { error } = await supabase.rpc('vote_story', { target_story_id: story.id, selected_option: optionIndex })
    if (error) { onNotice('Não foi possível registrar seu voto.'); return }
    setDbStories((current) => current.map((item) => item.id === story.id ? { ...item, poll_votes: { ...(item.poll_votes || {}), [profile.id]: optionIndex } } : item))
  }
  function createStory() {
    setStoryComposer(true); setStoryCreateMode('options'); setStoryPollQuestion(''); setStoryPollOptions(['', ''])
  }
  function moveStory(direction) {
    setStoryPerson((current) => adjacentStory(storyPeople, current, direction))
    setStoryComment('')
  }
  function finishStory() {
    const next = adjacentStory(storyPeople, storyPerson, 1)
    if (next && storyId(next) !== storyId(storyPerson)) {
      setStoryPerson(next)
      setStoryComment('')
    } else {
      setStoryPerson(null)
      setSection('feed')
    }
  }
  function toggleStoryLike() {
    const id = storyId(storyPerson)
    if (!id) return
    setStoryInteractions((current) => {
      const record = current[id] || { liked: false, comments: [] }
      return { ...current, [id]: { ...record, liked: !record.liked, comments: Array.isArray(record.comments) ? record.comments : [] } }
    })
  }
  function addStoryComment(event) {
    event.preventDefault()
    const id = storyId(storyPerson), text = storyComment.trim()
    if (!id || !text) return
    const comment = { id: crypto.randomUUID(), text: text.slice(0, 300), author: nameOf(profile), avatar_url: profile?.avatar_url || '', created_at: new Date().toISOString() }
    setStoryInteractions((current) => {
      const record = current[id] || { liked: false, comments: [] }
      return { ...current, [id]: { ...record, comments: [...(Array.isArray(record.comments) ? record.comments : []), comment].slice(-100) } }
    })
    setStoryComment('')
  }
  async function replyStory(event) {
    event?.preventDefault()
    const text = storyComment.trim(), person = storyPerson
    if (!text || !person?.id || !profile?.id || sendingDirect) return
    const story = dbStories.find((item) => item.user_id === storyId(person))
    const storyMedia = story?.media_url || storyInteractions[storyId(person)]?.media || ''
    const story_reply = {
      owner_id: storyId(person),
      name: nameOf(person),
      image: storyMedia,
      kind: story?.kind || storyInteractions[storyId(person)]?.kind || 'image',
      caption: story?.caption || storyInteractions[storyId(person)]?.caption || '',
    }
    addStoryComment({ preventDefault() {} })
    setStoryComment('')
    setStoryPerson(null)
    setSelectedPerson(person)
    setSendingDirect(true)
    if (!hasSupabase) {
      setDirectMessages((current) => [...current, { id: crypto.randomUUID(), sender_id: profile.id, recipient_id: person.id, content: text, story_reply, created_at: new Date().toISOString() }])
      setSendingDirect(false)
      return
    }
    const { data, error } = await supabase.from('direct_messages')
      .insert({ sender_id: profile.id, recipient_id: person.id, content: text, story_reply }).select().single()
    if (error) onNotice('Não foi possível enviar a resposta ao status.')
    else rememberDirectMessage(data)
    setSendingDirect(false)
  }
  async function share(post) {
    const text = `${nameOf(post.author)} no Vision X: ${post.text}`
    try { await navigator.clipboard.writeText(text); onNotice('Publicação copiada') }
    catch { onNotice('Não foi possível copiar a publicação.') }
  }
  function deletePost(post) {
    if (!window.confirm('Deseja realmente excluir esta publicação?')) return
    if (post.attachment?.mediaKey) void deletePostMedia(post.attachment.mediaKey).catch(() => {})
    if (post.attachment?.url?.startsWith('blob:')) URL.revokeObjectURL(post.attachment.url)
    setPosts((current) => current.filter((item) => item.id !== post.id))
    onNotice('Publicação excluída')
  }
  function openPostAccount(person) {
    setSelectedPerson(null)
    setSelectedProfile(person)
  }
  function sharePostWithFriend(person, post) {
    onNotice(`Publicação compartilhada com ${nameOf(person)}`)
    void share(post)
  }
  useEffect(() => { directEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [selectedMessages.length, selectedPerson?.id])
  useEffect(() => {
    if (!selectedPerson?.id || !profile?.id) return undefined
    const unreadIds = directMessages.filter((item) => item.sender_id === selectedPerson.id && item.recipient_id === profile.id && !item.read_at).map((item) => item.id)
    const hasUnreadSummary = directSummaries.some((item) => item.peer_id === selectedPerson.id && item.unread_count > 0)
    if (!unreadIds.length && !hasUnreadSummary) return undefined
    let active = true
    const readAt = new Date().toISOString()
    async function markConversationRead() {
      if (hasSupabase) {
        const { error } = await supabase.from('direct_messages').update({ read_at: readAt })
          .eq('sender_id', selectedPerson.id).eq('recipient_id', profile.id).is('read_at', null)
        if (error || !active) return
      }
      setDirectMessages((current) => current.map((item) => unreadIds.includes(item.id) ? { ...item, read_at: readAt } : item))
      setDirectSummaries((current) => current.map((item) => item.peer_id === selectedPerson.id ? { ...item, unread_count: 0 } : item))
    }
    void markConversationRead()
    return () => { active = false }
  }, [selectedPerson?.id, profile?.id, directMessages, directSummaries])
  useEffect(() => { setStoryInteractions(readStoryInteractions(profile?.id)) }, [profile?.id])
  useEffect(() => { saveStoryInteractions(profile?.id, storyInteractions) }, [profile?.id, storyInteractions])
  useEffect(() => {
    if (!storyPerson) return undefined
    function handleStoryKeys(event) {
      if (event.key === 'Escape') setStoryPerson(null)
      else if (event.key === 'ArrowLeft') moveStory(-1)
      else if (event.key === 'ArrowRight') moveStory(1)
    }
    document.addEventListener('keydown', handleStoryKeys)
    return () => document.removeEventListener('keydown', handleStoryKeys)
  }, [storyPerson, storyPeople])

  function openSection(nextSection) {
    setSelectedPerson(null)
    setSelectedProfile(null)
    setSelectedPostId(null)
    setSectionMenuOpen(false)
    setMobilePublishOpen(false)
    setSection(nextSection)
  }
  useEffect(() => {
    if (!sectionMenuOpen) return undefined
    const close = (event) => { if (!(event.target instanceof Element) || !event.target.closest('.pc-hub-section-switcher')) setSectionMenuOpen(false) }
    const escape = (event) => { if (event.key === 'Escape') setSectionMenuOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape) }
  }, [sectionMenuOpen])
  useEffect(() => {
    if (!topMenuOpen) return undefined
    const close = (event) => { if (!(event.target instanceof Element) || !event.target.closest('.pc-hub-top-action-menu')) setTopMenuOpen(null) }
    const escape = (event) => { if (event.key === 'Escape') setTopMenuOpen(null) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape) }
  }, [topMenuOpen])
  useEffect(() => {
    if (requestedSection?.section === 'events') {
      openSection('events')
      onRequestedSectionHandled?.()
      return
    }
    if (requestedSection?.section === 'direct') {
      const person = people.find((item) => item.id === requestedSection.personId)
      if (person) {
        openSection('feed')
        setSelectedPerson(person)
      }
      onRequestedSectionHandled?.()
    }
    if (requestedSection?.section === 'profile') {
      const person = people.find((item) => item.id === requestedSection.personId)
      if (person) {
        openSection('feed')
        setSelectedProfile(person)
      }
      onRequestedSectionHandled?.()
    }
  }, [requestedSection?.id])
  const tabIndex = { feed: 0, discover: 1 }[section]
  function latestMessage(person) {
    const summary = directSummaries.find((item) => item.peer_id === person.id)
    return summary && { content: summary.last_content, created_at: summary.last_created_at }
  }
  function rememberDirectMessage(message) {
    const peerId = message.sender_id === profile?.id ? message.recipient_id : message.sender_id
    const key = directConversationKey(profile?.id, peerId)
    const previous = directHistoryCache.get(key)?.data || []
    const history = previous.some((item) => item.id === message.id) ? previous.map((item) => item.id === message.id ? { ...item, ...message } : item) : [...previous, message]
    directHistoryCache.set(key, { data: history, expiresAt: Date.now() + 30_000 })
    setDirectMessages((current) => current.some((item) => item.id === message.id) ? current.map((item) => item.id === message.id ? { ...item, ...message } : item) : [...current, message])
    setDirectSummaries((current) => [{ peer_id: peerId, last_message_id: message.id, last_content: message.content, last_created_at: message.created_at, unread_count: message.recipient_id === profile?.id && !message.read_at ? 1 : 0 }, ...current.filter((item) => item.peer_id !== peerId)])
  }
  async function sendDirect(event) {
    event.preventDefault()
    const file = directAttachment
    const content = directDraft.trim() || file?.name || ''
    if (!content || !selectedPerson?.id || !profile?.id || sendingDirect) return
    setSendingDirect(true)
    if (!hasSupabase) {
      setDirectMessages((current) => [...current, { id: crypto.randomUUID(), sender_id: profile.id, recipient_id: selectedPerson.id, content, created_at: new Date().toISOString(), ...(file ? { attachment_url: URL.createObjectURL(file), attachment_name: file.name, attachment_mime: file.type } : {}) }])
      setDirectDraft(''); setDirectAttachment(null); setSendingDirect(false); return
    }
    let path = null
    try {
      const row = { sender_id: profile.id, recipient_id: selectedPerson.id, content }
      if (file) {
        path = `${profile.id}/${selectedPerson.id}/${crypto.randomUUID()}`
        const { error: uploadError } = await supabase.storage.from('direct-attachments').upload(path, file, { contentType: file.type, upsert: false })
        if (uploadError) throw uploadError
        Object.assign(row, { attachment_path: path, attachment_name: file.name.slice(0, 255), attachment_mime: file.type })
      }
      const { data, error } = await supabase.from('direct_messages').insert(row).select().single()
      if (error) throw error
      rememberDirectMessage(data)
      setDirectDraft('')
      setDirectAttachment(null)
    } catch (error) {
      if (path) await supabase.storage.from('direct-attachments').remove([path])
      onNotice(error.message || 'Não foi possível enviar a mensagem.')
    } finally {
      setSendingDirect(false)
    }
  }

  function selectDirectAttachment(file) {
    if (!file) return
    const allowed = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
    if (!allowed.has(file.type) || file.size < 1 || file.size > 10 * 1024 * 1024) return onNotice('Escolha uma imagem ou documento válido de até 10 MB.')
    setDirectAttachment(file)
  }

  function PublicProfileView() {
    const person = selectedProfile
    const personPosts = visiblePosts.filter((post) => post.author?.id === person?.id || post.author_id === person?.id)
    const isSelf = person?.id === profile?.id
    const decoration = isSelf ? profileDecoration : null
    const isFriend = friendIds.has(person?.id)
    const isPending = sentRequests.has(person?.id)
    const isBlocked = blockedIds.has(person?.id)
    const profilePostCard = (post) => {
      const author = post.author || person
      const isVideo = post.attachment?.kind === 'video' && post.attachment.url
      const isImage = post.attachment?.kind === 'image' && post.attachment.url
      const mediaStyle = isImage ? { backgroundImage: `url("${String(post.attachment.url).replaceAll('"', '%22')}")` } : undefined
      return <button type="button" className="pc-explore-card" key={post.id} onClick={() => setSelectedPostId(post.id)}>
        <span className={`pc-explore-card-media ${isVideo ? 'has-video' : ''}`} style={mediaStyle}>
          {isVideo ? <video src={post.attachment.url} muted loop playsInline preload="metadata" aria-label="Prévia do vídeo" /> : isImage ? null : <>{post.media && <span className={`pc-explore-card-art ${post.media}`} />}{!post.media && <strong>{post.attachment?.kind === 'poll' ? post.attachment.question : post.text || 'Publicação'}</strong>}</>}
        </span>
        <span className="pc-explore-card-meta"><Avatar person={author} size={24} /><b>{nameOf(author)}</b></span>
      </button>
    }
    return <main className={`pc-public-profile ${decoration ? 'has-store-decoration' : ''}`} style={{ '--pc-profile-decoration': decoration ? `url("${decoration.assetUrl}")` : 'none', '--pc-profile-decoration-accent': decoration?.accent || '#c8d5ff' }} aria-label={`Perfil de ${nameOf(person)}`}>
      <button type="button" className="pc-public-profile-back" onClick={() => setSelectedProfile(null)}><ChevronLeft size={18} /> Voltar</button>
      <section className="pc-public-profile-card">
        <div className="pc-public-profile-banner" style={{ backgroundImage: decoration?.type === 'banner' ? `url("${decoration.assetUrl}")` : `url("${String(person?.banner_url || '/profile-banner-prisma.png').replaceAll('"', '%22')}")` }} />
        {decoration?.type === 'effect' && <img className="pc-public-profile-effect-decoration" src={decoration.assetUrl} alt="" aria-hidden="true" />}
        <div className="pc-public-profile-identity"><div className="pc-public-profile-identity-user"><span className="pc-public-profile-avatar-stage"><Avatar person={person} size={96} showPresence />{decoration && (decoration.type === 'avatar' || decoration.type === 'bundle') && <img src={decoration.assetUrl} alt="" aria-hidden="true" />}</span><div className="pc-public-profile-identity-copy"><h1>{nameOf(person)}</h1><p>@{person?.username || 'usuario'}{person?.profile_tag && <span className="pc-public-profile-tag">{person.profile_tag}</span>}</p></div></div>{person?.custom_status && <div className="pc-public-profile-recado pc-recado-bubble">{person.custom_status_emoji && <span className="pc-recado-emoji">{person.custom_status_emoji}</span>}{person.custom_status}</div>}<div className="pc-public-profile-stats"><b>{personPosts.length}</b><small>posts</small></div></div>
        {person?.bio && <p className="pc-public-profile-bio">{person.bio}</p>}
        {!isSelf && <div className="pc-public-profile-actions"><button type="button" className="primary" disabled={isFriend || isPending} onClick={() => onSendFriendRequest?.(person.id)}>{isFriend ? 'Seguindo' : isPending ? 'Pendente' : 'Seguir'}</button><button type="button" onClick={() => { setSelectedProfile(null); setSelectedPerson(person) }}>Conversar</button><button type="button" onClick={() => { void navigator.clipboard?.writeText(`@${person?.username || 'usuario'}`); onNotice?.('@ copiado') }}><Copy size={15} /> Copiar @</button><button type="button" className={isBlocked ? 'danger' : ''} onClick={() => onToggleBlock?.(person.id)}>{isBlocked ? 'Desbloquear' : 'Bloquear'}</button></div>}
      </section>
      <section className="pc-public-profile-posts"><header><h2>Publicações de {nameOf(person).split(' ')[0]}</h2><span>{personPosts.length} posts</span></header>{personPosts.length ? <div className="pc-explore-grid pc-public-profile-post-grid">{personPosts.map(profilePostCard)}</div> : <div className="pc-hub-empty"><Bookmark /><h3>Nenhuma publicação ainda</h3><p>As publicações desse perfil aparecerão aqui.</p></div>}</section>
    </main>
  }

  function FriendsView() {
    const friendsRows = (list) => list.map((person) => <div className="pc-friend-row" key={person.id || person.username}>
      <button type="button" className="pc-friend-identity" onClick={() => setSelectedPerson(person)}>
        <Avatar person={person} size={40} showPresence />
        <span className="pc-friend-identity-copy"><b>{nameOf(person)}</b><small>{person.custom_status || (person.status === 'idle' ? 'Ausente' : person.status === 'dnd' ? 'Não perturbe' : person.status === 'invisible' ? 'Invisível' : 'Disponível')}</small></span>
      </button>
      <div className="pc-friend-actions">
        <button type="button" title="Mensagem direta" aria-label={`Conversar com ${nameOf(person)}`} onClick={() => setSelectedPerson(person)}><MessageCircle size={18} /></button>
        <button type="button" title="Mais opções" aria-label={`Abrir perfil de ${nameOf(person)}`} onClick={() => setSelectedProfile(person)}><MoreHorizontal size={18} /></button>
      </div>
    </div>)

    if (pendingOpen) return <main className="pc-hub-friends">
      <div className="pc-friends-head"><button type="button" className="pc-friends-back" onClick={() => setPendingOpen(false)}><ChevronLeft size={16} /> Amigos</button></div>
      <div className="pc-pending-list">
        {pendingRequests.length > 0 && <>
          <h3>Recebidos — {pendingRequests.length}</h3>
          {pendingRequests.map((request) => <div className="pc-pending-row" key={request.id}>
            <Avatar person={request.profile || {}} size={38} />
            <span className="pc-pending-copy"><b>{nameOf(request.profile || {})}</b>{request.message && <small>“{request.message}”</small>}</span>
            <button type="button" className="ok" title="Aceitar pedido" aria-label="Aceitar pedido" onClick={() => void onRespondFriendRequest?.(request.requester_id, true)}><Check size={18} /></button>
            <button type="button" title="Recusar pedido" aria-label="Recusar pedido" onClick={() => void onRespondFriendRequest?.(request.requester_id, false)}><X size={18} /></button>
          </div>)}
        </>}
        {outgoingRequests.length > 0 && <>
          <h3>Enviados — {outgoingRequests.length}</h3>
          {outgoingRequests.map((request) => <div className="pc-pending-row" key={`out-${request.id}`}>
            <Avatar person={request.profile || {}} size={38} />
            <span className="pc-pending-copy"><b>{nameOf(request.profile || { username: 'Usuário' })}</b><small>Pedido enviado</small></span>
            <button type="button" className="cancel" title="Cancelar pedido" aria-label="Cancelar pedido" onClick={() => void onCancelFriendRequest?.(request.id)}><X size={18} /></button>
          </div>)}
        </>}
        {!pendingRequests.length && !outgoingRequests.length && <p className="pc-hub-empty">Nenhum pedido pendente.</p>}
      </div>
    </main>

    if (addFriendOpen) return <main className="pc-hub-friends">
      <div className="pc-friends-head"><button type="button" className="pc-friends-back" onClick={() => setAddFriendOpen(false)}><ChevronLeft size={16} /> Amigos</button></div>
      <div className="pc-add-friend">
        <h2>Adicionar amigo</h2>
        <p>Você pode adicionar amigos com o nome de usuário deles.</p>
        <div className="pc-add-friend-form">
          <div className="pc-add-friend-row">
            {addSelected ? <div className="pc-add-selected"><Avatar person={addSelected} size={30} /><span>{nameOf(addSelected)}<small>@{addSelected.username || 'usuario'}</small></span><button type="button" aria-label="Remover seleção" onClick={() => { setAddSelected(null); setAddQuery('') }}><X size={15} /></button></div> : <label className="pc-add-friend-search"><Search size={16} aria-hidden="true" /><input type="search" aria-label="Buscar usuário para adicionar" placeholder="Insira um nome de usuário" value={addQuery} onChange={(event) => { setAddQuery(event.target.value); setAddSelected(null) }} /></label>}
            <button type="button" className="pc-add-friend-send" disabled={addSelected ? addFriendState(addSelected.id) !== 'none' : !addResults.length || addFriendState(addResults[0].id) !== 'none'} onClick={() => { const person = addSelected || addResults[0]; if (addFriendState(person.id) === 'incoming') onRespondFriendRequest?.(person.id, true); else sendAddFriend(person) }}>{addSelected || addResults.length ? { sent: 'Pedido pendente', friend: 'Já são amigos', incoming: 'Aceitar pedido' }[addFriendState((addSelected || addResults[0]).id)] || 'Enviar pedido de amizade' : 'Enviar pedido de amizade'}</button>
          </div>
          <textarea value={addMessage} maxLength={120} placeholder="Personalize sua solicitação (opcional)" onChange={(event) => setAddMessage(event.target.value)} />
          <small className="pc-add-friend-count">{addMessage.length}/120</small>
        </div>
        <p className="pc-add-friend-note">O que você escrever aqui também aparecerá nas suas mensagens diretas se vocês se tornarem amigos.</p>
        <div className="pc-add-results">{addResults.map((person) => <div className="pc-add-result" key={person.id}>
          <Avatar person={person} size={36} />
          <span className="pc-add-result-info"><b>{nameOf(person)}</b><small>@{person.username || 'usuario'}</small></span>
          {addFriendButton(person)}
        </div>)}</div>
      </div>
    </main>

    return <main className="pc-hub-friends">
      <div className="pc-friends-head">
        <span className="pc-friends-crumb"><Users size={14} /> Amigos</span>
        <div className="pc-friends-tabs"><button type="button" className={friendFilter === 'available' ? 'active' : ''} onClick={() => setFriendFilter('available')}>Disponível</button><button type="button" className={friendFilter === 'all' ? 'active' : ''} onClick={() => setFriendFilter('all')}>Todos</button></div>
        {allPending.length > 0 && <button type="button" className="pc-friends-pending" onClick={() => setPendingOpen(true)}>Pendente</button>}
        <button type="button" className="pc-friends-add" onClick={() => setAddFriendOpen(true)}>Adicionar amigo</button>
      </div>
      <SearchField placeholder="Buscar" aria-label="Buscar amigos" value={friendQuery} onValueChange={setFriendQuery} className="pc-friends-search" cancelLabel="Cancelar" />
      <div className="pc-friends-scroll">
        {friendQuery.trim() ? <>
          {onlineFriends.length > 0 && <><h4>Online — {onlineFriends.length}</h4>{friendsRows(onlineFriends)}</>}
          {offlineFriends.length > 0 && <><h4>Offline — {offlineFriends.length}</h4>{friendsRows(offlineFriends)}</>}
          {!onlineFriends.length && !offlineFriends.length && <p className="pc-hub-empty">Nenhum amigo encontrado.</p>}
        </> : <>
          <h4>Online — {onlineFriends.length}</h4>{friendsRows(onlineFriends)}
          {friendFilter === 'all' && <><h4>Offline — {offlineFriends.length}</h4>{friendsRows(offlineFriends)}</>}
          {!onlineFriends.length && friendFilter !== 'all' && <p className="pc-hub-empty">Nenhum amigo encontrado.</p>}
        </>}
      </div>
    </main>
  }

  function ExploreView() {
    const searching = exploreSearchOpen || exploreQuery.trim()
    return <main className="pc-hub-explore">
      <div className="pc-explore-search-wrap">
        <Search size={18} aria-hidden="true" />
        <input type="search" value={exploreQuery} onFocus={() => setExploreSearchOpen(true)} onChange={(event) => { setExploreQuery(event.target.value); setExploreSearchOpen(true) }} placeholder="Pesquisar" aria-label="Pesquisar usuários" />
        {(exploreQuery || searching) && <button type="button" onClick={() => { setExploreQuery(''); setExploreSearchOpen(false) }} aria-label="Fechar pesquisa"><X size={16} /></button>}
      </div>
      {searching ? <section className="pc-explore-users" aria-label="Usuários sugeridos">
        <div className="pc-explore-section-head"><h2>{exploreQuery.trim() ? 'Resultados' : 'Sugestões para você'}</h2>{exploreQuery.trim() && <small>{explorePeople.length} usuários</small>}</div>
        {explorePeople.length ? <div className="pc-explore-user-list">{explorePeople.map((person) => <button type="button" className="pc-explore-user" key={person.id || person.username} onClick={() => { setSelectedPerson(null); setSelectedProfile(person) }}><Avatar person={person} size={48} showPresence /><span><b>{nameOf(person)}</b><small>@{person.username || 'usuario'}{person.custom_status ? ` · ${person.custom_status}` : ''}</small></span><ChevronRight size={18} /></button>)}</div> : <div className="pc-hub-empty"><Users /><h3>Nenhum usuário encontrado</h3><p>Tente outro nome ou username.</p></div>}
      </section> : <section className="pc-explore-content" aria-label="Conteúdos recentes">
        <div className="pc-explore-section-head"><h2>Explorar</h2><small>{explorePosts.length} publicações</small></div>
        {explorePosts.length ? <div className="pc-explore-grid">{explorePosts.map((post) => <button type="button" className="pc-explore-card" key={post.id} onClick={() => setSelectedPostId(post.id)}><span className={`pc-explore-card-media ${post.attachment?.kind === 'video' ? 'has-video' : ''}`} style={post.attachment?.kind === 'image' && post.attachment.url ? { backgroundImage: `url("${String(post.attachment.url).replaceAll('"', '%22')}")` } : undefined}>{post.attachment?.kind === 'video' && post.attachment.url ? <video src={post.attachment.url} muted loop playsInline preload="metadata" aria-label="Prévia do vídeo" /> : post.attachment?.kind === 'image' ? null : <>{post.media && <span className={`pc-explore-card-art ${post.media}`} />}{!post.media && <strong>{post.text || 'Publicação'}</strong>}</>}</span><span className="pc-explore-card-meta"><Avatar person={post.author} size={24} /><b>{nameOf(post.author)}</b></span></button>)}</div> : <div className="pc-hub-empty"><Bookmark /><h3>Nada por aqui ainda</h3><p>As publicações da comunidade aparecerão aqui.</p></div>}
      </section>}
    </main>
  }

  function SavedView() {
    const savedPosts = posts.filter((post) => post.saved)
    return <main className="pc-hub-saved" aria-label="Publicações salvas">
      <div className="pc-saved-crumb"><button type="button" onClick={() => openSection('feed')}><ChevronLeft size={16} /> Salvos</button></div>
      <div className="pc-saved-heading"><h1>Todos os posts</h1><small>{savedPosts.length} publicações</small></div>
      {savedPosts.length ? <div className="pc-saved-grid">{savedPosts.map((post) => <button type="button" className="pc-saved-card" key={post.id} onClick={() => setSelectedPostId(post.id)} aria-label={`Abrir publicação de ${nameOf(post.author)}`}>
        <span className={`pc-saved-card-media ${post.attachment?.kind === 'video' ? 'has-video' : ''}`} style={post.attachment?.kind === 'image' && post.attachment.url ? { backgroundImage: `url("${String(post.attachment.url).replaceAll('"', '%22')}")` } : undefined}>
          {post.attachment?.kind === 'video' && post.attachment.url ? <><video src={post.attachment.url} muted loop playsInline preload="metadata" aria-label="Prévia do vídeo salvo" /><i className="pc-saved-play"><Play size={18} fill="currentColor" /></i></> : post.attachment?.kind === 'image' ? null : post.media ? <span className={`pc-saved-card-art ${post.media}`} /> : <strong>{post.text || 'Publicação'}</strong>}
        </span>
        <span className="pc-saved-card-meta"><Avatar person={post.author} size={24} /><b>{nameOf(post.author)}</b></span>
      </button>)}</div> : <div className="pc-hub-empty"><Bookmark /><h3>Nada salvo ainda</h3><p>Salve uma publicação para encontrá-la aqui.</p></div>}
    </main>
  }

  function AttachmentPreview() {
    return <div className="pc-create-preview-backdrop" role="presentation">
      <section className={`pc-create-preview ${audience === 'Storys' ? 'is-story-preview' : ''}`} role="dialog" aria-modal="true" aria-label="Criar novo post">
        <header className="pc-create-preview-header"><button type="button" onClick={returnToPublishChooser} aria-label="Voltar"><ChevronLeft /></button><h2>Criar novo post</h2><button type="button" className="pc-create-preview-share" onClick={addPost} disabled={!draft.trim() && !attachment}>Compartilhar</button></header>
        <div className="pc-create-preview-layout">
          <div className={`pc-create-preview-media ${audience === 'Storys' ? 'is-story-media' : ''}`}>{attachment.kind === 'image' && attachment.url && <img src={attachment.url} alt="Pré-visualização da imagem" />}{attachment.kind === 'video' && attachment.url && <GlassVideoPlayer src={attachment.url} label="Player de pré-visualização do vídeo" />}{attachment.kind === 'poll' && <div className="pc-attachment-preview-poll"><b>{attachment.question}</b>{attachment.options.map((option) => <span key={option.label}><ListChecks size={15} />{option.label}</span>)}</div>}{!attachment.url && attachment.kind !== 'poll' && <div className="pc-attachment-preview-file"><Paperclip size={30} /><b>{attachment.name}</b><small>Arquivo anexado à publicação</small></div>}</div>
          <aside className="pc-create-preview-details"><div className="pc-create-preview-author"><Avatar person={profile} size={34} /></div><textarea value={draft} maxLength={200} onChange={(event) => setDraft(event.target.value)} placeholder="Adicione uma legenda..." autoFocus /><div className="pc-create-preview-caption-tools"><button type="button" onClick={() => setDraft((value) => `${value} 😊`)} aria-label="Adicionar emoji"><Smile size={18} /></button><span>{draft.length}/200</span></div><button type="button" className="pc-create-preview-setting" onClick={cycleAudience}><Users size={17} /><span>Visibilidade</span><strong>{audience}</strong><ChevronRight size={16} /></button><button type="button" className="pc-create-preview-setting" onClick={returnToPublishChooser}><X size={17} /><span>Alterar Mídia</span><ChevronRight size={16} /></button></aside>
        </div>
        <footer className="pc-create-preview-footer"><button type="button" onClick={closeAttachmentPreview}>Cancelar</button><button type="button" className="pc-create-preview-publish" onClick={addPost}>Publicar</button></footer>
      </section>
    </div>
  }

  return <section className={`pc-hub ${selectedProfile ? 'profile-open' : ''} ${selectedPerson ? 'direct-open' : ''} ${section === 'feed' && !selectedPerson ? 'feed-open' : ''} ${section === 'friends' && !selectedPerson ? 'friends-open' : ''} ${section === 'discover' && !selectedPerson ? 'explore-open' : ''} ${section === 'saved' && !selectedPerson ? 'saved-open' : ''}`} aria-label="Home do Vision X">
    <header className="pc-hub-topbar" aria-hidden={!!selectedPerson} inert={selectedPerson ? '' : undefined}>
      <div className="pc-hub-section-switcher"><button type="button" className="pc-hub-brand" aria-haspopup="menu" aria-expanded={sectionMenuOpen} onClick={() => setSectionMenuOpen((open) => !open)}><strong key={section === 'friends' ? 'conversas' : 'pulse-x'} className="pc-hub-brand-label">{section === 'friends' ? 'Conversas' : 'Pulse X'}</strong><ChevronDown size={24} aria-hidden="true" /></button>{sectionMenuOpen && <div className="pc-hub-section-menu" role="menu" aria-label="Selecionar seção"><button type="button" role="menuitem" className={section === 'feed' ? 'active' : ''} onClick={() => openSection('feed')}><Home size={18} /><span><b>Pulse X</b><small>Publicações e novidades</small></span>{section === 'feed' && <Check size={16} />}</button><button type="button" role="menuitem" className={section === 'friends' ? 'active' : ''} onClick={() => openSection('friends')}><MessageCircle size={18} /><span><b>Conversas</b><small>Mensagens e amigos</small></span>{section === 'friends' && <Check size={16} />}</button><button type="button" role="menuitem" className={section === 'events' ? 'active' : ''} onClick={() => openSection('events')}><CalendarDays size={18} /><span><b>Eventos</b><small>Agenda pessoal</small></span>{section === 'events' && <Check size={16} />}</button></div>}</div>
      <nav className={`pc-hub-glass-tabs ${section === 'friends' ? 'friends-hidden' : ''} ${section === 'discover' ? 'explore-active' : ''} ${selectedPerson || tabIndex === undefined ? 'inactive' : ''}`} style={{ '--pc-tab-index': tabIndex ?? 0 }} aria-label="Navegação da Home">
        <button className={!selectedPerson && section === 'feed' ? 'active' : ''} onClick={() => openSection('feed')} aria-label="Home"><Home /><span>Home</span></button>
        <div className="pc-hub-mobile-publish"><button type="button" className="pc-hub-mobile-publish-trigger" onClick={() => { if (mobilePublishOpen) { setMobilePublishOpen(false); return } setPublishStep('choose'); setAttachment(null); setMobilePublishOpen(true) }} aria-label="Publicar" aria-expanded={mobilePublishOpen}><Plus /><span>Publicar</span></button></div>
        <button className={!selectedPerson && section === 'discover' ? 'active' : ''} onClick={() => openSection('discover')} aria-label="Explorar"><Compass /><span>Explorar</span></button>
      </nav>
      <div className="pc-hub-top-actions"><div className="pc-hub-top-action-menu"><button type="button" className={topMenuOpen === 'notifications' ? 'active' : ''} onClick={() => setTopMenuOpen((value) => value === 'notifications' ? null : 'notifications')} aria-label="Notificações" aria-expanded={topMenuOpen === 'notifications'}><Bell /></button>{topMenuOpen === 'notifications' && <div className="pc-hub-top-dropdown pc-hub-notifications-dropdown" role="menu"><b>Notificações</b>{unreadDirectCount || pendingRequests.length ? <>{unreadDirectCount > 0 && <button type="button" onClick={() => { setTopMenuOpen(null); openSection('friends') }}><MessageCircle size={16} /><span><strong>{unreadDirectCount} mensagem{unreadDirectCount === 1 ? '' : 'ns'} não lida{unreadDirectCount === 1 ? '' : 's'}</strong><small>Confira suas conversas</small></span></button>}{pendingRequests.length > 0 && <button type="button" onClick={() => { setTopMenuOpen(null); openSection('friends') }}><Users size={16} /><span><strong>{pendingRequests.length} pedido{pendingRequests.length === 1 ? '' : 's'} de amizade</strong><small>Veja quem quer se conectar</small></span></button>}</> : <p>Nenhuma notificação nova.</p>}</div>}</div><div className="pc-hub-top-action-menu"><button type="button" onClick={() => { setTopMenuOpen(null); openSection('saved') }} aria-label="Publicações salvas" aria-expanded="false"><Bookmark /></button></div></div>
    </header>

    <div className={`pc-hub-layout ${selectedPerson ? 'chat-open' : ''}`}>
      <aside id="pc-hub-conversations" className="pc-hub-chats">
        <div className="pc-hub-chat-list">{filteredPeople.map((person) => {
          const latest = latestMessage(person)
          const unread = unreadByPerson[person.id] || 0
          return <button key={person.id || person.username} className={selectedPerson?.id === person.id ? 'active' : ''} onClick={() => setSelectedPerson(person)}><Avatar person={person} size={39} /><span><b>{nameOf(person)}</b><small>{latest?.content || 'Iniciar uma conversa'}</small></span>{unread > 0 && <span className="pc-badge pc-badge-messages" aria-label={`${unread} mensagens não lidas`}>{unread > 99 ? '99+' : unread}</span>}</button>
        })}{!filteredPeople.length && <p>Nenhuma conversa encontrada.</p>}</div>
        <UserDock profile={profile} avatar={<Avatar person={profile} size={36} showPresence />} call={call} channelName={callChannelName} onOpenCall={onOpenCall} onOpenProfile={onOpenProfile} onOpenSettings={onOpenSettings} soundboardOpen={soundboardOpen} soundboardVolume={soundboardVolume} soundboardTriggerRef={soundboardTriggerRef} onToggleSoundboard={onToggleSoundboard} />
      </aside>

      {selectedProfile ? PublicProfileView() : selectedPerson ? <div className="pc-hub-direct-area"><main className="pc-hub-direct-view">
        <header><button className="pc-hub-direct-back" onClick={() => setSelectedPerson(null)} aria-label={unreadPeopleCount ? `Voltar ao Pulse X, ${unreadPeopleCount} ${unreadPeopleCount === 1 ? 'pessoa' : 'pessoas'} com mensagens não lidas` : 'Voltar ao Pulse X'}><ChevronLeft />{unreadPeopleCount > 0 && <span className="pc-badge pc-badge-people" aria-hidden="true">{unreadPeopleCount > 99 ? '99+' : unreadPeopleCount}</span>}</button><Avatar person={selectedPerson} size={42} /><span><b>{nameOf(selectedPerson)}</b><small>@{selectedPerson.username || 'usuario'}</small></span><div className="pc-hub-direct-actions"><span className="pc-hub-call-actions" role="group" aria-label="Chamadas"><button onClick={() => onNotice(`Chamada de voz com ${nameOf(selectedPerson)} estará disponível em breve.`)} aria-label={`Iniciar chamada de voz com ${nameOf(selectedPerson)}`} title="Chamada de voz"><Phone /></button><button onClick={() => onNotice(`Chamada de vídeo com ${nameOf(selectedPerson)} estará disponível em breve.`)} aria-label={`Iniciar chamada de vídeo com ${nameOf(selectedPerson)}`} title="Chamada de vídeo"><Video /></button></span><button className="pc-hub-direct-more" onClick={() => { setSelectedProfile(selectedPerson); setSelectedPerson(null) }} aria-label="Abrir perfil" title="Abrir perfil"><MoreHorizontal /></button></div></header>
        <div className="pc-hub-direct-messages">
          {!selectedMessages.length && <div className="pc-hub-direct-empty"><Avatar person={selectedPerson} size={68} /><h2>{nameOf(selectedPerson)}</h2><p>Este é o começo da conversa entre vocês.</p></div>}
          {selectedMessages.map((item, index) => {
            const own = item.sender_id === profile?.id
            const grouped = selectedMessages[index - 1]?.sender_id === item.sender_id
            const sender = own ? profile : selectedPerson
            return <article key={item.id} className={`pc-hub-direct-row ${own ? 'own' : ''} ${grouped ? 'grouped' : ''}`} aria-label={`${nameOf(sender)}: ${item.content}`} data-from={own ? 'user' : 'assistant'}>
              <Avatar person={sender} size={34} />
              <div className="pc-hub-direct-content">
                <div className="pc-hub-direct-meta">{!grouped && <b>{nameOf(sender)}</b>}<time dateTime={item.created_at}>{new Date(item.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time></div>
                {item.attachment_path || item.attachment_url ? <><DirectAttachment message={item} />{item.content !== item.attachment_name && <p className="pc-hub-direct-text">{item.content}</p>}</> : item.story_reply && typeof item.story_reply === 'object' ? <div className={`pc-hub-story-reply-card ${own ? 'own' : ''}`}>
                  <div className="pc-hub-story-reply-head"><span><b>{own ? 'Você' : item.story_reply.name || 'Status'}</b> • Status</span><i style={item.story_reply.image ? { backgroundImage: `url("${String(item.story_reply.image).replaceAll('"', '%22')}")` } : undefined} /></div>
                  <p>{item.content}</p>
                </div> : inviteCodeFromText(item.content) ? <ServerInviteCard preview={invitePreviews[inviteCodeFromText(item.content)]} isMember={serverInviteIsMember(invitePreviews[inviteCodeFromText(item.content)], servers)} onJoin={onJoinServer} onOpen={onOpenServer} /> : parseDirectExpression(item.content) ? <DirectExpression expression={parseDirectExpression(item.content)} /> : <p className="pc-hub-direct-text">{item.content}</p>}
              </div>
            </article>
          })}
          <span ref={directEnd} />
        </div>
        <form className="pc-hub-direct-composer" onSubmit={sendDirect}><input ref={directFileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,.doc,.docx" hidden onChange={(event) => { selectDirectAttachment(event.target.files?.[0]); event.target.value = '' }} /><button type="button" className="pc-hub-direct-attachment-trigger" onClick={() => directFileInput.current?.click()} aria-label="Adicionar anexo" title="Adicionar anexo"><Paperclip /></button>{directAttachment && <button type="button" className="pc-hub-direct-selected-file" onClick={() => setDirectAttachment(null)} title="Remover anexo">{directAttachment.name} ×</button>}<input value={directDraft} onChange={(event) => setDirectDraft(event.target.value)} placeholder={`Conversar com ${nameOf(selectedPerson)}`} autoFocus /><button type="button" className="pc-hub-direct-expression-trigger" onClick={openDirectExpressionPicker} aria-label="Adicionar emoji" title="Adicionar emoji"><Smile /></button></form>
      </main>{renderMemberProfileCard?.(selectedMember, { embedded: true, onClose: () => setSelectedPerson(null), onConversation: () => document.querySelector('.pc-hub-direct-composer input')?.focus(), onShowProfile: () => { setSelectedPerson(null); setSelectedProfile(selectedMember?.profiles || selectedPerson) } })}</div> : section === 'friends' ? FriendsView() : section === 'discover' ? ExploreView() : section === 'saved' ? SavedView() : <main className="pc-hub-feed">
        <section className="pc-hub-stories" aria-label="Histórias"><button onClick={() => myStory ? openStory(profile) : createStory()}><span className={`pc-hub-story-ring own ${myStory ? 'has-story' : 'empty'}`}><Avatar person={profile} size={44} />{!myStory && <i>+</i>}</span><small>Sua história</small></button>{storyPeople.filter((person) => storyId(person) !== myStoryId).slice(0, 7).map((person) => <button key={storyId(person)} onClick={() => openStory(person)} aria-label={`Ver história de ${nameOf(person)}`}><span className="pc-hub-story-ring"><Avatar person={person} size={44} /></span><small>{nameOf(person).split(' ')[0]}</small></button>)}</section>

        <section className={`pc-hub-composer ${mobilePublishOpen ? 'is-open' : ''}`} aria-label="Criar publicação"><div><Avatar person={profile} size={40} /><textarea ref={hubComposerRef} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Compartilhe alguma coisa..." rows={1} /><button onClick={() => setDraft((value) => `${value} 😊`)} aria-label="Adicionar emoji"><Smile /></button></div><button type="button" className="pc-hub-composer-close" onClick={() => setMobilePublishOpen(false)} aria-label="Fechar publicação">×</button><footer><input ref={fileInput} type="file" hidden onChange={(event) => { chooseFile(event.target.files?.[0]); event.target.value = '' }} /><button onClick={() => openPicker('image')}><ImageIcon />Imagem</button><button onClick={() => openPicker('video')}><Video />Vídeo</button><button onClick={addPoll}><ListChecks />Enquete</button><button onClick={() => openPicker('file')}><Paperclip />Anexo</button><span /><button className="pc-hub-audience" onClick={() => setAudience((value) => value === 'Público' ? 'Amigos' : 'Público')}>{audience}</button><button className="pc-hub-publish" disabled={!draft.trim() && !attachment} onClick={addPost}>Publicar</button></footer>{attachment && <div className="pc-attachment-preview-backdrop" role="presentation"><section className="pc-attachment-preview" role="dialog" aria-modal="true" aria-label="Pré-visualização da publicação"><header><div><span>PRÉ-VISUALIZAÇÃO</span><h3>Como sua publicação ficará</h3></div><button type="button" onClick={closeAttachmentPreview} aria-label="Cancelar anexo">×</button></header><div className="pc-attachment-preview-body">{attachment.kind === 'image' && attachment.url && <img src={attachment.url} alt="Pré-visualização da imagem" />}{attachment.kind === 'video' && attachment.url && <div className="pc-attachment-preview-player"><GlassVideoPlayer src={attachment.url} label="Player de pré-visualização do vídeo" /></div>}{attachment.kind === 'poll' && <div className="pc-attachment-preview-poll"><b>{attachment.question}</b>{attachment.options.map((option) => <span key={option.label}><ListChecks size={15} />{option.label}</span>)}</div>}{!attachment.url && attachment.kind !== 'poll' && <div className="pc-attachment-preview-file"><Paperclip size={30} /><b>{attachment.name}</b><small>Arquivo anexado à publicação</small></div>}</div><footer><button type="button" className="pc-attachment-cancel" onClick={closeAttachmentPreview}>Cancelar</button><button type="button" className="pc-attachment-publish" onClick={addPost}>Publicar</button></footer></section></div>}</section>

        {attachment && AttachmentPreview()}
        <div className="pc-hub-feed-head"><span>{sectionLabels[section]}</span><small>{visiblePosts.length} publicações</small></div>
        {section === 'events' ? <section className="pc-hub-events"><article><CalendarDays /><div><b>Encontro da comunidade</b><span>Hoje · 20:00</span></div><button onClick={() => onNotice('Presença confirmada')}>Participar</button></article><article><Film /><div><b>Noite de vídeos</b><span>Sábado · 21:30</span></div><button onClick={() => onNotice('Lembrete ativado')}>Lembrar</button></article></section>
          : visiblePosts.length ? visiblePosts.map((post) => <Post key={post.id} post={post} viewerId={profile?.id} sharePeople={sharePeople} onDelete={deletePost} onViewAccount={openPostAccount} onShareToFriend={sharePostWithFriend} onLike={() => updatePost(post.id, (item) => ({ liked: !item.liked, likes: item.likes + (item.liked ? -1 : 1) }))} onSave={() => updatePost(post.id, (item) => ({ saved: !item.saved }))} onShare={() => share(post)} onComment={(value) => addComment(post.id, value)} onVote={(optionIndex) => updatePost(post.id, (item) => ({ attachment: { ...item.attachment, options: item.attachment.options.map((option, index) => index === optionIndex ? { ...option, votes: option.votes + 1 } : option) } }))} />) : <div className="pc-hub-empty"><Bookmark /><h3>Nada por aqui ainda</h3><p>Publique algo ou escolha outra seção.</p></div>}
      </main>}
    </div>
    {selectedPost && <div className="pc-post-viewer-backdrop" role="presentation" onClick={() => setSelectedPostId(null)}><section className="pc-post-viewer" role="dialog" aria-modal="true" aria-label={`Publicação de ${nameOf(selectedPost.author)}`} onClick={(event) => event.stopPropagation()}><button type="button" className="pc-post-viewer-close" onClick={() => setSelectedPostId(null)} aria-label="Fechar publicação">×</button><Post post={selectedPost} viewerId={profile?.id} sharePeople={sharePeople} onDelete={(post) => { deletePost(post); setSelectedPostId(null) }} onViewAccount={openPostAccount} onShareToFriend={sharePostWithFriend} onLike={() => updatePost(selectedPost.id, (item) => ({ liked: !item.liked, likes: item.likes + (item.liked ? -1 : 1) }))} onSave={() => updatePost(selectedPost.id, (item) => ({ saved: !item.saved }))} onShare={() => share(selectedPost)} onComment={(value) => addComment(selectedPost.id, value)} onVote={(optionIndex) => updatePost(selectedPost.id, (item) => ({ attachment: { ...item.attachment, options: item.attachment.options.map((option, index) => index === optionIndex ? { ...option, votes: option.votes + 1 } : option) } }))} /></section></div>}
    {mobilePublishOpen && publishStep === 'choose' && <div className="pc-hub-publish-chooser-modal" role="dialog" aria-modal="true" aria-label="Escolher tipo de publicação" onClick={() => setMobilePublishOpen(false)}><div className="pc-hub-publish-chooser-card" onClick={(event) => event.stopPropagation()}><button type="button" className="pc-hub-publish-chooser-close" onClick={() => setMobilePublishOpen(false)} aria-label="Fechar publicação">×</button><b>Onde publicar?</b><div className="pc-hub-publish-destinations">{['Público', 'Amigos', 'Storys'].map((option) => <button type="button" key={option} className={audience === option ? 'active' : ''} onClick={() => setAudience(option)}><span>{option}</span>{audience === option && <Check size={17} />}</button>)}</div><b>O que você quer publicar?</b><div className="pc-hub-publish-types"><button type="button" onClick={() => openPicker('image')}><ImageIcon /><span>Imagem</span></button><button type="button" onClick={() => openPicker('video')}><Video /><span>Vídeo</span></button><button type="button" onClick={addPoll}><ListChecks /><span>Enquete</span></button></div></div></div>}
    {storyComposer && <div className="pc-story-compose-backdrop" onClick={() => setStoryComposer(false)}><div className="pc-story-compose" role="dialog" aria-modal="true" aria-label="Adicionar história" onClick={(event) => event.stopPropagation()}>
      <header><h2>Adicionar história</h2><button type="button" aria-label="Fechar" onClick={() => setStoryComposer(false)}><X /></button></header>
      {storyCreateMode === 'options' && <div className="pc-story-compose-options">
        <button type="button" onClick={() => { if (storyFileRef.current) { storyFileRef.current.accept = 'image/*'; storyFileRef.current.click() } }}><ImageIcon size={22} /><span><b>Imagem</b><small>Escolha uma imagem do seu dispositivo</small></span></button>
        <button type="button" onClick={() => { if (storyFileRef.current) { storyFileRef.current.accept = 'video/*'; storyFileRef.current.click() } }}><Video size={22} /><span><b>Vídeo</b><small>Escolha um vídeo do seu dispositivo</small></span></button>
        <button type="button" onClick={() => setStoryCreateMode('poll')}><ListChecks size={22} /><span><b>Enquete</b><small>Faça uma pergunta para seus amigos</small></span></button>
        <input ref={storyFileRef} type="file" accept="image/*" hidden onChange={(event) => { chooseStoryFile(event.target.files?.[0]); event.target.value = '' }} />
      </div>}
      {storyCreateMode === 'poll' && <form className="pc-story-compose-link" onSubmit={savePollStory}>
        <label>Pergunta<input autoFocus value={storyPollQuestion} onChange={(event) => setStoryPollQuestion(event.target.value)} placeholder="O que você prefere?" /></label>
        {storyPollOptions.map((option, index) => <label key={index}>Opção {index + 1}<input value={option} onChange={(event) => setStoryPollOptions((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder={`Opção ${index + 1}`} /></label>)}
        <div><button type="button" onClick={() => setStoryCreateMode('options')}>Voltar</button><button type="submit" className="primary-button" disabled={!storyPollQuestion.trim() || storyPollOptions.filter(Boolean).length < 2}>Publicar enquete</button></div>
      </form>}
      {myStory && <button type="button" className="pc-story-compose-remove" onClick={() => void removeMyStory()}>Remover história atual</button>}
    </div></div>}
    {expressionPicker && <Suspense fallback={null}><ExpressionPicker servers={servers} initialTab={expressionPicker.tab} position={expressionPicker} onPick={pickDirectExpression} onClose={() => setExpressionPicker(null)} /></Suspense>}
    {storyPerson && <StoryViewer person={storyPerson} viewerId={profile?.id} people={storyPeople} interaction={currentStory} comment={storyComment} onCommentChange={setStoryComment} onComment={replyStory} onLike={toggleStoryLike} onVote={voteStory} onMove={moveStory} onFinish={finishStory} onDelete={removeMyStory} onClose={() => setStoryPerson(null)} />}
  </section>
}

const STORY_DURATION_MS = 30000

function StoryViewer({ person, viewerId, people, interaction, comment, onCommentChange, onComment, onLike, onVote, onMove, onFinish, onDelete, onClose }) {
  const isOwnStory = person?.id === viewerId
  const image = interaction.kind === 'poll' ? '' : interaction.media || person?.avatar_url || ''
  const caption = interaction.caption || person?.custom_status || person?.bio || ''
  const pollOptions = Array.isArray(interaction.pollOptions) ? interaction.pollOptions : []
  const pollVotes = interaction.pollVotes && typeof interaction.pollVotes === 'object' ? interaction.pollVotes : {}
  const selectedPollOption = viewerId ? pollVotes[viewerId] : undefined
  const pollCounts = pollOptions.map((_, index) => Object.values(pollVotes).filter((value) => Number(value) === index).length)
  const [progress, setProgress] = useState(0)
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(false)
  const storyKey = person?.id || person?.username || ''
  const moveRef = useRef(onMove)
  moveRef.current = onMove
  const finishRef = useRef(onFinish)
  finishRef.current = onFinish

  useEffect(() => { pausedRef.current = paused }, [paused])
  useEffect(() => {
    setProgress(0)
    const started = Date.now()
    const timer = window.setInterval(() => {
      if (pausedRef.current) return
      const next = Math.min(100, (Date.now() - started) / (STORY_DURATION_MS / 100))
      setProgress(next)
      if (next >= 100) { window.clearInterval(timer); finishRef.current?.() }
    }, 100)
    return () => { window.clearInterval(timer) }
  }, [storyKey])

  return <div className="wa-story-backdrop" role="dialog" aria-modal="true" aria-label={isOwnStory ? 'Minha publicação' : `Status de ${nameOf(person)}`} style={image ? { '--story-bg': `url("${image.replaceAll('"', '%22')}")` } : undefined}>
    <section className="wa-story" onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerLeave={() => setPaused(false)}>
      <div className="wa-story-progress" aria-hidden="true"><i style={{ width: `${progress}%` }} /></div>
      <header className="wa-story-head">
        <Avatar person={person} size={38} />
        <span><b>{isOwnStory ? 'Minha Publicação' : nameOf(person)}</b><small>Agora</small></span>
        <button type="button" onClick={onClose} aria-label="Fechar status"><X /></button>
      </header>
      <div className={`wa-story-visual ${image ? 'has-image' : ''}`} style={image && interaction.kind !== 'video' ? { backgroundImage: `url("${image.replaceAll('"', '%22')}")` } : undefined}>{interaction.kind === 'video' && image ? <video src={image} autoPlay muted loop playsInline /> : interaction.kind === 'poll' ? <div className="wa-story-poll"><b>{interaction.caption || 'Enquete'}</b>{pollOptions.map((option, index) => <button type="button" key={option} className={selectedPollOption === index ? 'selected' : ''} onClick={() => onVote?.(index)} disabled={selectedPollOption !== undefined}><span>{option}</span><small>{pollCounts[index]} voto{pollCounts[index] === 1 ? '' : 's'}</small></button>)}</div> : !image && <Avatar person={person} size={104} />}</div>
      {caption && <p className="wa-story-caption">{caption}</p>}
      {people.length > 1 && <>
        <button type="button" className="wa-story-nav previous" onClick={() => { setProgress(0); onMove(-1) }} aria-label="Status anterior"><ChevronLeft /></button>
        <button type="button" className="wa-story-nav next" onClick={() => { setProgress(0); finishRef.current?.() }} aria-label="Próximo status"><ChevronRight /></button>
      </>}
      {isOwnStory ? <button type="button" className="wa-story-delete" onClick={() => void onDelete?.()} aria-label="Excluir minha publicação"><ChevronUp size={22} /><span>Excluir</span></button> : <form className="wa-story-reply" onSubmit={(event) => { event.preventDefault(); onComment() }} onClick={(event) => event.stopPropagation()}>
        <input value={comment} maxLength={300} onChange={(event) => onCommentChange(event.target.value)} placeholder="Responder..." aria-label="Responder ao status" />
        <button type="button" className={interaction.liked ? 'active' : ''} onClick={onLike} aria-pressed={interaction.liked} aria-label="Curtir status"><Heart fill={interaction.liked ? 'currentColor' : 'none'} /></button>
        <button type="submit" disabled={!comment.trim()} aria-label="Enviar resposta"><Send /></button>
      </form>}
    </section>
  </div>
}

function Post({ post, viewerId, sharePeople = [], onDelete, onViewAccount, onShareToFriend, onLike, onSave, onShare, onComment, onVote }) {
  const [comment, setComment] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [shareQuery, setShareQuery] = useState('')
  const menuRef = useRef(null)
  const isOwner = post.author?.id === viewerId || post.author_id === viewerId
  const shareRows = sharePeople.filter((person) => `${nameOf(person)} ${person.username || ''}`.toLocaleLowerCase('pt-BR').includes(shareQuery.trim().toLocaleLowerCase('pt-BR')))
  useEffect(() => {
    if (!menuOpen) return undefined
    const close = (event) => { if (!menuRef.current?.contains(event.target)) setMenuOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menuOpen])
  const isVideoPost = post.attachment?.kind === 'video' && post.attachment.url
  const isMediaPost = (post.attachment?.kind === 'image' || isVideoPost) && post.attachment.url
  const actions = <div className="pc-hub-post-actions"><button className={post.liked ? 'active' : ''} onClick={onLike}><Heart fill={post.liked ? 'currentColor' : 'none'} />{post.likes}</button><button onClick={() => document.getElementById(`comment-${post.id}`)?.focus()}><MessageCircle />{post.comments.length}</button><button onClick={onShare}><Share2 />Compartilhar</button><button className={post.saved ? 'active save' : 'save'} onClick={onSave} aria-label={post.saved ? 'Remover dos salvos' : 'Salvar'}><Bookmark fill={post.saved ? 'currentColor' : 'none'} /></button></div>
  return <article className={`pc-hub-post ${isMediaPost ? 'is-media-post' : ''}`}><header><button type="button" className="pc-hub-post-author" onClick={() => onViewAccount?.(post.author)} aria-label={`Ver perfil de ${nameOf(post.author)}`}><Avatar person={post.author} size={42} /><span><b>{nameOf(post.author)}</b><small>{post.time}</small></span></button><div className="pc-hub-post-menu-wrap" ref={menuRef}><button type="button" aria-label="Mais opções" onClick={() => { setMenuOpen((open) => !open); setShareOpen(false) }}><MoreHorizontal /></button>{menuOpen && <div className="pc-hub-post-menu" role="menu"><button type="button" onClick={() => { onViewAccount?.(post.author); setMenuOpen(false) }}>Ver Conta</button><button type="button" onClick={() => setShareOpen((open) => !open)}>Compartilhar</button>{isOwner && <button type="button" className="danger" onClick={() => { onDelete?.(post); setMenuOpen(false) }}>Excluir</button>}{shareOpen && <div className="pc-hub-post-share"><label><Search size={15} /><input autoFocus value={shareQuery} onChange={(event) => setShareQuery(event.target.value)} placeholder="Buscar amigos" /></label><div>{shareRows.length ? shareRows.map((person) => <button type="button" key={person.id} onClick={() => { onShareToFriend?.(person, post); setMenuOpen(false); setShareOpen(false) }}><Avatar person={person} size={28} showPresence /><span><b>{nameOf(person)}</b><small>{person.status === 'offline' || person.status === 'invisible' ? 'Offline' : 'Disponível'}</small></span></button>) : <small className="pc-hub-post-share-empty">Nenhum amigo encontrado</small>}</div></div>}</div>}</div></header><p>{post.text}</p>{post.media && <div className={`pc-hub-media ${post.media}`}><span /><span /></div>}{isMediaPost && <div className="pc-hub-media-post-frame">{post.attachment.kind === 'image' ? <img className="pc-hub-uploaded-image" src={post.attachment.url} alt={post.attachment.name} /> : <div className="pc-hub-uploaded-video"><GlassVideoPlayer src={post.attachment.url} label={`Vídeo publicado por ${nameOf(post.author)}`} /></div>}</div>}{post.attachment && post.attachment.kind !== 'image' && post.attachment.kind !== 'video' && post.attachment.kind !== 'poll' && <div className="pc-hub-file"><FileText />{post.attachment.name}</div>}{post.attachment?.kind === 'poll' && <div className="pc-hub-post-poll"><b>{post.attachment.question}</b>{post.attachment.options.map((option, index) => <button key={option.label} onClick={() => onVote(index)}><span>{option.label}</span><small>{option.votes} votos</small></button>)}</div>}{actions}{post.comments.slice(-2).map((item) => <p className="pc-hub-comment" key={item.id}><b>{nameOf(item.author)}</b> {item.text}</p>)}<form className="pc-hub-comment-form" onSubmit={(event) => { event.preventDefault(); onComment(comment); setComment('') }}><Avatar person={post.author} size={28} /><input id={`comment-${post.id}`} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Escreva um comentário..." /><button aria-label="Enviar comentário"><Send size={15} /></button></form></article>
}
