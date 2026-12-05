import { useEffect, useRef, useState } from 'react'
import {
  Bell, Brush, Check, CircleUserRound, Code2, Gamepad2, Globe2, Keyboard, Laptop, LogOut, Mic, Pencil, RefreshCw, Search,
  Music2, ShieldCheck, Smartphone, Sparkles, Trash2, Volume2, X,
} from 'lucide-react'
import { hasSupabase, supabase } from './supabase'
import { NotificationDetails, ShortcutsSettings, VoiceSettings } from './ExtraSettings.jsx'
import SearchBar from './SearchBar.jsx'
import { currentDeviceId, currentDeviceSummary, listUserDevices, registerCurrentDevice } from './deviceSessions'

const KEY = 'polcord.settings.v1'
function DevicesIcon({ size = 16 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4a2 2 0 012-2h12a2 2 0 012 2v16a2 2 0 01-2 2h-4.4" /><path d="M7 18h.01" /><rect x="3" y="8" width="8" height="14" rx="2" /></svg>
}
const defaults = {
  dmAudience: 'anyone', friendRequests: true, wallpaper: 'none', wallpaperUrl: '',
  showServerTheme: true, theme: 'mono-black', textSize: 100, density: 'comfortable',
  chatFrames: 'hover', motion: 'system', clock24: true, spellcheck: true,
  systemNotifications: false, mentionsOnly: false, sounds: true, soundVolume: 60, sound: 'bubble',
  inAppAlerts: true, eventSounds: {}, microphoneId: '', speakerId: '', microphoneGain: 100,
  autoGain: true, echoCancellation: true, noiseSuppression: true, screenResolution: '720',
  screenFps: 30, screenOptimize: 'motion', shareScreenAudio: false,
  pushToTalk: false,
  activityEnabled: true, activityCustomGames: [],
}
const wallpapers = [
  ['none', 'Nenhum'], ['aurora', 'Aurora'], ['sunset', 'Pôr do sol'], ['ocean', 'Oceano'],
  ['galaxy', 'Galáxia'], ['sakura', 'Sakura'], ['forest', 'Floresta'], ['embers', 'Brasa'],
  ['mist', 'Neblina'], ['vaporwave', 'Vaporwave'], ['grid', 'Grade'],
]
const themes = [
  ['mono-black', 'Mono Black', '#101010', '#050505', '#f3f3f3'],
  ['mono-white', 'Mono White', '#f2f2f2', '#fff', '#111'],
  ['varanda', 'Petróleo', '#15383a', '#0c2224', '#f3c331'],
  ['dia', 'Dia', '#eef4ef', '#fff', '#d7a61a'],
  ['midnight', 'Meia-noite', '#151d39', '#080c1b', '#5b8cff'],
  ['amethyst', 'Ametista', '#271842', '#10091c', '#b77bff'],
  ['blood', 'Sangue', '#2a090d', '#110304', '#e0213a'],
  ['matrix', 'Matrix', '#082010', '#020f06', '#22ff6a'],
  ['sakura', 'Sakura', '#341a28', '#1f0f18', '#ff8fbf'],
  ['sunset', 'Pôr do sol', '#351c0e', '#1f0f07', '#ff8a3d'],
]
const sounds = [
  ['bubble', 'Bolha', "Gotinhas d'água"], ['breeze', 'Brisa', 'Kalimba suave'],
  ['crystal', 'Cristal', 'Sininhos de vidro'], ['classic', 'Clássico', 'Os sons de antes'],
  ['spooky', 'Assombrado', 'Caixinha de música'],
]

export function readSettings() {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') } }
  catch { return { ...defaults } }
}

// Atualiza uma preferência de qualquer lugar do app (ex.: painéis dos botões da chamada).
export function updateSetting(key, value) {
  const settings = { ...readSettings(), [key]: value }
  try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* armazenamento pode estar cheio */ }
  applySettings(settings)
  window.dispatchEvent(new CustomEvent('polcord-settings-change', { detail: settings }))
  return settings
}

