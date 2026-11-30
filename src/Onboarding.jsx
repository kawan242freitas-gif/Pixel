import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Camera, Check, Image as ImageIcon } from 'lucide-react'
import { supabase } from './supabase'
import { updateSetting } from './SettingsPanel.jsx'
import './onboarding.css'

const THEME_COLORS = ['#050506', '#151d39', '#271842', '#2a090d', '#082010', '#15383a', '#eef4ef', '#f2f2f2']
const BANNER_COLORS = ['#292b33', '#5865f2', '#8b3fd8', '#e91e63', '#2f9e74', '#f59e0b', '#0ea5e9', '#475569']

export default function Onboarding({ user, profile, onComplete, onNotice }) {
  const [step, setStep] = useState(1)
  const [nickname, setNickname] = useState(profile?.display_name || '')
  const [recado, setRecado] = useState(profile?.custom_status || '')
  const [pronouns, setPronouns] = useState(profile?.pronouns || '')
  const [bio, setBio] = useState(profile?.bio || '')
  const [theme, setTheme] = useState('#050506')
  const [bannerColor, setBannerColor] = useState('#292b33')
  const [avatar, setAvatar] = useState({ file: null, url: profile?.avatar_url || '' })
  const [banner, setBanner] = useState({ file: null, url: profile?.banner_url || '' })
  const [phase, setPhase] = useState('form')
  const [progress, setProgress] = useState(0)
  const [syncLabel, setSyncLabel] = useState('Configurando seus dados')
  const [fading, setFading] = useState(false)
  const avatarRef = useRef(null)
  const bannerRef = useRef(null)

  useEffect(() => () => {
    if (avatar.url?.startsWith('blob:')) URL.revokeObjectURL(avatar.url)
    if (banner.url?.startsWith('blob:')) URL.revokeObjectURL(banner.url)
  }, [avatar.url, banner.url])

  function pickImage(event, target) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) return onNotice('Use PNG, JPG, GIF ou WEBP de até 10 MB.')
    const url = URL.createObjectURL(file)
    const next = { file, url }
    if (target === 'avatar') setAvatar(next)
    else setBanner(next)
    event.target.value = ''
  }

  async function uploadImage(file, kind) {
    if (!file || !user?.id) return profile?.[kind === 'avatar' ? 'avatar_url' : 'banner_url'] || null
    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/gif' ? 'gif' : file.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `${user.id}/setup-${kind}-${Date.now()}.${extension}`
    const { error } = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type, upsert: true })
    if (error) throw new Error(error.message)
    return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
  }

  async function finish() {
    if (!user?.id) return onComplete()
    setPhase('sync')
    setProgress(0)
    try {
      const avatarUrl = await uploadImage(avatar.file, 'avatar')
      setProgress(24)
      const bannerUrl = await uploadImage(banner.file, 'banner')
      setProgress(48)
      const changes = {
        display_name: nickname.trim() || profile?.display_name || user.email?.split('@')[0] || 'Usuário',
        custom_status: recado.trim() || null,
        pronouns: pronouns.trim() || null,
        bio: bio.trim() || null,
        avatar_url: avatarUrl,
        banner_url: bannerUrl,
      }
      const { error } = await supabase.from('profiles').update(changes).eq('id', user.id)
      if (error) throw new Error(error.message)
      setProgress(76)
      updateSetting('theme', theme)
      updateSetting('banner', bannerColor)
      setProgress(92)
      window.setTimeout(() => setFading(true), 3000)
      window.setTimeout(() => setSyncLabel('Enviando seus dados a nuvem'), 3250)
      window.setTimeout(() => setFading(false), 3600)
      window.setTimeout(() => setProgress(100), 3800)
      window.setTimeout(() => { try { localStorage.setItem(`visionx.onboarding.done.${user.id}`, '1') } catch { /* sem armazenamento */ } onComplete() }, 4600)
    } catch (error) {
      onNotice(error.message || 'Não foi possível salvar o perfil.')
      setPhase('form')
      setProgress(0)
    }
  }

  if (phase === 'sync') return <div className="ob-sync">
    <div className="ob-sync-glow" />
    <div className="ob-sync-logo"><img src="/vision-x-logo.svg" alt="Vision X" /></div>
    <p className={`ob-sync-text ${fading ? 'is-fading' : ''}`} key={syncLabel}>{syncLabel}</p>
    <div className="ob-progress" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin="0" aria-valuemax="100"><i style={{ width: `${progress}%` }} /></div>
    <small>{Math.round(progress)}%</small>
  </div>

  return <div className="ob-page">
    <div className="ob-top"><img src="/vision-x-logo.svg" alt="Vision X" /><span>Vision X</span></div>
    <div className="ob-card">
      <div className="ob-steps">{[1, 2, 3].map((number) => <span key={number} className={number === step ? 'active' : number < step ? 'done' : ''}>{number < step ? <Check size={14} /> : number}</span>)}</div>
      <div className="ob-cover" style={banner.url ? { backgroundImage: `url("${banner.url}")` } : undefined}>
        <button type="button" className="ob-cover-edit" onClick={() => bannerRef.current?.click()} aria-label="Escolher banner"><ImageIcon size={16} /> Banner</button>
        <div className="ob-avatar" style={avatar.url ? { backgroundImage: `url("${avatar.url}")` } : undefined}>
          <button type="button" onClick={() => avatarRef.current?.click()} aria-label="Escolher foto de perfil"><Camera size={18} /></button>
        </div>
      </div>
      <input ref={avatarRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(event) => pickImage(event, 'avatar')} />
      <input ref={bannerRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(event) => pickImage(event, 'banner')} />

      {step === 1 && <div className="ob-body">
        <h1>Comece pelo seu perfil</h1>
        <p>Tudo é opcional. Você pode ajustar depois nas configurações.</p>
        <label>Apelido<input value={nickname} maxLength={40} onChange={(event) => setNickname(event.target.value)} placeholder="Como você quer ser chamado?" /></label>
        <div className="ob-uploads"><button type="button" onClick={() => avatarRef.current?.click()}><Camera size={16} /> Foto de perfil</button><button type="button" onClick={() => bannerRef.current?.click()}><ImageIcon size={16} /> Banner</button></div>
      </div>}
      {step === 2 && <div className="ob-body">
        <h1>Conte um pouco sobre você</h1>
        <p>Também opcional — preencha só o que quiser.</p>
        <label>Recado<input value={recado} maxLength={128} onChange={(event) => setRecado(event.target.value)} placeholder="O que está acontecendo?" /></label>
        <label>Pronomes<input value={pronouns} maxLength={32} onChange={(event) => setPronouns(event.target.value)} placeholder="ele/dele, ela/dela..." /></label>
        <label>Biografia<textarea value={bio} maxLength={190} onChange={(event) => setBio(event.target.value)} placeholder="Sua vibe em poucas palavras" /></label>
      </div>}
      {step === 3 && <div className="ob-body">
        <h1>Escolha as cores do seu perfil</h1>
        <p>Seu perfil terá um visual próprio no servidor.</p>
        <label>Cor do perfil</label><div className="ob-colors">{THEME_COLORS.map((color) => <button type="button" key={color} style={{ background: color }} className={theme === color ? 'active' : ''} onClick={() => setTheme(color)} aria-label={`Cor ${color}`} />)}</div>
        <label>Cor do banner</label><div className="ob-colors">{BANNER_COLORS.map((color) => <button type="button" key={color} style={{ background: color }} className={bannerColor === color ? 'active' : ''} onClick={() => setBannerColor(color)} aria-label={`Banner ${color}`} />)}</div>
      </div>}

      <div className="ob-actions">
        {step > 1 && <button type="button" className="ob-back" onClick={() => setStep((current) => current - 1)}><ArrowLeft size={16} /> Voltar</button>}
        {step < 3 ? <button type="button" className="ob-next" onClick={() => setStep((current) => current + 1)}>Continuar <ArrowRight size={16} /></button> : <button type="button" className="ob-next" onClick={() => void finish()}>Concluir <Check size={16} /></button>}
      </div>
    </div>
  </div>
}
