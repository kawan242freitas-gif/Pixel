import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bell, Bookmark, Check, ChevronDown, ChevronRight, Compass, Gamepad2, Gem, Hash, Image as ImageIcon,
  Link, MessageCircle, MoreHorizontal, Pencil, Shield, Smile, Sparkles, Trash2, UserPlus, Users, X,
} from 'lucide-react'
import { supabase } from './supabase'
import Roles from './Roles.jsx'
import { hasPermission } from './permissions.js'
import SearchBar from './SearchBar.jsx'
import { dataUrlToFile, renderCrop } from './imageCrop.js'
import './server-settings.css'

const COLORS = ['#1e1f24', '#ff2e93', '#f23c2d', '#ff8a1f', '#ffd439', '#a239d6', '#2196f3', '#20d0a8', '#5a9e2d', '#3a3a3a']
const BADGES = ['🌿', '⚔️', '💗', '🔥', '💧', '💀', '🌙', '⚡', '💎', '🏆']
const BADGE_COLORS = ['#8b5cf6', '#d97706', '#dc2626', '#2563eb', '#059669', '#7c3aed', '#0891b2', '#e11d48', '#4f46e5', '#334155']
const GAME_OPTIONS = ['Rust', 'VALORANT', 'Fortnite', 'ROBLOX', 'Minecraft', 'Counter-Strike', 'League of Legends', 'GTA V', 'Free Fire', 'Call of Duty']
const DEFAULT_FEATURES = ['😀', '😀', '😀', '😀', '😀']

const NAV = [
  { id: 'profile', label: 'Perfil do servidor', icon: Users },
  { id: 'tag', label: 'Tag do servidor', icon: Hash },
  { id: 'engagement', label: 'Engajamento', icon: MessageCircle },
  { id: 'boost', label: 'Vantagens de Impulso', icon: Gem },
  { group: 'Expressões' },
  { id: 'emoji', label: 'Emoji', icon: Smile },
  { id: 'stickers', label: 'Figurinhas', icon: Sparkles },
  { id: 'soundboard', label: 'Painel de efeitos sonoros', icon: Bell },
  { group: 'Pessoas' },
  { id: 'members', label: 'Membros', icon: Users },
  { id: 'roles', label: 'Cargos', icon: Shield },
  { id: 'invites', label: 'Convites', icon: UserPlus },
  { id: 'access', label: 'Acesso', icon: Link },
  { group: 'Apps' },
  { id: 'integrations', label: 'Integrações', icon: Sparkles },
  { id: 'directory', label: 'Diretório de Apps', icon: Compass },
  { group: 'Moderação' },
  { id: 'safety', label: 'Configurações de Segurança', icon: Shield },
]

function nameOf(person) { return person?.display_name || person?.username || 'Usuário' }