export function applySettings(settings) {
  const root = document.documentElement
  if (settings.theme === 'mono-black') root.removeAttribute('data-theme')
  else root.dataset.theme = settings.theme
  root.dataset.pcDensity = settings.density
  root.dataset.pcFrames = settings.chatFrames
  root.dataset.motion = settings.motion
  root.style.setProperty('--pc-message-font-size', `${Math.round(14 * settings.textSize / 100)}px`)
  root.style.setProperty('--pc-wallpaper', settings.wallpaperUrl ? `url("${settings.wallpaperUrl.replaceAll('"', '%22')}")` : settings.wallpaper === 'none' ? 'none' : `var(--pc-wallpaper-${settings.wallpaper})`)
}

export function playSettingsSound(name = 'bubble', volume = 60) {
  if (!volume) return
  const AudioContext = window.AudioContext || window.webkitAudioContext
  if (!AudioContext) return
  const context = new AudioContext()
  const notes = {
    bubble: [720, 980], breeze: [440, 660, 880], crystal: [880, 1320, 1760],
    classic: [520, 680], spooky: [410, 350, 290],
  }[name] || [720, 980]
  notes.forEach((frequency, index) => {
    const oscillator = context.createOscillator(), gain = context.createGain()
    oscillator.type = name === 'spooky' ? 'triangle' : 'sine'
    oscillator.frequency.value = frequency
    const start = context.currentTime + index * .12
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume / 100 * .065, start + .015)
    gain.gain.exponentialRampToValueAtTime(.001, start + .22)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(start)
    oscillator.stop(start + .23)
  })
  window.setTimeout(() => context.close(), notes.length * 120 + 500)
}

function PreferenceRow({ title, description, checked, onChange }) {
  return <label className="pset-row"><span><strong>{title}</strong>{description && <small>{description}</small>}</span><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><i aria-hidden="true" /></label>
}
function Segmented({ options, value, onChange }) {
  return <div className="pset-segment">{options.map(([id, label]) => <button type="button" key={id} className={value === id ? 'active' : ''} aria-pressed={value === id} onClick={() => onChange(id)}>{label}</button>)}</div>
}
function AccountAvatar({ profile, size = 42 }) {
  return <span className="pset-avatar" style={{ width: size, height: size }}>
    {profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : (profile?.display_name || profile?.username || 'P').slice(0, 1).toUpperCase()}
  </span>
}

