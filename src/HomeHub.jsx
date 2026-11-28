import { useMemo, useRef, useState, useEffect } from 'react'
import {
  Bell, Bookmark, CalendarDays, ChevronLeft, ChevronRight, Compass, FileText, Film, Gamepad2, Heart, Home, Image as ImageIcon,
  ListChecks, MessageCircle, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Paperclip, Phone, Search, Send, Share2, Smile,
  Users, Video, X,
} from 'lucide-react'
import { hasSupabase, supabase } from './supabase'
import UserDock from './UserDock.jsx'
import GamerMode from './GamerMode.jsx'
import { adjacentStory, readStoryInteractions, saveStoryInteractions, storyId } from './storyInteractions.js'
import { useAvatarImage } from './avatarImage.js'
import './home-hub.css'

const sectionLabels = { feed: 'Feed', discover: 'Descobrir', friends: 'Amigos', gamer: 'Modo gamer', saved: 'Salvos', events: 'Eventos' }
const storageKey = (id) => `polcord.home.posts.${id || 'local'}`

function nameOf(person) { return person?.display_name || person?.username || 'Usuário' }
function initials(person) { return nameOf(person).split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() }
function Avatar({ person, size = 40, showPresence = false }) {
  const imageUrl = useAvatarImage(person?.avatar_url)
  return <span className="pc-hub-avatar" style={{ width: size, height: size }}>{imageUrl ? <img src={imageUrl} alt="" /> : initials(person)}{showPresence && person?.status && <i className={`pc-hub-presence ${person.status}`} />}</span>
}
function seedPosts(profile, people) {
  const other = people.find((person) => person !== profile) || profile
  return [
    { id: 'polcord-welcome', author: profile, text: 'Bem-vindo à Home do POLCORD! Compartilhe novidades, imagens e momentos com a comunidade.', time: 'Agora', likes: 18, liked: false, saved: false, comments: [], media: 'aurora' },
    { id: 'polcord-community', author: other, text: 'Um espaço para descobrir pessoas, acompanhar amigos e continuar suas conversas.', time: 'Hoje', likes: 9, liked: false, saved: false, comments: [], media: 'waves' },
  ]
}
function readPosts(profile, people) {
  try { return JSON.parse(localStorage.getItem(storageKey(profile?.id)) || 'null') || seedPosts(profile, people) }
  catch { return seedPosts(profile, people) }
}