export default function ServerSettings({ server, canManage, perms = {}, roleEditor, members = [], userId, onClose, onNotice, onServersChanged, onRolesChanged, onCreateInvite }) {
  const canCreateExpressions = hasPermission(perms, 'create_expressions')
  const canManageExpressions = hasPermission(perms, 'manage_expressions')
  const canInvite = hasPermission(perms, 'create_instant_invite')
  const canManageRoles = hasPermission(perms, 'manage_roles')
  const [section, setSection] = useState('profile')
  const [name, setName] = useState(server?.name || '')
  const [description, setDescription] = useState(server?.description || '')
  const [iconUrl, setIconUrl] = useState(server?.icon_url || '')
  const [features, setFeatures] = useState(() => Array.isArray(server?.features) && server.features.length ? [...server.features, ...DEFAULT_FEATURES].slice(0, 5) : [...DEFAULT_FEATURES])
  const [games, setGames] = useState(() => Array.isArray(server?.games) ? server.games : [])
  const [gameQuery, setGameQuery] = useState('')
  const [privateProfile, setPrivateProfile] = useState(!!server?.private_profile)
  const [color, setColor] = useState(server?.icon_color || COLORS[0])
  const [tag, setTag] = useState(server?.tag || '')
  const [tagBadge, setTagBadge] = useState(server?.tag_badge || BADGES[0])
  const [tagColor, setTagColor] = useState(server?.tag_color || BADGE_COLORS[0])
  const [emojis, setEmojis] = useState([])
  const [emojiUrls, setEmojiUrls] = useState({})
  const [emojiProfiles, setEmojiProfiles] = useState({})
  const [emojiModal, setEmojiModal] = useState(null)
  const [emojiCrop, setEmojiCrop] = useState(null)
  const [iconModal, setIconModal] = useState(null)
  const [iconCrop, setIconCrop] = useState(null)
  const [inviteRows, setInviteRows] = useState([])
  const [stickers, setStickers] = useState([])
  const [stickerUrls, setStickerUrls] = useState({})
  const [stickerModal, setStickerModal] = useState(null)
  const [sounds, setSounds] = useState([])
  const [soundUrls, setSoundUrls] = useState({})
  const [soundModal, setSoundModal] = useState(null)
  const soundInput = useRef(null)
  const stickerInput = useRef(null)
  const [saving, setSaving] = useState(false)
  const iconInput = useRef(null)
  const emojiInput = useRef(null)

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function loadEmojis() {
    if (!supabase || !server?.id) return
    const { data, error } = await supabase.from('server_emojis').select('*').eq('server_id', server.id).order('created_at', { ascending: false })
    if (error || !data?.length) { setEmojis(data || []); return }
    setEmojis(data)
    const urls = {}
    await Promise.all(data.map(async (row) => {
      const { data: signed } = await supabase.storage.from('server-emojis').createSignedUrl(row.storage_path, 3600)
      if (signed?.signedUrl) urls[row.id] = signed.signedUrl
    }))
    setEmojiUrls(urls)
    const ids = [...new Set(data.map((row) => row.uploaded_by))]
    const { data: profiles } = await supabase.from('profiles').select('id,display_name,username,avatar_url').in('id', ids)
    setEmojiProfiles(Object.fromEntries((profiles || []).map((person) => [person.id, person])))
  }
  useEffect(() => { void loadEmojis() }, [server?.id])
  useEffect(() => {
    if (!emojiModal) { setEmojiCrop(null); return undefined }
    let active = true
    void renderCrop(emojiModal.preview, emojiModal.scale, emojiModal.offset).then((url) => { if (active) setEmojiCrop(url) })
    return () => { active = false }
  }, [emojiModal?.preview, emojiModal?.scale, emojiModal?.offset])
  useEffect(() => {
    if (!iconModal) { setIconCrop(null); return undefined }
    let active = true
    void renderCrop(iconModal.preview, iconModal.scale, { x: 0, y: 0 }, 180, 256).then((url) => { if (active) setIconCrop(url) })
    return () => { active = false }
  }, [iconModal?.preview, iconModal?.scale])
  useEffect(() => {
    if (!supabase || !server?.id) return
    void supabase.from('server_invites').select('code,created_at').eq('server_id', server.id).order('created_at', { ascending: false }).then(({ data }) => setInviteRows(data || []))
  }, [server?.id])

  async function loadStickers() {
    if (!supabase || !server?.id) return
    const { data, error } = await supabase.from('server_stickers').select('*').eq('server_id', server.id).order('created_at', { ascending: false })
    if (error || !data?.length) { setStickers(data || []); return }
    setStickers(data)
    const urls = {}
    await Promise.all(data.map(async (row) => {
      const { data: signed } = await supabase.storage.from('server-stickers').createSignedUrl(row.storage_path, 3600)
      if (signed?.signedUrl) urls[row.id] = signed.signedUrl
    }))
    setStickerUrls(urls)
  }
  useEffect(() => { void loadStickers() }, [server?.id])

  function openStickerModal(file) {
    if (!file) return
    if (!['image/png', 'image/jpg', 'image/jpeg', 'image/gif'].includes(file.type) || file.size > 512 * 1024) return onNotice('Use PNG, JPG ou GIF de até 512 KB.')
    setStickerModal({ file, preview: URL.createObjectURL(file), name: file.name.replace(/\.[^.]+$/, '').slice(0, 50), description: '' })
  }

  async function addSticker() {
    if (!stickerModal || !server?.id) return
    const { file, name: label, description } = stickerModal
    if (!label.trim()) return onNotice('Informe o nome da figurinha.')
    const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png'
    const path = `${server.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`
    const { error: uploadError } = await supabase.storage.from('server-stickers').upload(path, file)
    if (uploadError) return onNotice(uploadError.message)
    const { error } = await supabase.from('server_stickers').insert({ server_id: server.id, name: label.trim().slice(0, 50), description: description.trim().slice(0, 200) || null, storage_path: path, uploaded_by: userId || server.owner_id })
    if (error) { await supabase.storage.from('server-stickers').remove([path]); return onNotice(error.message) }
    onNotice('Figurinha adicionada')
    setStickerModal(null)
    await loadStickers()
  }

  async function removeSticker(row) {
    await supabase.from('server_stickers').delete().eq('id', row.id)
    await supabase.storage.from('server-stickers').remove([row.storage_path])
    onNotice('Figurinha removida')
    await loadStickers()
  }

  async function loadSounds() {
    if (!supabase || !server?.id) return
    const { data, error } = await supabase.from('server_sounds').select('*').eq('server_id', server.id).order('created_at', { ascending: false })
    if (error || !data?.length) { setSounds(data || []); return }
    setSounds(data)
    const urls = {}
    await Promise.all(data.map(async (row) => {
      const { data: signed } = await supabase.storage.from('server-sounds').createSignedUrl(row.storage_path, 3600)
      if (signed?.signedUrl) urls[row.id] = signed.signedUrl
    }))
    setSoundUrls(urls)
  }
  useEffect(() => { void loadSounds() }, [server?.id])

  function openSoundModal(file) {
    if (!file) return
    if (!['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm'].includes(file.type) && !/\.(mp3|wav|ogg|webm)$/i.test(file.name)) return onNotice('Use MP3, WAV, OGG ou WebM.')
    if (file.size > 2 * 1024 * 1024) return onNotice('O som deve ter até 2 MB.')
    setSoundModal({ file, preview: URL.createObjectURL(file), name: file.name.replace(/\.[^.]+$/, '').slice(0, 40), volume: 80 })
  }

  async function addSound() {
    if (!soundModal || !server?.id) return
    const label = soundModal.name.trim()
    if (!label) return onNotice('Informe o nome do som.')
    const extension = soundModal.file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3'
    const path = `${server.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`
    const { error: uploadError } = await supabase.storage.from('server-sounds').upload(path, soundModal.file)
    if (uploadError) return onNotice(uploadError.message)
    const { error } = await supabase.from('server_sounds').insert({ server_id: server.id, name: label.slice(0, 40), storage_path: path, uploaded_by: userId || server.owner_id, volume: Number(soundModal.volume) / 100 })
    if (error) { await supabase.storage.from('server-sounds').remove([path]); return onNotice(error.message) }
    onNotice('Som adicionado')
    setSoundModal(null)
    await loadSounds()
  }

  async function removeSound(row) {
    await supabase.from('server_sounds').delete().eq('id', row.id)
    await supabase.storage.from('server-sounds').remove([row.storage_path])
    onNotice('Som removido')
    await loadSounds()
  }

  async function patch(changes, message) {
    if (!canManage || !server?.id) return
    setSaving(true)
    const { error } = await supabase.from('servers').update(changes).eq('id', server.id)
    setSaving(false)
    if (error) { onNotice(error.message); return false }
    onNotice(message)
    onServersChanged?.()
    return true
  }

  function openIconModal(file) {
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) || file.size > 10 * 1024 * 1024) return onNotice('Use PNG, JPG, WEBP ou GIF de até 10 MB.')
    setIconModal({ file, preview: URL.createObjectURL(file), scale: 1 })
  }
  async function applyIcon() {
    if (!iconModal || !server?.id) return
    const file = dataUrlToFile(iconCrop, 'icone-do-servidor.png')
    if (!file) return onNotice('Não foi possível preparar a imagem.')
    const path = `${server.id}/icon-${Date.now()}.png`
    const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, { contentType: 'image/png', upsert: true })
    if (uploadError) return onNotice(uploadError.message)
    const { data } = supabase.storage.from('avatars').getPublicUrl(path)
    const saved = await patch({ icon_url: data.publicUrl }, 'Ícone do servidor atualizado')
    if (saved) setIconUrl(data.publicUrl)
    setIconModal(null)
  }

  function openEmojiModal(file) {
    if (!file) return
    if (!['image/png', 'image/gif', 'image/webp', 'image/jpeg'].includes(file.type) || file.size > 2 * 1024 * 1024) return onNotice('Use PNG, GIF, WEBP ou JPG de até 2 MB.')
    setEmojiModal({ mode: 'add', file, preview: URL.createObjectURL(file), name: file.name.replace(/\.[^.]+$/, '').slice(0, 32), scale: 1, offset: { x: 0, y: 0 } })
  }

  function openEmojiEdit(row) {
    const url = emojiUrls[row.id]
    if (!url) return
    setEmojiModal({ mode: 'edit', row, preview: url, name: row.name, scale: 1, offset: { x: 0, y: 0 } })
  }

  async function saveEmojiModal() {
    if (!emojiModal || !server?.id) return
    const label = emojiModal.name.trim()
    if (!label) return onNotice('Informe o nome do emoji.')
    if (emojiModal.mode === 'edit') {
      const { error } = await supabase.from('server_emojis').update({ name: label.slice(0, 32) }).eq('id', emojiModal.row.id)
      if (error) return onNotice(error.message)
      onNotice('Emoji atualizado')
    } else {
      const cropped = dataUrlToFile(emojiCrop, `${emojiModal.name.trim() || 'emoji'}.png`)
      const file = cropped || emojiModal.file
      const extension = cropped ? 'png' : file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png'
      const path = `${server.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`
      const { error: uploadError } = await supabase.storage.from('server-emojis').upload(path, file)
      if (uploadError) return onNotice(uploadError.message)
      const { error } = await supabase.from('server_emojis').insert({ server_id: server.id, name: label.slice(0, 32), storage_path: path, uploaded_by: userId || server.owner_id })
      if (error) { await supabase.storage.from('server-emojis').remove([path]); return onNotice(error.message) }
      onNotice('Emoji adicionado')
    }
    setEmojiModal(null)
    await loadEmojis()
  }

  async function removeEmoji(row) {
    await supabase.from('server_emojis').delete().eq('id', row.id)
    await supabase.storage.from('server-emojis').remove([row.storage_path])
    onNotice('Emoji removido')
    await loadEmojis()
  }

  const filteredGames = useMemo(() => GAME_OPTIONS.filter((item) => item.toLocaleLowerCase('pt-BR').includes(gameQuery.toLocaleLowerCase('pt-BR')) && !games.includes(item)), [gameQuery, games])
  const preview = { ...server, name, icon_color: color, description, tag, tag_badge: tagBadge, tag_color: tagColor, private_profile: privateProfile }

  function Section() {
    if (section === 'profile') return <>
      <h2>Perfil do servidor</h2>
      <p className="ss-lead">Personalize como seu servidor aparece em links de convite e, se habilitado, em Descoberta de Servidores e mensagens do canal de anúncios.</p>
      <section className="ss-block"><h3>Nome</h3><input className="ss-input" value={name} maxLength={100} disabled={!canManage} onChange={(e) => setName(e.target.value)} /></section>
      <section className="ss-block"><h3>Ícone</h3><p>Recomendamos uma imagem de, pelo menos, 512x512.</p><div className="ss-row"><button type="button" className="ss-btn primary" disabled={!canManage} onClick={() => iconInput.current?.click()}>Altere o ícone do servidor</button><button type="button" className="ss-btn danger" disabled={!canManage} onClick={() => { setIconUrl(''); void patch({ icon_url: null }, 'Ícone removido') }}>Remover o ícone</button><input ref={iconInput} type="file" accept="image/*" hidden onChange={(e) => openIconModal(e.target.files?.[0])} /></div></section>
      <section className="ss-block"><h3>Faixa</h3><div className="ss-colors">{COLORS.map((item) => <button type="button" key={item} className={color === item ? 'active' : ''} style={{ background: item }} aria-label={`Cor ${item}`} disabled={!canManage} onClick={() => { setColor(item); void patch({ icon_color: item }, 'Faixa atualizada') }} />)}</div></section>
      <section className="ss-block"><h3>Características</h3><p>Adicione até 5 características para mostrar os interesses e a personalidade do seu servidor.</p><div className="ss-features">{features.map((emoji, index) => <input key={index} className="ss-feature" value={emoji} maxLength={8} disabled={!canManage} onChange={(e) => setFeatures((current) => current.map((item, i) => i === index ? e.target.value : item))} onBlur={() => void patch({ features }, 'Características salvas')} />)}</div></section>
      <section className="ss-block"><h3>Descrição</h3><p>Como seu servidor começou? Por que as pessoas devem participar?</p><textarea className="ss-textarea" value={description} maxLength={500} placeholder="Conte ao mundo mais sobre esse servidor." disabled={!canManage} onChange={(e) => setDescription(e.target.value)} onBlur={() => void patch({ description }, 'Descrição salva')} /></section>
      <section className="ss-block"><h3>Jogos Jogados</h3><p>Quais jogos os seus membros do servidor estão jogando?</p><SearchBar className="ss-input" icon={false} placeholder="Procurar um jogo..." value={gameQuery} onValueChange={setGameQuery} />{gameQuery && filteredGames.length > 0 && <div className="ss-game-results">{filteredGames.map((item) => <button type="button" key={item} disabled={!canManage} onClick={() => { const next = [...games, item]; setGames(next); setGameQuery(''); void patch({ games: next }, 'Jogo adicionado') }}>{item}</button>)}</div>}<div className="ss-games">{games.map((item) => <button type="button" key={item} disabled={!canManage} onClick={() => { const next = games.filter((game) => game !== item); setGames(next); void patch({ games: next }, 'Jogo removido') }}>{item}<X size={13} /></button>)}</div></section>
      <section className="ss-block ss-inline"><div><h3>Perfil privado</h3><p>Quando ativado, apenas membros do servidor podem ver o conteúdo do perfil.</p></div><button type="button" className={`ss-switch ${privateProfile ? 'on' : ''}`} role="switch" aria-checked={privateProfile} disabled={!canManage} onClick={() => { const next = !privateProfile; setPrivateProfile(next); void patch({ private_profile: next }, next ? 'Perfil privado ativado' : 'Perfil privado desativado') }}><span /></button></section>
      <div className="ss-save"><button type="button" className="ss-btn primary" disabled={!canManage || saving} onClick={() => void patch({ name: name.trim() || server.name, description, features, games, private_profile: privateProfile, icon_color: color }, 'Perfil salvo')}>Salvar alterações</button></div>
    </>
    if (section === 'tag') return <>
      <h2>Tag do servidor</h2>
      <p className="ss-lead">Crie uma tag que os membros do servidor possam exibir ao lado do nome deles!</p>
      {privateProfile && <div className="ss-notice">Seu perfil do servidor é privado. Usuários não poderão vê-lo na partir de uma tag de servidor. <button onClick={() => setSection('profile')}>Editar configuração</button></div>}
      <section className="ss-block"><h3>Escolha um nome</h3><p>Você pode usar no máximo 4 caracteres, alfabeto e números.</p><div className="ss-tag-preview"><span style={{ background: `${tagColor}55`, color: tagColor }}>{tagBadge}</span><b>{tag || 'WUMP'}</b></div><input className="ss-input ss-short" value={tag} maxLength={4} disabled={!canManage} onChange={(e) => setTag(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))} /></section>
      <section className="ss-block"><h3>Escolha uma insígnia</h3><div className="ss-badges">{BADGES.map((item) => <button type="button" key={item} className={tagBadge === item ? 'active' : ''} disabled={!canManage} onClick={() => setTagBadge(item)}>{item}</button>)}</div></section>
      <section className="ss-block"><h3>Escolha cor</h3><div className="ss-badges">{BADGE_COLORS.map((item) => <button type="button" key={item} className={`tag-color ${tagColor === item ? 'active' : ''}`} style={{ background: `${item}66` }} disabled={!canManage} onClick={() => setTagColor(item)} />)}</div></section>
      <div className="ss-save"><button type="button" className="ss-btn primary" disabled={!canManage || saving} onClick={() => void patch({ tag: tag || null, tag_badge: tagBadge, tag_color: tagColor }, 'Tag salva')}>Salvar tag</button></div>
    </>
    if (section === 'boost') return <>
      <h2>Vantagens de Impulso</h2>
      <section className="ss-block ss-inline"><div><h3>Mostrar barra de progresso do impulso</h3><p>Servidores com a barra de progresso de impulsos ativada ganham mais impulsos.</p></div><button type="button" className="ss-switch" role="switch" aria-checked={false} disabled><span /></button></section>
      <section className="ss-block"><h3>Fundo do banner de servidor <small>NV. 2</small></h3><p>Esta imagem aparecerá no topo da sua lista de canais. Tamanho mínimo: 960x540.</p><button type="button" className="ss-boost-btn" disabled>Desbloquear com impulso</button><div className="ss-placeholder" /></section>
      <section className="ss-block"><h3>Plano de fundo do convite do servidor <small>NV. 1</small></h3><p>Esta imagem será exibida quando o convite for visualizado em um navegador.</p><button type="button" className="ss-boost-btn" disabled>Desbloquear com impulso</button><div className="ss-placeholder" /></section>
      <section className="ss-block"><h3>Link de convite personalizado <small>NV. 3</small></h3><p>Traça outros para o seu servidor facilmente com um link de convite personalizado.</p><button type="button" className="ss-boost-btn" disabled>Desbloquear com impulso</button></section>
    </>
    if (section === 'emoji') return <>
      <h2>Emoji</h2>
      <p className="ss-lead">Adicione até 50 emojis customizados que todos podem usar neste servidor. Emojis de GIFs animados serão usados por membros com o Discord Nitro.</p>
      <section className="ss-block"><button type="button" className="ss-btn primary" disabled={!canCreateExpressions} onClick={() => emojiInput.current?.click()}>Enviar emoji</button><input ref={emojiInput} type="file" accept="image/png,image/gif,image/webp,image/jpeg" hidden onChange={(e) => openEmojiModal(e.target.files?.[0])} /><p>Se você quiser enviar vários emojis ou pular o editor, arraste e solte o(s) arquivo(s) nesta página. Os emojis serão nomeados usando o nome do arquivo.</p></section>
      <section className="ss-block"><h3>Emoji</h3><p>{Math.max(0, 50 - emojis.length)} espaços disponíveis</p><div className="ss-emoji-table"><div className="ss-emoji-head"><span>Imagem</span><span>Nome</span><span>Enviado por</span></div>{emojis.map((row) => <div className="ss-emoji-row" key={row.id}>{emojiUrls[row.id] ? <img src={emojiUrls[row.id]} alt={row.name} /> : <span>🖼️</span>}<span>{row.name}</span><span className="ss-emoji-sender"><span className="ss-avatar">{(nameOf(emojiProfiles[row.uploaded_by])[0] || '?').toUpperCase()}</span>{nameOf(emojiProfiles[row.uploaded_by])}<button type="button" title="Editar emoji" disabled={!canManageExpressions} onClick={() => openEmojiEdit(row)}><Pencil size={14} /></button><button type="button" title="Remover emoji" disabled={!canManageExpressions} onClick={() => void removeEmoji(row)}><Trash2 size={14} /></button></span></div>)}</div></section>
      <section className="ss-block"><h3>Emojis animados</h3><p>50 espaços disponíveis</p><div className="ss-animated-empty">Nenhum</div></section>
    </>
    if (section === 'roles') return <Roles server={server} members={members} canManage={canManageRoles} editor={roleEditor} onNotice={onNotice} onRolesChanged={onRolesChanged} />
    if (section === 'members') return <>
      <h2>Membros</h2><p className="ss-lead">{members.length} membros neste servidor.</p>
      <div className="ss-list">{members.map((item) => <div key={item.user_id} className="ss-list-row"><span className="ss-avatar">{(nameOf(item.profiles)[0] || '?').toUpperCase()}</span><span>{nameOf(item.profiles)}<small>@{item.profiles?.username || 'usuario'}</small></span><em>{item.role === 'owner' ? 'Dono' : item.role === 'admin' ? 'Administrador' : 'Membro'}</em></div>)}</div>
    </>
    if (section === 'invites') return <>
      <h2>Convites</h2><p className="ss-lead">Convide pessoas para o seu servidor.</p>
      {canInvite && <button type="button" className="ss-btn primary" onClick={async () => { await onCreateInvite?.(); const { data } = await supabase.from('server_invites').select('code,created_at').eq('server_id', server.id).order('created_at', { ascending: false }); setInviteRows(data || []) }}>Criar convite</button>}
      <div className="ss-list">{inviteRows.map((item) => <div key={item.code} className="ss-list-row"><Link size={16} /><span>{item.code}<small>{location.origin}/invite/{item.code}</small></span></div>)}</div>
    </>
    if (section === 'soundboard') return <>
      <h2>Painel de efeitos sonoros</h2>
      <p className="ss-lead">Envie reações sonoras personalizadas que qualquer pessoa neste servidor pode usar. Os membros do Nitro poderão acessar esses sons em qualquer servidor.</p>
      <div className="ss-sounds-empty"><h3>{sounds.length ? `${sounds.length} ${sounds.length === 1 ? 'som' : 'sons'}` : 'Nenhum som'}</h3><p>{sounds.length ? 'Use os sons na chamada pelo painel de sons.' : 'Comece a festa enviando um som'}</p><button type="button" className="ss-btn primary" disabled={!canCreateExpressions} onClick={() => soundInput.current?.click()}>Enviar som</button><input ref={soundInput} type="file" accept="audio/mpeg,audio/wav,audio/ogg,audio/webm" hidden onChange={(e) => openSoundModal(e.target.files?.[0])} /></div>
      <div className="ss-sound-list">{sounds.map((row) => <div className="ss-sound-row" key={row.id}><button type="button" className="ss-sound-play" title={`Ouvir ${row.name}`} onClick={() => { const audio = new Audio(soundUrls[row.id]); audio.volume = row.volume ?? 0.8; void audio.play() }}>▶</button><span>{row.name}<small>Volume {Math.round((row.volume ?? 0.8) * 100)}%</small></span><button type="button" title="Remover som" disabled={!canManageExpressions} onClick={() => void removeSound(row)}><Trash2 size={15} /></button></div>)}</div>
    </>
    if (section === 'stickers') return <>
      <h2>Figurinhas</h2>
      <div className="ss-boost-banner"><div><b>Hora de Impulsionar</b><p>Impulsione seu servidor para o nível 1 e aproveite mais figurinhas e outras vantagens. Cada nível desbloqueia mais espaços de figurinha e novos benefícios para todos.</p><div className="ss-row"><button type="button" className="ss-boost-btn light" disabled>Impulsionar servidor</button><button type="button" className="ss-boost-btn light" disabled>Saiba mais</button></div></div></div>
      <section className="ss-block sticker-timeline">
        <div className="ss-timeline-dot on" /><div><h3>Nenhum impulso de servidor</h3><p>Ninguém impulsionou este servidor ainda. Tente perguntar se algum membro teria condições de apresentar sua comunidade com vantagens para todos!</p></div>
        <div className="ss-sticker-grid-head"><div><b>Espaços grátis</b><span>{Math.max(0, 5 - stickers.length)} de 5 espaços disponíveis</span></div><button type="button" className="ss-btn primary" disabled={!canCreateExpressions} onClick={() => stickerInput.current?.click()}>Enviar figurinha</button><input ref={stickerInput} type="file" accept="image/png,image/jpeg,image/gif" hidden onChange={(e) => openStickerModal(e.target.files?.[0])} /></div>
        <div className="ss-sticker-grid">{stickers.map((row) => <button type="button" key={row.id} title={`Remover ${row.name}`} disabled={!canManageExpressions} onClick={() => void removeSticker(row)}>{stickerUrls[row.id] ? <img src={stickerUrls[row.id]} alt={row.name} /> : '🖼️'}<span>{row.name}</span><Trash2 size={13} /></button>)}{Array.from({ length: Math.max(0, 5 - stickers.length) }).map((_, index) => <div className="ss-sticker-empty" key={`empty-${index}`}>🖼️</div>)}</div>
      </section>
      {[['Nível 1', '2 impulsos de', '+10 espaços de figurinha'], ['Nível 2', '7 impulsos de', '+15 espaços de figurinha (total de 30)'], ['Nível 3', '14 impulsos de', '+30 espaços de figurinha (total de 60)']].map(([level, cost, gain]) => <section className="ss-block ss-boost-level" key={level}><div className="ss-level-head"><b>{level}</b><span>{cost} 🔒</span></div><div className="ss-level-body"><span>🔒</span><p>{gain}</p><button type="button" className="ss-buy-btn" disabled>Comprar nível</button></div></section>)}
    </>
    return <><h2>{NAV.find((item) => item.id === section)?.label || 'Configurações'}</h2><p className="ss-lead">Esta área estará disponível em breve.</p></>
  }

  return <div className="ss-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="ss-modal" role="dialog" aria-modal="true" aria-label="Configurações do servidor" onMouseDown={(event) => event.stopPropagation()}>
      <aside className="ss-nav">
        <strong className="ss-nav-title">{server?.name || 'Servidor'}</strong>
        <div className="ss-nav-scroll">{NAV.map((item, index) => item.group ? <div className="ss-nav-group" key={`g-${index}`}>{item.group}</div> : <button type="button" key={item.id} className={section === item.id ? 'active' : ''} onClick={() => setSection(item.id)}><item.icon size={16} />{item.label}</button>)}</div>
      </aside>
      <div className="ss-content">{Section()}</div>
      <aside className="ss-preview"><div className="ss-preview-card"><div className="ss-preview-banner" style={{ background: `linear-gradient(135deg, ${color}, #15151a)` }} /><div className="ss-preview-icon" style={{ background: color }}>{iconUrl ? <img src={iconUrl} alt="" /> : (name[0] || '?').toUpperCase()}</div><b>{name || 'Servidor'}</b>{tag && <span className="ss-preview-tag" style={{ background: `${tagColor}2e`, color: tagColor }}>{tagBadge} {tag}</span>}<span className="ss-preview-status">● 1 online ● {members.length} membro{members.length === 1 ? '' : 's'}</span>{description && <span className="ss-preview-description">{description}</span>}<small>Desde {server?.created_at ? new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(server.created_at)) : 'hoje'}</small></div><button type="button" className="ss-close" onClick={onClose} aria-label="Fechar"><X size={22} /></button></aside>
    </section>
    {iconModal && <div className="ss-sticker-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setIconModal(null) }}>
      <div className="ss-icon-modal" role="dialog" aria-modal="true" aria-label="Editar imagem" onMouseDown={(event) => event.stopPropagation()}>
        <header><h2>Editar imagem</h2><button type="button" aria-label="Fechar" onClick={() => setIconModal(null)}><X size={20} /></button></header>
        <div className="ss-icon-editor">
          <div className="ss-icon-preview">
            <div className="ss-icon-preview-bg" style={{ backgroundImage: `url("${iconModal.preview}")` }} />
            <div className="ss-icon-preview-frame" style={iconCrop ? { backgroundImage: `url("${iconCrop}")` } : undefined} />
          </div>
          <div className="ss-icon-zoom"><button type="button" title="Diminuir zoom" onClick={() => setIconModal((current) => ({ ...current, scale: Math.max(1, Number((current.scale - 0.1).toFixed(2))) }))}><ImageIcon size={15} /></button><input type="range" min="1" max="3" step="0.05" value={iconModal.scale} onChange={(event) => setIconModal((current) => ({ ...current, scale: Number(event.target.value) }))} /><button type="button" title="Aumentar zoom" onClick={() => setIconModal((current) => ({ ...current, scale: Math.min(3, Number((current.scale + 0.1).toFixed(2))) }))}><ImageIcon size={20} /></button></div>
        </div>
        <footer><button type="button" className="ss-icon-reset" onClick={() => setIconModal((current) => ({ ...current, scale: 1 }))}>Redefinir</button><button type="button" className="ss-btn" onClick={() => setIconModal(null)}>Cancelar</button><button type="button" className="ss-btn primary" onClick={() => void applyIcon()}>Aplicar</button></footer>
      </div>
    </div>}
    {emojiModal && <div className="ss-sticker-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setEmojiModal(null) }}>
      <div className="ss-emoji-modal" role="dialog" aria-modal="true" aria-label={emojiModal.mode === 'edit' ? 'Editar emoji' : 'Adicionar emoji'} onMouseDown={(event) => event.stopPropagation()}>
        <header><button type="button" aria-label="Fechar" onClick={() => setEmojiModal(null)}><X size={20} /></button><h2>{emojiModal.mode === 'edit' ? 'Editar emoji' : 'Adicionar emoji'}</h2><button type="button" aria-label="Redefinir" onClick={() => setEmojiModal((current) => ({ ...current, scale: 1, offset: { x: 0, y: 0 } }))}><MoreHorizontal size={20} /></button></header>
        <div className="ss-emoji-editor">
          <div className="ss-emoji-crop" onPointerDown={(event) => { const start = { x: event.clientX - emojiModal.offset.x, y: event.clientY - emojiModal.offset.y }; const move = (e) => setEmojiModal((current) => ({ ...current, offset: { x: start.x + (e.clientX - event.clientX), y: start.y + (e.clientY - event.clientY) } })); const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }; window.addEventListener('pointermove', move); window.addEventListener('pointerup', up) }}>
            <div className="ss-emoji-crop-bg" style={{ backgroundImage: `url("${emojiModal.preview}")`, transform: `scale(${emojiModal.scale})` }} />
            <div className="ss-emoji-crop-frame" style={emojiCrop ? { backgroundImage: `url("${emojiCrop}")` } : undefined} />
            <span>Arraste a imagem para reposicionar.</span>
            <div className="ss-emoji-zoom"><button type="button" aria-label="Diminuir zoom" onClick={() => setEmojiModal((current) => ({ ...current, scale: Math.max(1, Number((current.scale - 0.1).toFixed(2))) }))}>−</button><input type="range" min="1" max="3" step="0.05" value={emojiModal.scale} onChange={(event) => setEmojiModal((current) => ({ ...current, scale: Number(event.target.value) }))} /><button type="button" aria-label="Aumentar zoom" onClick={() => setEmojiModal((current) => ({ ...current, scale: Math.min(3, Number((current.scale + 0.1).toFixed(2))) }))}>+</button></div>
          </div>
          <div className="ss-emoji-side">
            <h3>Prévia</h3>
            <div className="ss-emoji-previews"><div>{emojiCrop ? <img className="ss-emoji-small" src={emojiCrop} alt="Prévia pequena" /> : <span className="ss-emoji-small">😀</span>}</div><div>{emojiCrop && <img className="ss-emoji-large" src={emojiCrop} alt="Prévia grande" />}</div></div>
            <label>Nome do Emoji *<div className="ss-emoji-name"><input className="ss-input" value={emojiModal.name} maxLength={32} onChange={(event) => setEmojiModal((current) => ({ ...current, name: event.target.value }))} /><button type="button" aria-label="Limpar nome" onClick={() => setEmojiModal((current) => ({ ...current, name: '' }))}><X size={14} /></button></div></label>
            {emojiModal.mode === 'add' && <label>Enviar para *<div className="ss-emoji-target"><span>{server?.name}</span><small>50 espaços</small><Check size={16} /></div></label>}
            <button type="button" className="ss-btn primary ss-emoji-finish" onClick={() => void saveEmojiModal()}>Terminar</button>
          </div>
        </div>
      </div>
    </div>}
    {soundModal && <div className="ss-sticker-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSoundModal(null) }}>
      <div className="ss-sound-modal" role="dialog" aria-modal="true" aria-label="Enviar um som" onMouseDown={(event) => event.stopPropagation()}>
        <header><h2>Enviar um som</h2><button type="button" aria-label="Fechar" onClick={() => setSoundModal(null)}><X size={20} /></button></header>
        <div className="ss-sound-modal-body">
          <div className="ss-sound-preview-card"><button type="button" aria-label="Ouvir prévia" onClick={() => { const audio = new Audio(soundModal.preview); audio.volume = Number(soundModal.volume) / 100; void audio.play() }}>▶</button><div className="ss-waveform">{Array.from({ length: 48 }).map((_, index) => <i key={index} style={{ height: `${12 + Math.abs(Math.sin(index * 1.7) * 46)}px` }} />)}</div></div>
          <label>Arquivo *<div className="ss-file-row"><span>{soundModal.file.name}</span><button type="button" onClick={() => soundInput.current?.click()}>Navegar</button></div></label>
          <label>Nome do som *<input className="ss-input" value={soundModal.name} maxLength={40} onChange={(event) => setSoundModal((current) => ({ ...current, name: event.target.value }))} placeholder="Nome do som" /></label>
          <label>Volume do som <input type="range" min="0" max="100" value={soundModal.volume} onChange={(event) => setSoundModal((current) => ({ ...current, volume: Number(event.target.value) }))} /></label>
        </div>
        <footer><button type="button" className="ss-btn" onClick={() => setSoundModal(null)}>Deixa pra lá</button><button type="button" className="ss-btn primary" onClick={() => void addSound()}>Enviar</button></footer>
      </div>
    </div>}
    {stickerModal && <div className="ss-sticker-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setStickerModal(null) }}>
      <div className="ss-sticker-modal" role="dialog" aria-modal="true" aria-label="Enviar uma figurinha" onMouseDown={(event) => event.stopPropagation()}>
        <header><h2>Enviar um arquivo</h2><button type="button" aria-label="Fechar" onClick={() => setStickerModal(null)}><X size={20} /></button></header>
        <p>O arquivo deve ser APNG, JPG, PNG ou GIF (máx. 512KB)</p>
        <div className="ss-sticker-modal-body">
          <h3>Prévia</h3>
          <div className="ss-sticker-preview"><img src={stickerModal.preview} alt="Prévia" /><img src={stickerModal.preview} alt="Prévia em fundo claro" /></div>
          <label>Arquivo *<div className="ss-file-row"><span>{stickerModal.file.name}</span><button type="button" onClick={() => stickerInput.current?.click()}>Navegar</button></div></label>
          <label>Nome da figurinha *<input className="ss-input" value={stickerModal.name} maxLength={50} onChange={(event) => setStickerModal((current) => ({ ...current, name: event.target.value }))} placeholder="Ex: abraço de gatinho" /></label>
          <label>Descrição<textarea className="ss-textarea" value={stickerModal.description} maxLength={200} onChange={(event) => setStickerModal((current) => ({ ...current, description: event.target.value }))} placeholder="Descreva sua figurinha (opcional)" /></label>
        </div>
        <footer><button type="button" className="ss-btn" onClick={() => setStickerModal(null)}>Deixa pra lá</button><button type="button" className="ss-btn primary" onClick={() => void addSticker()}>Enviar</button></footer>
      </div>
    </div>}
  </div>
}