export default function SettingsPanel({ profile, appearance, onClose, onEditProfile, onNameChange, onLogout, onDeleteAccount, ownedServers = [], onNotice }) {
  const [section, setSection] = useState('account')
  const [query, setQuery] = useState('')
  const [settings, setSettings] = useState(readSettings)
  const [editingName, setEditingName] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [verifyingPassword, setVerifyingPassword] = useState(false)
  const [displayName, setDisplayName] = useState(profile?.display_name || profile?.username || '')
  const [savingName, setSavingName] = useState(false)
  const [wallpaperLink, setWallpaperLink] = useState('')
  const [runningProcesses, setRunningProcesses] = useState([])
  const [chosenProcess, setChosenProcess] = useState('')
  const [customGameName, setCustomGameName] = useState('')
  const [notificationPermission, setNotificationPermission] = useState(() => window.Notification?.permission || 'unsupported')
  const [devices, setDevices] = useState([])
  const [devicesLoading, setDevicesLoading] = useState(false)
  const [devicesError, setDevicesError] = useState('')
  const [spotifyConnected, setSpotifyConnected] = useState(() => Boolean(window.PolcordSpotify?.isConnected?.()))
  const wallpaperInput = useRef(null)
  const savedRef = useRef(readSettings())
  const name = profile?.display_name || profile?.username || 'Usuário'

  useEffect(() => {
    const onSpotifyConnected = (event) => {
      if (event.origin === window.location.origin && event.data?.type === 'polcord-spotify-connected') setSpotifyConnected(true)
    }
    window.addEventListener('message', onSpotifyConnected)
    return () => window.removeEventListener('message', onSpotifyConnected)
  }, [])

  useEffect(() => { setDisplayName(name) }, [name])
  useEffect(() => {
    if (section !== 'activity' || !window.polcordDesktop?.listRunningProcesses) return
    let live = true
    window.polcordDesktop.listRunningProcesses().then(names => { if (live) setRunningProcesses(Array.isArray(names) ? names : []) }).catch(() => {})
    return () => { live = false }
  }, [section])
  useEffect(() => {
    if (section !== 'devices' || !profile?.id) return
    let live = true
    const load = async () => {
      setDevicesLoading(true)
      await registerCurrentDevice(profile.id)
      const { data, error } = await listUserDevices(profile.id)
      if (!live) return
      setDevices(error ? [currentDeviceSummary()] : data || [])
      setDevicesError(error ? 'A sincronização dos outros dispositivos precisa ser ativada no Supabase.' : '')
      setDevicesLoading(false)
    }
    void load()
    return () => { live = false }
  }, [section, profile?.id])
  // As mudanças ficam só na prévia até "Salvar alterações" ser clicado.
  useEffect(() => { applySettings(settings) }, [settings])
  const dirty = JSON.stringify(settings) !== JSON.stringify(savedRef.current)
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* O navegador pode limitar o armazenamento. */ }
    savedRef.current = settings
    applySettings(settings)
    window.dispatchEvent(new CustomEvent('polcord-settings-change', { detail: settings }))
    onNotice?.('Configurações salvas')
  }
  function discard() {
    setSettings(savedRef.current)
    applySettings(savedRef.current)
    onClose()
  }
  function close() { if (dirty) discard(); else onClose() }
  useEffect(() => {
    const closeOnEscape = (event) => { if (event.key === 'Escape') close() }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  })
  const change = (key, value) => setSettings((current) => ({ ...current, [key]: value }))
  const nav = [
    ['profile', 'Editar perfil', Pencil], ['account', 'Minha conta', CircleUserRound],
    ['devices', 'Dispositivos', DevicesIcon], ['privacy', 'Privacidade', ShieldCheck],
    ['appearance', 'Aparência', Brush], ['activity', 'Atividades', Gamepad2], ['notifications', 'Notificações e sons', Bell],
    ['voice', 'Voz e vídeo', Mic], ['shortcuts', 'Atalhos', Keyboard],
    ['news', 'Novidades', Sparkles], ['developer', 'Portal do desenvolvedor', Code2],
  ]
  const filtered = nav.filter(([, label]) => label.toLowerCase().includes(query.toLowerCase()))
  function navButton(id, label, Icon) {
    if (!filtered.some(([item]) => item === id)) return null
    return <button key={id} type="button" className={section === id ? 'active' : ''} onClick={() => id === 'profile' ? onEditProfile() : setSection(id)}><Icon size={16} />{label}</button>
  }
  async function confirmDelete() {
    if (deleting || verifyingPassword) return
    setDeleteError('')
    if (hasSupabase && supabase) {
      const password = deletePassword.trim()
      if (!password) { setDeleteError('Digite sua senha para confirmar a exclusão.'); return }
      setVerifyingPassword(true)
      try {
        const { data: sessionData } = await supabase.auth.getSession()
        const session = sessionData?.session
        const email = session?.user?.email
        if (!email) { setDeleteError('Não foi possível identificar sua conta.'); setVerifyingPassword(false); return }
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) { setDeleteError('Senha incorreta. Tente novamente.'); setVerifyingPassword(false); return }
        // Mantém a sessão atual: a verificação não deve trocar o usuário ativo.
        if (session?.access_token && session?.refresh_token) await supabase.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token })
      } catch {
        setDeleteError('Não foi possível verificar sua senha agora.')
        setVerifyingPassword(false)
        return
      }
      setVerifyingPassword(false)
    }
    setDeleting(true)
    const ok = await onDeleteAccount?.()
    setDeleting(false)
    setDeleteConfirm(false)
    if (ok === false) return
    setDeletePassword('')
  }

  async function saveName(event) {
    event.preventDefault()
    const value = displayName.trim()
    if (!value || savingName) return
    setSavingName(true)
    const saved = await onNameChange(value)
    setSavingName(false)
    if (saved) setEditingName(false)
  }
  async function uploadWallpaper(file) {
    if (!file) return
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type) || file.size > 10 * 1024 * 1024) return onNotice('Use uma imagem ou GIF de até 10 MB.')
    if (!hasSupabase || !profile?.id) return onNotice('Entre em uma conta para salvar o papel de parede.')
    const extension = file.type.split('/')[1] === 'jpeg' ? 'jpg' : file.type.split('/')[1]
    const path = `${profile.id}/wallpapers/${crypto.randomUUID()}.${extension}`
    const { error } = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type })
    if (error) return onNotice(error.message)
    const { data } = supabase.storage.from('avatars').getPublicUrl(path)
    setSettings((current) => ({ ...current, wallpaper: 'custom', wallpaperUrl: data.publicUrl }))
    onNotice('Papel de parede atualizado')
  }
  function useWallpaperLink() {
    try {
      const url = new URL(wallpaperLink.trim())
      if (!['https:', 'http:'].includes(url.protocol)) throw new Error()
      setSettings((current) => ({ ...current, wallpaper: 'custom', wallpaperUrl: url.href }))
      onNotice('Papel de parede atualizado')
    } catch { onNotice('Digite um link válido de imagem.') }
  }
  async function connectSpotify() {
    if (!window.PolcordSpotify?.startAuth) return onNotice?.('A conexão com o Spotify não está disponível agora.')
    try { await window.PolcordSpotify.startAuth() }
    catch (error) { onNotice?.(error?.message || 'Não foi possível conectar ao Spotify.') }
  }
  function disconnectSpotify() {
    window.PolcordSpotify?.disconnect?.()
    setSpotifyConnected(false)
    onNotice?.('Spotify desconectado.')
  }
  async function testNotification() {
    if (!window.Notification) return onNotice('Notificações não disponíveis neste navegador.')
    let permission = Notification.permission
    if (permission === 'default') permission = await Notification.requestPermission()
    setNotificationPermission(permission)
    if (permission !== 'granted') return onNotice('Permita as notificações no navegador para testar.')
    window.setTimeout(() => new Notification('Vision X', { body: 'As notificações estão funcionando.' }), 4000)
    onNotice('Teste agendado para daqui a 4 segundos')
  }

  return <div className="pset-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close() }} onClick={(event) => event.stopPropagation()}>
    <section className="pset" role="dialog" aria-modal="true" aria-label="Configurações">
      <header className="pset-header"><h1>Configurações</h1><button type="button" onClick={close} aria-label="Fechar configurações"><X size={20} /></button></header>
      <div className="pset-layout"><aside className="pset-nav">
        <button type="button" className="pset-identity" onClick={onEditProfile}><AccountAvatar profile={profile} /><span><strong>{name}</strong><small>Editar perfil ✎</small></span></button>
        <label className="pset-search"><Search size={15} /><SearchBar icon={false} value={query} onValueChange={setQuery} placeholder="Buscar" aria-label="Buscar configurações" /></label>
        <div className="pset-nav-scroll">
          <small>USUÁRIO</small>{nav.slice(1, 4).map(([id, label, Icon]) => navButton(id, label, Icon))}
          <small>APP</small>{nav.slice(4, 9).map(([id, label, Icon]) => navButton(id, label, Icon))}
          <small>Vision X</small>{navButton(...nav[9])}<small>DESENVOLVEDOR</small>{navButton(...nav[10])}
        </div>
      </aside><main className="pset-content" key={section}>
        {section === 'activity' && <div className="pset-spotify-card"><span><strong>Spotify</strong><small>Sincronize a música que você está ouvindo com o seu perfil.</small></span>{spotifyConnected ? <button type="button" onClick={disconnectSpotify}><Music2 size={16} /> Desconectar</button> : <button type="button" className="pset-primary" onClick={() => void connectSpotify()}><Music2 size={16} /> Conectar Spotify</button>}</div>}
        {section === 'account' && <><h2>Minha conta</h2><h3>Informações da conta</h3><div className="pset-account-rows"><div><b>Nome exibido</b><span>{name}</span><button type="button" onClick={() => setEditingName(true)}>Editar</button></div><div><b>Nome de usuário</b><span>@{profile?.username || 'usuário'}</span></div><div><b>Tag</b><span>{appearance?.region || 'Nenhuma'}</span></div></div>{editingName && <form className="pset-name-form" onSubmit={saveName}><label>Nome exibido<input autoFocus maxLength={40} value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label><div><button type="button" onClick={() => setEditingName(false)}>Cancelar</button><button type="submit" disabled={savingName || !displayName.trim()}>{savingName ? 'Salvando...' : 'Salvar'}</button></div></form>}
          <div className="pset-account-actions">
            <button type="button" className="pset-signout" onClick={onLogout}><LogOut size={17} /> Sair da conta</button>
            <button type="button" className="pset-delete-account" onClick={() => { setDeletePassword(''); setDeleteError(''); setDeleteConfirm(true) }}><Trash2 size={17} /> Excluir conta</button>
          </div>
        </>}
        {section === 'privacy' && <><h2>Privacidade</h2><p className="pset-lead">Quem pode falar com você.</p><div className="pset-narrow"><label className="pset-label">Mensagens diretas</label><Segmented options={[["anyone", 'Qualquer pessoa'], ['friends', 'Só amigos']]} value={settings.dmAudience} onChange={(value) => change('dmAudience', value)} /><PreferenceRow title="Aceitar pedidos de amizade" description="Se desligar, ninguém consegue te adicionar." checked={settings.friendRequests} onChange={(value) => change('friendRequests', value)} /></div></>}
        {section === 'activity' && <><h2>Atividades</h2><p className="pset-lead">Mostre no perfil o jogo aberto no aplicativo Vision X para computador.</p><div className="pset-narrow"><PreferenceRow title="Mostrar atividade de jogo" description="Detecta jogos conhecidos automaticamente. Desative para ocultar sua atividade." checked={!!settings.activityEnabled} onChange={(value) => change('activityEnabled', value)} />{window.polcordDesktop?.listRunningProcesses ? <><h3>Jogos personalizados</h3><p className="pset-help">Se um jogo não for reconhecido, associe o processo aberto ao nome exibido.</p><form className="pset-activity-form" onSubmit={event => { event.preventDefault(); const process = chosenProcess.trim(), game = customGameName.trim(); if (!process || !game) return; change('activityCustomGames', [...(settings.activityCustomGames || []).filter(item => item.process !== process), { process, name: game.slice(0, 80) }]); setChosenProcess(''); setCustomGameName('') }}><select aria-label="Processo do jogo" value={chosenProcess} onChange={event => setChosenProcess(event.target.value)}><option value="">Selecione um processo aberto</option>{runningProcesses.map(process => <option key={process} value={process}>{process}</option>)}</select><input aria-label="Nome do jogo" placeholder="Nome do jogo" maxLength={80} value={customGameName} onChange={event => setCustomGameName(event.target.value)} /><button type="submit" disabled={!chosenProcess || !customGameName.trim()}>Adicionar</button></form>{(settings.activityCustomGames || []).map(item => <div className="pset-activity-game" key={item.process}><span><strong>{item.name}</strong><small>{item.process}</small></span><button type="button" onClick={() => change('activityCustomGames', settings.activityCustomGames.filter(game => game.process !== item.process))}>Remover</button></div>)}</> : <p className="pset-help">A detecção automática funciona no aplicativo Vision X para computador.</p>}</div></>}
        {section === 'appearance' && <><h2>Aparência</h2><p className="pset-lead">O tema vale só para este aparelho; o papel de parede segue a sua conta.</p><label className="pset-label">PAPEL DE PAREDE</label><div className="pset-wallpapers">{wallpapers.map(([id, label]) => <button key={id} type="button" className={`pset-wallpaper ${id} ${settings.wallpaper === id ? 'active' : ''}`} onClick={() => setSettings((current) => ({ ...current, wallpaper: id, wallpaperUrl: '' }))}><i /><b>{label}</b></button>)}</div><div className="pset-wallpaper-input"><button type="button" className="pset-primary" onClick={() => wallpaperInput.current?.click()}>Enviar imagem ou GIF</button><input ref={wallpaperInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(event) => { void uploadWallpaper(event.target.files?.[0]); event.target.value = '' }} /><input value={wallpaperLink} onChange={(event) => setWallpaperLink(event.target.value)} placeholder="ou cole um link de imagem" aria-label="Link do papel de parede" /><button type="button" onClick={useWallpaperLink}>Usar link</button></div><p className="pset-help">Imagens e GIFs de até 10 MB.</p><PreferenceRow title="Mostrar o tema e o papel de parede dos servidores" description="Dentro de um servidor que escolheu um visual, ele aparece no lugar do seu." checked={settings.showServerTheme} onChange={(value) => change('showServerTheme', value)} /><label className="pset-label">TEMA</label><div className="pset-themes">{themes.map(([id, label, surface, background, accent]) => <button key={id} type="button" className={settings.theme === id ? 'active' : ''} onClick={() => change('theme', id)}><i style={{ background, color: accent }}><span style={{ background: surface }} /><em style={{ background: accent }} /></i><b>{label}</b></button>)}</div><div className="pset-narrow"><label className="pset-label" htmlFor="psetTextSize">Tamanho do texto: {settings.textSize}%</label><input id="psetTextSize" type="range" min="80" max="130" step="5" value={settings.textSize} onChange={(event) => change('textSize', Number(event.target.value))} /><label className="pset-label">Densidade das mensagens</label><Segmented options={[["comfortable", 'Confortável'], ['compact', 'Compacta']]} value={settings.density} onChange={(value) => change('density', value)} /><label className="pset-label">Molduras no chat</label><Segmented options={[["hover", 'Animar ao passar o mouse'], ['still', 'Paradas'], ['hidden', 'Esconder']]} value={settings.chatFrames} onChange={(value) => change('chatFrames', value)} /><label className="pset-label">Animações</label><Segmented options={[["system", 'Do sistema'], ['all', 'Todas'], ['reduced', 'Reduzidas']]} value={settings.motion} onChange={(value) => change('motion', value)} /><PreferenceRow title="Relógio de 24 horas" checked={settings.clock24} onChange={(value) => change('clock24', value)} /><PreferenceRow title="Corretor ortográfico" description="Mostra sugestões de correção enquanto você escreve." checked={settings.spellcheck} onChange={(value) => change('spellcheck', value)} /></div></>}
        {section === 'notifications' && <><h2>Notificações e sons</h2><div className="pset-narrow"><div className="pset-permission"><span><strong>{notificationPermission === 'granted' ? 'O navegador permite as notificações do Vision X' : notificationPermission === 'denied' ? 'Notificações bloqueadas no navegador' : 'Notificações do navegador'}</strong><small>Teste: clique, troque de aplicativo e espere 4 segundos.</small></span><button type="button" onClick={testNotification}>Testar notificação</button></div><PreferenceRow title="Notificações do sistema" description="Avisa de novas mensagens com a aba em segundo plano." checked={settings.systemNotifications} onChange={(value) => change('systemNotifications', value)} /><PreferenceRow title="Só quando me mencionarem" checked={settings.mentionsOnly} onChange={(value) => change('mentionsOnly', value)} /><PreferenceRow title="Sons" description="Liga ou desliga todos os sons do app." checked={settings.sounds} onChange={(value) => change('sounds', value)} /><label className="pset-label" htmlFor="psetSoundVolume">Volume dos sons: {settings.soundVolume}%</label><input id="psetSoundVolume" type="range" min="0" max="100" value={settings.soundVolume} onChange={(event) => change('soundVolume', Number(event.target.value))} /><label className="pset-label">SOM DAS NOTIFICAÇÕES</label><div className="pset-sounds">{sounds.map(([id, label, description]) => <div key={id} className={settings.sound === id ? 'active' : ''}><button type="button" onClick={() => change('sound', id)}><strong>{label}</strong><small>{description}</small></button><button type="button" onClick={() => playSettingsSound(id, settings.soundVolume)}>▶ Mensagem</button><button type="button" onClick={() => playSettingsSound(id, settings.soundVolume)}>▶ Menção</button></div>)}</div></div></>}
        {section === 'notifications' && <NotificationDetails settings={settings} change={change} playSound={playSettingsSound} />}
        {section === 'devices' && <><h2>Dispositivos</h2><p className="pset-lead">Aparelhos e navegadores que fizeram login nesta conta.</p><div className="pset-devices-head"><strong>{devices.length} {devices.length === 1 ? 'dispositivo' : 'dispositivos'}</strong><button type="button" disabled={devicesLoading} onClick={async () => { setDevicesLoading(true); await registerCurrentDevice(profile.id); const { data, error } = await listUserDevices(profile.id); setDevices(error ? [currentDeviceSummary()] : data || []); setDevicesError(error ? 'A sincronização dos outros dispositivos precisa ser ativada no Supabase.' : ''); setDevicesLoading(false) }}><RefreshCw size={15} className={devicesLoading ? 'spin' : ''} /> Atualizar</button></div>{devicesError && <p className="pset-devices-error">{devicesError}</p>}<div className="pset-device-list">{devicesLoading && !devices.length ? <div className="pset-device-empty">Carregando dispositivos...</div> : devices.map((device) => { const current = device.device_id === currentDeviceId(); const online = current || Date.now() - new Date(device.last_active_at).getTime() < 6 * 60_000; const Icon = device.device_type === 'mobile' ? Smartphone : device.device_type === 'desktop' ? Laptop : Globe2; return <article key={device.device_id} className={current ? 'current' : ''}><span className="pset-device-icon"><Icon size={22} /></span><div><strong>{device.device_name}</strong><span>{device.browser}{device.platform ? ` · ${device.platform}` : ''}</span><small>Última atividade: {current ? 'agora' : new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(device.last_active_at))}</small></div><span className={`pset-device-state ${online ? 'online' : ''}`}>{current ? 'Este dispositivo' : online ? 'Ativo' : 'Offline'}</span></article> })}</div></>}
        {section === 'voice' && <VoiceSettings settings={settings} change={change} onNotice={onNotice} />}
        {section === 'shortcuts' && <ShortcutsSettings />}
        {section === 'news' && <><h2>Novidades</h2><p className="pset-lead">As novidades do Vision X serão mostradas aqui.</p></>}
        {section === 'developer' && <><h2>Portal do desenvolvedor</h2><p className="pset-lead">As ferramentas para desenvolvedores ainda não estão disponíveis.</p></>}
      </main></div>
      <div className="pset-save-bar"><span>{dirty ? 'Você tem alterações não salvas.' : 'Todas as alterações estão salvas.'}</span><div><button type="button" onClick={discard} disabled={!dirty}>Descartar</button><button type="button" className="primary" onClick={save} disabled={!dirty}>Salvar alterações</button></div></div>
    </section>
    {deleteConfirm && <div className="pset-confirm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !deleting) setDeleteConfirm(false) }}>
      <section className="pset-confirm" role="alertdialog" aria-modal="true" aria-label="Excluir conta" onMouseDown={(event) => event.stopPropagation()}>
        <h2>Excluir conta permanentemente?</h2>
        <p>Todos os seus dados serão apagados: perfil, configurações, amigos, mensagens, servidores dos quais você participa e servidores que você criou. Não é possível desfazer.</p>
        {ownedServers.length > 0 && <div className="pset-confirm-warning"><strong>Atenção: você é dono de {ownedServers.length} {ownedServers.length === 1 ? 'servidor' : 'servidores'}.</strong><ul>{ownedServers.slice(0, 8).map((server) => <li key={server.id}>{server.name}</li>)}{ownedServers.length > 8 && <li>e outros {ownedServers.length - 8}</li>}</ul><span>Eles serão excluídos junto com a conta. Deseja realmente prosseguir?</span></div>}
        {hasSupabase && <label className="pset-confirm-password">Senha da conta<input type="password" autoComplete="current-password" value={deletePassword} onChange={(event) => { setDeletePassword(event.target.value); setDeleteError('') }} placeholder="Digite sua senha" /></label>}
        {deleteError && <p className="pset-confirm-error">{deleteError}</p>}
        <div className="pset-confirm-actions"><button type="button" disabled={deleting || verifyingPassword} onClick={() => setDeleteConfirm(false)}>Cancelar</button><button type="button" className="danger" disabled={deleting || verifyingPassword} onClick={() => void confirmDelete()}>{verifyingPassword ? 'Verificando...' : deleting ? 'Excluindo...' : 'Excluir minha conta'}</button></div>
      </section>
    </div>}
  </div>
}