export default function HomeHub({ profile, members, messages, requestedSection, onRequestedSectionHandled, onNotice, renderMemberProfileCard, onOpenProfile, onOpenSettings, call, callChannelName, onOpenCall, soundboardOpen, soundboardVolume, soundboardTriggerRef, onToggleSoundboard }) {
  const people = useMemo(() => {
    const seen = new Set(), rows = [profile, ...(members || []).map((item) => item.profiles)].filter(Boolean)
    return rows.filter((person) => { const key = person.id || person.username || nameOf(person); if (seen.has(key)) return false; seen.add(key); return true })
  }, [profile, members])
  const [section, setSection] = useState('feed')
  const [messageQuery, setMessageQuery] = useState('')
  const [chatsCollapsed, setChatsCollapsed] = useState(false)
  const [selectedPerson, setSelectedPerson] = useState(null)
  const [directDraft, setDirectDraft] = useState('')
  const [directMessages, setDirectMessages] = useState([])
  const [sendingDirect, setSendingDirect] = useState(false)
  const [draft, setDraft] = useState('')
  const [audience, setAudience] = useState('Público')
  const [attachment, setAttachment] = useState(null)
  const [posts, setPosts] = useState(() => readPosts(profile, people))
  const [storyPerson, setStoryPerson] = useState(null)
  const [storyComment, setStoryComment] = useState('')
  const [storyInteractions, setStoryInteractions] = useState(() => readStoryInteractions(profile?.id))
  const fileInput = useRef(null)
  const fileKind = useRef('image')
  const directEnd = useRef(null)
  const chatsBeforeGamer = useRef(false)
  useEffect(() => {
    try { localStorage.setItem(storageKey(profile?.id), JSON.stringify(posts)) }
    catch { /* O feed continua utilizável mesmo quando o armazenamento local estiver cheio. */ }
  }, [posts, profile?.id])

  useEffect(() => {
    if (!hasSupabase || !profile?.id) return undefined
    let active = true
    async function loadDirectMessages() {
      const { data, error } = await supabase.from('direct_messages').select('*')
        .or(`sender_id.eq.${profile.id},recipient_id.eq.${profile.id}`)
        .order('created_at', { ascending: true }).limit(500)
      if (!active) return
      if (error) onNotice('Não foi possível carregar as conversas.')
      else setDirectMessages(data || [])
    }
    void loadDirectMessages()
    const channel = supabase.channel(`direct-messages:${profile.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, ({ new: row }) => {
        if (row.sender_id !== profile.id && row.recipient_id !== profile.id) return
        setDirectMessages((current) => current.some((item) => item.id === row.id) ? current : [...current, row])
      }).subscribe()
    return () => { active = false; void supabase.removeChannel(channel) }
  }, [profile?.id, onNotice])

  const filteredPeople = people.filter((person) => person.id !== profile?.id && nameOf(person).toLocaleLowerCase('pt-BR').includes(messageQuery.toLocaleLowerCase('pt-BR')))
  const selectedMessages = selectedPerson ? directMessages.filter((item) =>
    (item.sender_id === profile?.id && item.recipient_id === selectedPerson.id)
    || (item.sender_id === selectedPerson.id && item.recipient_id === profile?.id)) : []
  const unreadDirectCount = directMessages.filter((item) => item.recipient_id === profile?.id && !item.read_at).length
  const selectedMember = selectedPerson ? members.find((item) => item.user_id === selectedPerson.id) || { user_id: selectedPerson.id, role: 'member', profiles: selectedPerson } : null
  const storyPeople = useMemo(() => people.filter((person) => storyId(person) && storyId(person) !== storyId(profile)), [people, profile])
  const currentStory = storyPerson ? storyInteractions[storyId(storyPerson)] || { liked: false, comments: [] } : { liked: false, comments: [] }
  const visiblePosts = posts.filter((post) => {
    if (section === 'saved' && !post.saved) return false
    return true
  })

  function addPost() {
    const text = draft.trim()
    if (!text && !attachment) return
    setPosts((current) => [{ id: crypto.randomUUID(), author: profile, text, time: 'Agora', likes: 0, liked: false, saved: false, comments: [], attachment }, ...current])
    setDraft(''); setAttachment(null); setSection('feed'); onNotice('Publicação criada')
  }
  function chooseFile(file) {
    if (!file) return
    if (file.size > 2 * 1024 * 1024) return onNotice('Escolha um arquivo de até 2 MB para a Home.')
    const kind = fileKind.current
    if (kind === 'image' && file.type.startsWith('image/')) {
      const reader = new FileReader()
      reader.onload = () => setAttachment({ kind, name: file.name, url: reader.result })
      reader.readAsDataURL(file)
    } else setAttachment({ kind, name: file.name })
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
  }
  function updatePost(id, change) { setPosts((current) => current.map((post) => post.id === id ? { ...post, ...change(post) } : post)) }
  function addComment(id, value) {
    const text = value.trim(); if (!text) return
    updatePost(id, (post) => ({ comments: [...post.comments, { id: crypto.randomUUID(), author: profile, text }] }))
  }
  function openStory(person) { setStoryPerson(person); setStoryComment('') }
  function moveStory(direction) {
    setStoryPerson((current) => adjacentStory(storyPeople, current, direction))
    setStoryComment('')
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
  async function share(post) {
    const text = `${nameOf(post.author)} no POLCORD: ${post.text}`
    try { await navigator.clipboard.writeText(text); onNotice('Publicação copiada') }
    catch { onNotice('Não foi possível copiar a publicação.') }
  }
  useEffect(() => { directEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [selectedMessages.length, selectedPerson?.id])
  useEffect(() => {
    if (!selectedPerson?.id || !profile?.id) return undefined
    const unreadIds = directMessages.filter((item) => item.sender_id === selectedPerson.id && item.recipient_id === profile.id && !item.read_at).map((item) => item.id)
    if (!unreadIds.length) return undefined
    let active = true
    const readAt = new Date().toISOString()
    async function markConversationRead() {
      if (hasSupabase) {
        const { error } = await supabase.from('direct_messages').update({ read_at: readAt })
          .eq('sender_id', selectedPerson.id).eq('recipient_id', profile.id).is('read_at', null)
        if (error || !active) return
      }
      setDirectMessages((current) => current.map((item) => unreadIds.includes(item.id) ? { ...item, read_at: readAt } : item))
    }
    void markConversationRead()
    return () => { active = false }
  }, [selectedPerson?.id, profile?.id, directMessages])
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
    if (nextSection === 'gamer' && section !== 'gamer') {
      chatsBeforeGamer.current = chatsCollapsed
      setChatsCollapsed(true)
    } else if (section === 'gamer' && nextSection !== 'gamer') {
      setChatsCollapsed(chatsBeforeGamer.current)
    }
    setSelectedPerson(null)
    setSection(nextSection)
  }
  useEffect(() => {
    if (requestedSection?.section === 'gamer') {
      openSection('gamer')
      onRequestedSectionHandled?.()
    } else if (requestedSection?.section === 'direct') {
      const person = people.find((item) => item.id === requestedSection.personId)
      if (person) {
        openSection('feed')
        setSelectedPerson(person)
      }
      onRequestedSectionHandled?.()
    }
  }, [requestedSection?.id])
  const tabIndex = { feed: 0, discover: 1, friends: 2 }[section]
  function latestMessage(person) {
    return [...directMessages].reverse().find((item) =>
      (item.sender_id === profile?.id && item.recipient_id === person.id)
      || (item.sender_id === person.id && item.recipient_id === profile?.id))
  }
  async function sendDirect(event) {
    event.preventDefault()
    const content = directDraft.trim()
    if (!content || !selectedPerson?.id || !profile?.id || sendingDirect) return
    setSendingDirect(true)
    if (!hasSupabase) {
      setDirectMessages((current) => [...current, { id: crypto.randomUUID(), sender_id: profile.id, recipient_id: selectedPerson.id, content, created_at: new Date().toISOString() }])
      setDirectDraft(''); setSendingDirect(false); return
    }
    const { data, error } = await supabase.from('direct_messages')
      .insert({ sender_id: profile.id, recipient_id: selectedPerson.id, content }).select().single()
    if (error) onNotice('Não foi possível enviar a mensagem.')
    else {
      setDirectMessages((current) => current.some((item) => item.id === data.id) ? current : [...current, data])
      setDirectDraft('')
    }
    setSendingDirect(false)
  }

  return <section className={`pc-hub ${chatsCollapsed ? 'chats-collapsed' : ''} ${selectedPerson ? 'direct-open' : ''}`} aria-label="Home do POLCORD">
    <header className="pc-hub-topbar" aria-hidden={!!selectedPerson} inert={selectedPerson ? '' : undefined}>
      <strong>POLCORD</strong>
      <nav className={`pc-hub-glass-tabs ${selectedPerson || tabIndex === undefined ? 'inactive' : ''}`} style={{ '--pc-tab-index': tabIndex ?? 0 }} aria-label="Navegação da Home">
        <button className={!selectedPerson && section === 'feed' ? 'active' : ''} onClick={() => openSection('feed')} aria-label="Home"><Home /><span>Home</span></button>
        <button className={!selectedPerson && section === 'discover' ? 'active' : ''} onClick={() => openSection('discover')} aria-label="Explorar"><Compass /><span>Explorar</span></button>
        <button className={!selectedPerson && section === 'friends' ? 'active' : ''} onClick={() => openSection('friends')} aria-label="Amigos"><Users /><span>Amigos</span></button>
      </nav>
      <div className="pc-hub-top-actions"><button onClick={() => onNotice('Você está em dia com as notificações.')} aria-label="Notificações"><Bell /></button><button onClick={() => openSection('saved')} aria-label="Salvos"><Bookmark /></button><button type="button" className={`pc-hub-gamer-glass ${!selectedPerson && section === 'gamer' ? 'active' : ''}`} aria-label="Modo Gamer" aria-pressed={!selectedPerson && section === 'gamer'} onClick={() => openSection('gamer')}><Gamepad2 /><span>Modo Gamer</span></button></div>
    </header>

    <div className={`pc-hub-layout ${selectedPerson ? 'chat-open' : ''}`}>
      <aside id="pc-hub-conversations" className="pc-hub-chats">
        <div className="pc-hub-chats-title"><h2>Conversas</h2><button type="button" className="pc-hub-chats-toggle" aria-controls="pc-hub-conversations" aria-expanded={!chatsCollapsed} aria-label={chatsCollapsed ? 'Expandir conversas' : 'Recolher conversas'} title={chatsCollapsed ? 'Expandir conversas' : 'Recolher conversas'} onClick={() => setChatsCollapsed((value) => !value)}>{chatsCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}</button></div>
        <label className="pc-hub-chat-search"><Search size={16} /><input value={messageQuery} onChange={(event) => setMessageQuery(event.target.value)} placeholder="Buscar conversas" /></label>
        <div className="pc-hub-chat-list">{filteredPeople.map((person) => {
          const latest = latestMessage(person)
          return <button key={person.id || person.username} className={selectedPerson?.id === person.id ? 'active' : ''} onClick={() => setSelectedPerson(person)}><Avatar person={person} size={39} /><span><b>{nameOf(person)}</b><small>{latest?.content || 'Iniciar uma conversa'}</small></span></button>
        })}{!filteredPeople.length && <p>Nenhuma conversa encontrada.</p>}</div>
        <UserDock profile={profile} avatar={<Avatar person={profile} size={36} showPresence />} call={call} channelName={callChannelName} onOpenCall={onOpenCall} onOpenProfile={onOpenProfile} onOpenSettings={onOpenSettings} soundboardOpen={soundboardOpen} soundboardVolume={soundboardVolume} soundboardTriggerRef={soundboardTriggerRef} onToggleSoundboard={onToggleSoundboard} />
      </aside>

      {selectedPerson ? <div className="pc-hub-direct-area"><main className="pc-hub-direct-view">
        <header><button className="pc-hub-direct-back" onClick={() => setSelectedPerson(null)} aria-label={unreadDirectCount ? `Voltar ao feed, ${unreadDirectCount} mensagens não lidas` : 'Voltar ao feed'}><ChevronLeft />{unreadDirectCount > 0 && <span aria-hidden="true">{unreadDirectCount > 99 ? '99+' : unreadDirectCount}</span>}</button><Avatar person={selectedPerson} size={42} /><span><b>{nameOf(selectedPerson)}</b><small>@{selectedPerson.username || 'usuario'}</small></span><div className="pc-hub-direct-actions"><span className="pc-hub-call-actions" role="group" aria-label="Chamadas"><button onClick={() => onNotice(`Chamada de voz com ${nameOf(selectedPerson)} estará disponível em breve.`)} aria-label={`Iniciar chamada de voz com ${nameOf(selectedPerson)}`} title="Chamada de voz"><Phone /></button><button onClick={() => onNotice(`Chamada de vídeo com ${nameOf(selectedPerson)} estará disponível em breve.`)} aria-label={`Iniciar chamada de vídeo com ${nameOf(selectedPerson)}`} title="Chamada de vídeo"><Video /></button></span><button onClick={() => onNotice('Mais opções da conversa estarão disponíveis em breve.')} aria-label="Mais opções" title="Mais opções"><MoreHorizontal /></button></div></header>
        <div className="pc-hub-direct-messages">
          {!selectedMessages.length && <div className="pc-hub-direct-empty"><Avatar person={selectedPerson} size={68} /><h2>{nameOf(selectedPerson)}</h2><p>Este é o começo da conversa entre vocês.</p></div>}
          {selectedMessages.map((item, index) => {
            const own = item.sender_id === profile?.id
            const grouped = selectedMessages[index - 1]?.sender_id === item.sender_id
            const sender = own ? profile : selectedPerson
            return <article key={item.id} className={`pc-hub-direct-row ${own ? 'own' : ''} ${grouped ? 'grouped' : ''}`} aria-label={`${nameOf(sender)}: ${item.content}`} data-from={own ? 'user' : 'assistant'}>
              <Avatar person={sender} size={34} />
              <div className="pc-hub-direct-content">
                {!grouped && <b>{nameOf(sender)}</b>}
                <div className="pc-hub-direct-bubble" data-glass-motion>{item.content}</div>
                <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time>
              </div>
            </article>
          })}
          <span ref={directEnd} />
        </div>
        <form className="pc-hub-direct-composer" onSubmit={sendDirect}><button type="button" onClick={() => setDirectDraft((value) => `${value} 😊`)} aria-label="Adicionar emoji"><Smile /></button><input value={directDraft} onChange={(event) => setDirectDraft(event.target.value)} placeholder={`Conversar com ${nameOf(selectedPerson)}`} autoFocus /><button disabled={!directDraft.trim() || sendingDirect} aria-label="Enviar mensagem"><Send /></button></form>
      </main>{renderMemberProfileCard?.(selectedMember, { embedded: true, onClose: () => setSelectedPerson(null), onConversation: () => document.querySelector('.pc-hub-direct-composer input')?.focus() })}</div> : section === 'gamer' ? <GamerMode onNotice={onNotice} /> : <main className="pc-hub-feed">
        <section className="pc-hub-stories" aria-label="Histórias"><button onClick={() => onNotice('Criador de histórias será aberto em breve.')}><span className="pc-hub-story-ring own"><Avatar person={profile} size={44} /><i>+</i></span><small>Sua história</small></button>{storyPeople.slice(0, 7).map((person) => <button key={storyId(person)} onClick={() => openStory(person)} aria-label={`Ver história de ${nameOf(person)}`}><span className="pc-hub-story-ring"><Avatar person={person} size={44} /></span><small>{nameOf(person).split(' ')[0]}</small></button>)}</section>

        <section className="pc-hub-composer"><div><Avatar person={profile} size={40} /><textarea value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Compartilhe alguma coisa..." rows={1} /><button onClick={() => setDraft((value) => `${value} 😊`)} aria-label="Adicionar emoji"><Smile /></button></div>{attachment && <div className="pc-hub-attachment"><Paperclip size={15} />{attachment.question || attachment.name}<button onClick={() => setAttachment(null)} aria-label="Remover anexo">×</button></div>}<footer><input ref={fileInput} type="file" hidden onChange={(event) => { chooseFile(event.target.files?.[0]); event.target.value = '' }} /><button onClick={() => openPicker('image')}><ImageIcon />Imagem</button><button onClick={() => openPicker('video')}><Video />Vídeo</button><button onClick={addPoll}><ListChecks />Enquete</button><button onClick={() => openPicker('file')}><Paperclip />Anexo</button><span /><button className="pc-hub-audience" onClick={() => setAudience((value) => value === 'Público' ? 'Amigos' : 'Público')}>{audience}</button><button className="pc-hub-publish" disabled={!draft.trim() && !attachment} onClick={addPost}>Publicar</button></footer></section>

        <div className="pc-hub-feed-head"><span>{sectionLabels[section]}</span><small>{visiblePosts.length} publicações</small></div>
        {section === 'friends' ? <section className="pc-hub-people-grid">{people.filter((person) => person.id !== profile?.id).map((person) => <button key={person.id || person.username} onClick={() => setSelectedPerson(person)}><Avatar person={person} size={54} /><span><b>{nameOf(person)}</b><small>@{person.username || 'usuario'}</small></span></button>)}</section>
          : section === 'events' ? <section className="pc-hub-events"><article><CalendarDays /><div><b>Encontro da comunidade</b><span>Hoje · 20:00</span></div><button onClick={() => onNotice('Presença confirmada')}>Participar</button></article><article><Film /><div><b>Noite de vídeos</b><span>Sábado · 21:30</span></div><button onClick={() => onNotice('Lembrete ativado')}>Lembrar</button></article></section>
          : visiblePosts.length ? visiblePosts.map((post) => <Post key={post.id} post={post} onLike={() => updatePost(post.id, (item) => ({ liked: !item.liked, likes: item.likes + (item.liked ? -1 : 1) }))} onSave={() => updatePost(post.id, (item) => ({ saved: !item.saved }))} onShare={() => share(post)} onComment={(value) => addComment(post.id, value)} onVote={(optionIndex) => updatePost(post.id, (item) => ({ attachment: { ...item.attachment, options: item.attachment.options.map((option, index) => index === optionIndex ? { ...option, votes: option.votes + 1 } : option) } }))} />) : <div className="pc-hub-empty"><Bookmark /><h3>Nada por aqui ainda</h3><p>Publique algo ou escolha outra seção.</p></div>}
      </main>}
    </div>
    {storyPerson && <StoryViewer person={storyPerson} people={storyPeople} interaction={currentStory} comment={storyComment} onCommentChange={setStoryComment} onComment={addStoryComment} onLike={toggleStoryLike} onMove={moveStory} onClose={() => setStoryPerson(null)} />}
  </section>
}

function StoryViewer({ person, people, interaction, comment, onCommentChange, onComment, onLike, onMove, onClose }) {
  const image = person?.banner_url || person?.avatar_url || ''
  const comments = Array.isArray(interaction.comments) ? interaction.comments : []
  return <div className="pc-story-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="pc-story-viewer" role="dialog" aria-modal="true" aria-label={`História de ${nameOf(person)}`}>
      <div className="pc-story-stage">
        <div className="pc-story-progress" aria-hidden="true"><i /></div>
        <header className="pc-story-author"><Avatar person={person} size={38} /><span><b>{nameOf(person)}</b><small>Agora</small></span><button onClick={onClose} aria-label="Fechar história"><X /></button></header>
        {people.length > 1 && <><button className="pc-story-nav previous" onClick={() => onMove(-1)} aria-label="História anterior"><ChevronLeft /></button><button className="pc-story-nav next" onClick={() => onMove(1)} aria-label="Próxima história"><ChevronRight /></button></>}
        <div className={`pc-story-visual ${image ? 'has-image' : ''}`} style={image ? { backgroundImage: `linear-gradient(180deg, transparent 58%, rgba(2, 6, 23, .86)), url("${image.replaceAll('"', '%22')}")` } : undefined}>{!image && <Avatar person={person} size={104} />}</div>
        <p className="pc-story-caption">{person?.custom_status || person?.bio || 'Compartilhou um momento com você.'}</p>
      </div>
      <aside className="pc-story-comments">
        <header><span><b>Respostas</b><small>{comments.length} {comments.length === 1 ? 'comentário' : 'comentários'}</small></span><button className={interaction.liked ? 'active' : ''} onClick={onLike} aria-pressed={interaction.liked}><Heart fill={interaction.liked ? 'currentColor' : 'none'} />{interaction.liked ? 'Curtido' : 'Curtir'}</button></header>
        <div className="pc-story-comment-list">{comments.length ? comments.map((item) => <article key={item.id}><Avatar person={{ display_name: item.author, avatar_url: item.avatar_url }} size={30} /><div><b>{item.author}</b><p>{item.text}</p><time>{new Date(item.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time></div></article>) : <div className="pc-story-comment-empty"><MessageCircle /><b>Sem respostas ainda</b><p>Seja a primeira pessoa a comentar.</p></div>}</div>
        <form onSubmit={onComment}><input value={comment} maxLength={300} onChange={(event) => onCommentChange(event.target.value)} placeholder="Comente esta história..." autoFocus /><button disabled={!comment.trim()} aria-label="Enviar comentário"><Send /></button></form>
      </aside>
    </section>
  </div>
}

function Post({ post, onLike, onSave, onShare, onComment, onVote }) {
  const [comment, setComment] = useState('')
  return <article className="pc-hub-post"><header><Avatar person={post.author} size={42} /><div><b>{nameOf(post.author)}</b><span>{post.time}</span></div><button aria-label="Mais opções"><MoreHorizontal /></button></header><p>{post.text}</p>{post.media && <div className={`pc-hub-media ${post.media}`}><span /><span /></div>}{post.attachment?.kind === 'image' && <img className="pc-hub-uploaded-image" src={post.attachment.url} alt={post.attachment.name} />}{post.attachment && post.attachment.kind !== 'image' && post.attachment.kind !== 'poll' && <div className="pc-hub-file"><FileText />{post.attachment.name}</div>}{post.attachment?.kind === 'poll' && <div className="pc-hub-post-poll"><b>{post.attachment.question}</b>{post.attachment.options.map((option, index) => <button key={option.label} onClick={() => onVote(index)}><span>{option.label}</span><small>{option.votes} votos</small></button>)}</div>}<div className="pc-hub-post-actions"><button className={post.liked ? 'active' : ''} onClick={onLike}><Heart fill={post.liked ? 'currentColor' : 'none'} />{post.likes}</button><button onClick={() => document.getElementById(`comment-${post.id}`)?.focus()}><MessageCircle />{post.comments.length}</button><button onClick={onShare}><Share2 />Compartilhar</button><button className={post.saved ? 'active save' : 'save'} onClick={onSave} aria-label={post.saved ? 'Remover dos salvos' : 'Salvar'}><Bookmark fill={post.saved ? 'currentColor' : 'none'} /></button></div>{post.comments.slice(-2).map((item) => <p className="pc-hub-comment" key={item.id}><b>{nameOf(item.author)}</b> {item.text}</p>)}<form className="pc-hub-comment-form" onSubmit={(event) => { event.preventDefault(); onComment(comment); setComment('') }}><Avatar person={post.author} size={28} /><input id={`comment-${post.id}`} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Escreva um comentário..." /><button aria-label="Enviar comentário"><Send size={15} /></button></form></article>
}
