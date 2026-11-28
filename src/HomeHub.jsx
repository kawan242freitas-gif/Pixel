import { useMemo, useRef, useState, useEffect } from 'react'
import {
  Bell, Bookmark, CalendarDays, Compass, FileText, Film, Heart, Home, Image as ImageIcon,
  ListChecks, MessageCircle, MoreHorizontal, Paperclip, Play, Search, Send, Share2, Smile,
  Users, Video,
} from 'lucide-react'
import './home-hub.css'

const sectionLabels = { feed: 'Feed', friends: 'Amigos', watch: 'Vídeos', saved: 'Salvos', events: 'Eventos' }
const storageKey = (id) => `polcord.home.posts.${id || 'local'}`

function nameOf(person) { return person?.display_name || person?.username || 'Usuário' }
function initials(person) { return nameOf(person).split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() }
function Avatar({ person, size = 40 }) {
  return <span className="pc-hub-avatar" style={{ width: size, height: size }}>{person?.avatar_url ? <img src={person.avatar_url} alt="" /> : initials(person)}</span>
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

export default function HomeHub({ profile, members, messages, onNotice, onOpenProfile }) {
  const people = useMemo(() => {
    const seen = new Set(), rows = [profile, ...(members || []).map((item) => item.profiles)].filter(Boolean)
    return rows.filter((person) => { const key = person.id || person.username || nameOf(person); if (seen.has(key)) return false; seen.add(key); return true })
  }, [profile, members])
  const [section, setSection] = useState('feed')
  const [query, setQuery] = useState('')
  const [messageQuery, setMessageQuery] = useState('')
  const [messageTab, setMessageTab] = useState('primary')
  const [selectedPerson, setSelectedPerson] = useState(null)
  const [directDraft, setDirectDraft] = useState('')
  const [draft, setDraft] = useState('')
  const [audience, setAudience] = useState('Público')
  const [attachment, setAttachment] = useState(null)
  const [posts, setPosts] = useState(() => readPosts(profile, people))
  const fileInput = useRef(null)
  const fileKind = useRef('image')
  useEffect(() => {
    try { localStorage.setItem(storageKey(profile?.id), JSON.stringify(posts)) }
    catch { /* O feed continua utilizável mesmo quando o armazenamento local estiver cheio. */ }
  }, [posts, profile?.id])

  const filteredPeople = people.filter((person) => nameOf(person).toLocaleLowerCase('pt-BR').includes(messageQuery.toLocaleLowerCase('pt-BR')))
  const visiblePosts = posts.filter((post) => {
    if (section === 'saved' && !post.saved) return false
    if (section === 'watch' && !post.media && post.attachment?.kind !== 'video') return false
    return `${nameOf(post.author)} ${post.text}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR'))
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
  async function share(post) {
    const text = `${nameOf(post.author)} no POLCORD: ${post.text}`
    try { await navigator.clipboard.writeText(text); onNotice('Publicação copiada') }
    catch { onNotice('Não foi possível copiar a publicação.') }
  }
  function sendDirect(event) {
    event.preventDefault()
    if (!directDraft.trim() || !selectedPerson) return
    onNotice(`Mensagem enviada para ${nameOf(selectedPerson)}`); setDirectDraft('')
  }

  return <section className="pc-hub" aria-label="Home do POLCORD">
    <header className="pc-hub-topbar">
      <strong>POLCORD</strong>
      <label className="pc-hub-search"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar pessoas, publicações ou assuntos" /></label>
      <nav aria-label="Navegação da Home">
        <button className={section === 'feed' ? 'active' : ''} onClick={() => setSection('feed')} aria-label="Início"><Home /></button>
        <button onClick={() => setSection('friends')} aria-label="Descobrir"><Compass /></button>
        <button onClick={() => setSection('friends')} aria-label="Amigos"><Users /></button>
        <button onClick={() => setSection('watch')} aria-label="Vídeos"><Play /></button>
        <button onClick={() => setSection('events')} aria-label="Eventos"><CalendarDays /></button>
      </nav>
      <div className="pc-hub-top-actions"><button onClick={() => onNotice('Você está em dia com as notificações.')} aria-label="Notificações"><Bell /></button><button onClick={() => setSection('saved')} aria-label="Salvos"><Bookmark /></button><button className="pc-hub-account" onClick={onOpenProfile}><Avatar person={profile} size={34} /><span>{nameOf(profile)}</span></button></div>
    </header>

    <div className="pc-hub-layout">
      <aside className="pc-hub-shortcuts"><h2>Atalhos</h2>{[['feed', Home], ['friends', Users], ['watch', Play], ['saved', Bookmark], ['events', CalendarDays]].map(([id, Icon]) => <button key={id} className={section === id ? 'active' : ''} onClick={() => setSection(id)}><Icon size={20} />{sectionLabels[id]}</button>)}</aside>

      <main className="pc-hub-feed">
        <section className="pc-hub-stories" aria-label="Histórias"><button onClick={() => onNotice('Criador de histórias será aberto em breve.')}><span className="pc-hub-story-ring own"><Avatar person={profile} size={48} /><i>+</i></span><small>Sua história</small></button>{people.filter((person) => person !== profile).slice(0, 7).map((person) => <button key={person.id || person.username} onClick={() => onNotice(`História de ${nameOf(person)}`)}><span className="pc-hub-story-ring"><Avatar person={person} size={48} /></span><small>{nameOf(person).split(' ')[0]}</small></button>)}</section>

        <section className="pc-hub-composer"><div><Avatar person={profile} size={40} /><textarea value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Compartilhe alguma coisa..." rows={1} /><button onClick={() => setDraft((value) => `${value} 😊`)} aria-label="Adicionar emoji"><Smile /></button></div>{attachment && <div className="pc-hub-attachment"><Paperclip size={15} />{attachment.question || attachment.name}<button onClick={() => setAttachment(null)} aria-label="Remover anexo">×</button></div>}<footer><input ref={fileInput} type="file" hidden onChange={(event) => { chooseFile(event.target.files?.[0]); event.target.value = '' }} /><button onClick={() => openPicker('image')}><ImageIcon />Imagem</button><button onClick={() => openPicker('video')}><Video />Vídeo</button><button onClick={addPoll}><ListChecks />Enquete</button><button onClick={() => openPicker('file')}><Paperclip />Anexo</button><span /><button className="pc-hub-audience" onClick={() => setAudience((value) => value === 'Público' ? 'Amigos' : 'Público')}>{audience}</button><button className="pc-hub-publish" disabled={!draft.trim() && !attachment} onClick={addPost}>Publicar</button></footer></section>

        <div className="pc-hub-feed-head"><span>{sectionLabels[section]}</span><small>{visiblePosts.length} publicações</small></div>
        {section === 'friends' ? <section className="pc-hub-people-grid">{people.map((person) => <button key={person.id || person.username} onClick={() => { setSelectedPerson(person); onNotice(`${nameOf(person)} selecionado`) }}><Avatar person={person} size={54} /><span><b>{nameOf(person)}</b><small>@{person.username || 'usuario'}</small></span></button>)}</section>
          : section === 'events' ? <section className="pc-hub-events"><article><CalendarDays /><div><b>Encontro da comunidade</b><span>Hoje · 20:00</span></div><button onClick={() => onNotice('Presença confirmada')}>Participar</button></article><article><Film /><div><b>Noite de vídeos</b><span>Sábado · 21:30</span></div><button onClick={() => onNotice('Lembrete ativado')}>Lembrar</button></article></section>
          : visiblePosts.length ? visiblePosts.map((post) => <Post key={post.id} post={post} onLike={() => updatePost(post.id, (item) => ({ liked: !item.liked, likes: item.likes + (item.liked ? -1 : 1) }))} onSave={() => updatePost(post.id, (item) => ({ saved: !item.saved }))} onShare={() => share(post)} onComment={(value) => addComment(post.id, value)} onVote={(optionIndex) => updatePost(post.id, (item) => ({ attachment: { ...item.attachment, options: item.attachment.options.map((option, index) => index === optionIndex ? { ...option, votes: option.votes + 1 } : option) } }))} />) : <div className="pc-hub-empty"><Bookmark /><h3>Nada por aqui ainda</h3><p>Publique algo ou escolha outra seção.</p></div>}
      </main>

      <aside className="pc-hub-messages"><div className="pc-hub-messages-title"><h2>Mensagens</h2><button onClick={() => onNotice('Selecione alguém para iniciar uma conversa.')} aria-label="Nova mensagem"><MessageCircle /></button></div><label><Search size={17} /><input value={messageQuery} onChange={(event) => setMessageQuery(event.target.value)} placeholder="Buscar mensagens" /></label><div className="pc-hub-message-tabs">{['primary', 'general', 'requests'].map((id) => <button key={id} className={messageTab === id ? 'active' : ''} onClick={() => setMessageTab(id)}>{id === 'primary' ? 'Principal' : id === 'general' ? 'Geral' : 'Pedidos'}</button>)}</div><div className="pc-hub-message-list">{filteredPeople.slice(messageTab === 'requests' ? 0 : 1, messageTab === 'requests' ? 2 : 7).map((person, index) => <button key={person.id || person.username} className={selectedPerson === person ? 'active' : ''} onClick={() => setSelectedPerson(person)}><Avatar person={person} size={39} /><span><b>{nameOf(person)}</b><small>{messages?.[index]?.content || (index ? 'Até mais tarde!' : 'Vamos conversar?')}</small></span><i>{index + 1}m</i></button>)}</div>{selectedPerson && <form className="pc-hub-direct" onSubmit={sendDirect}><span>Para {nameOf(selectedPerson)}</span><div><input value={directDraft} onChange={(event) => setDirectDraft(event.target.value)} placeholder="Escrever mensagem" /><button aria-label="Enviar mensagem"><Send size={16} /></button></div></form>}</aside>
    </div>
  </section>
}

function Post({ post, onLike, onSave, onShare, onComment, onVote }) {
  const [comment, setComment] = useState('')
  return <article className="pc-hub-post"><header><Avatar person={post.author} size={42} /><div><b>{nameOf(post.author)}</b><span>{post.time}</span></div><button aria-label="Mais opções"><MoreHorizontal /></button></header><p>{post.text}</p>{post.media && <div className={`pc-hub-media ${post.media}`}><span /><span /></div>}{post.attachment?.kind === 'image' && <img className="pc-hub-uploaded-image" src={post.attachment.url} alt={post.attachment.name} />}{post.attachment && post.attachment.kind !== 'image' && post.attachment.kind !== 'poll' && <div className="pc-hub-file"><FileText />{post.attachment.name}</div>}{post.attachment?.kind === 'poll' && <div className="pc-hub-post-poll"><b>{post.attachment.question}</b>{post.attachment.options.map((option, index) => <button key={option.label} onClick={() => onVote(index)}><span>{option.label}</span><small>{option.votes} votos</small></button>)}</div>}<div className="pc-hub-post-actions"><button className={post.liked ? 'active' : ''} onClick={onLike}><Heart fill={post.liked ? 'currentColor' : 'none'} />{post.likes}</button><button onClick={() => document.getElementById(`comment-${post.id}`)?.focus()}><MessageCircle />{post.comments.length}</button><button onClick={onShare}><Share2 />Compartilhar</button><button className={post.saved ? 'active save' : 'save'} onClick={onSave} aria-label={post.saved ? 'Remover dos salvos' : 'Salvar'}><Bookmark fill={post.saved ? 'currentColor' : 'none'} /></button></div>{post.comments.slice(-2).map((item) => <p className="pc-hub-comment" key={item.id}><b>{nameOf(item.author)}</b> {item.text}</p>)}<form className="pc-hub-comment-form" onSubmit={(event) => { event.preventDefault(); onComment(comment); setComment('') }}><Avatar person={post.author} size={28} /><input id={`comment-${post.id}`} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Escreva um comentário..." /><button aria-label="Enviar comentário"><Send size={15} /></button></form></article>
}
