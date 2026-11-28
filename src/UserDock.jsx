import { AudioLines, HeadphoneOff, Headphones, Mic, MicOff, Settings, TvMinimal, TvMinimalPlay, Video, VideoOff } from 'lucide-react'

function SignalBars({ quality }) {
  const level = quality === 'good' ? 4 : quality === 'medium' ? 2 : 1
  const label = quality === 'good' ? 'Sinal bom' : quality === 'medium' ? 'Sinal médio' : 'Sinal ruim'
  return <span className={`pc-signal-bars ${quality}`} role="img" aria-label={label} title={label}>{[1, 2, 3, 4].map((bar) => <i key={bar} className={bar <= level ? 'active' : ''} />)}</span>
}

function AudioLinesOffIcon({ size = 20 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 10v11" /><path d="M10 3v1.35" /><path d="M14 14v1" /><path d="M14 8v.35" /><path d="M18 5v7.35" /><path d="M2 10v3" /><path d="m2 2 20 20" /><path d="M22 10v3" /><path d="M6 6v11" /></svg>
}

function displayName(profile) { return profile?.display_name || profile?.username || 'Usuário' }
function displayStatus(profile) {
  const recado = profile?.custom_status && (!profile.custom_status_expires_at || new Date(profile.custom_status_expires_at).getTime() > Date.now()) ? profile.custom_status : ''
  if (recado) return `${profile?.custom_status_emoji || ''} ${recado}`.trim()
  if (profile?.status === 'idle') return 'Ausente'
  if (profile?.status === 'dnd') return 'Não perturbe'
  if (profile?.status === 'invisible') return 'Invisível'
  return 'Disponível'
}

export default function UserDock({ profile, avatar, call, channelName, onOpenCall, onOpenProfile, onOpenSettings, soundboardOpen, soundboardVolume, soundboardTriggerRef, onToggleSoundboard }) {
  return <div className="pc-user-dock">
    {call?.joined && <div className="voicebar pc-voicebar"><div className="voicebar-row"><div className="voicebar-info"><b className={`voicebar-status pc-signal-status ${call.quality}`}><SignalBars quality={call.quality} />Voz conectada</b><button type="button" className="pc-voicebar-channel" title="Voltar para a chamada" onClick={onOpenCall}>{channelName || 'Sala de voz'}</button></div><button className="pc-icon danger" title="Encerrar chamada" aria-label="Encerrar chamada" onClick={() => void call.leave()}><span className="pc-hangup-icon pc-hangup-icon-small" aria-hidden="true" /></button></div><div className="voicebar-controls"><button className={`ctl pc-voicebar-icon ${call.screenStream ? 'on' : ''}`} type="button" title={call.screenStream ? 'Parar compartilhamento de tela' : 'Compartilhar tela'} aria-label={call.screenStream ? 'Parar compartilhamento de tela' : 'Compartilhar tela'} aria-pressed={!!call.screenStream} onClick={call.toggleScreen}>{call.screenStream ? <TvMinimalPlay size={20} /> : <TvMinimal size={20} />}</button><button className={`ctl pc-voicebar-icon ${call.cameraStream ? 'on' : ''}`} type="button" title={call.cameraStream ? 'Desligar câmera' : 'Ligar câmera'} aria-label={call.cameraStream ? 'Desligar câmera' : 'Ligar câmera'} aria-pressed={!!call.cameraStream} onClick={call.toggleCamera}>{call.cameraStream ? <Video size={20} /> : <VideoOff size={20} />}</button><button ref={soundboardTriggerRef} className={`ctl pc-voicebar-icon ${soundboardOpen ? 'selected' : ''}`} type="button" title={soundboardVolume === 0 ? 'Sons desativados' : 'Sons do servidor'} aria-label={soundboardVolume === 0 ? 'Sons desativados' : 'Sons do servidor'} aria-expanded={soundboardOpen} onClick={(event) => { event.stopPropagation(); onToggleSoundboard?.() }}>{soundboardVolume === 0 ? <AudioLinesOffIcon size={20} /> : <AudioLines size={20} />}</button></div></div>}
    <div className="userpanel pc-userpanel"><button className="userpanel-me" onClick={(event) => { event.stopPropagation(); onOpenProfile?.() }}>{avatar}<span className="userpanel-names"><b>{displayName(profile)}</b><small>{displayStatus(profile)}</small></span></button><button className={`pc-icon ${call?.muted || call?.serverMuted ? 'pc-control-off' : ''}`} title={call?.serverMuted ? 'Microfone silenciado pela moderação' : call?.muted ? 'Ativar microfone' : 'Desativar microfone'} aria-pressed={!!(call?.muted || call?.serverMuted)} disabled={call?.serverMuted} onClick={call?.toggleMute}>{call?.muted || call?.serverMuted ? <MicOff size={18} /> : <Mic size={18} />}</button><button className={`pc-icon ${call?.deafened ? 'pc-control-off' : ''}`} title={call?.deafened ? 'Ativar áudio' : 'Desativar áudio'} aria-pressed={!!call?.deafened} onClick={call?.toggleDeafen}>{call?.deafened ? <HeadphoneOff size={18} /> : <Headphones size={18} />}</button><button className="pc-icon" title="Configurações" onClick={onOpenSettings}><Settings size={18} /></button></div>
  </div>
}
