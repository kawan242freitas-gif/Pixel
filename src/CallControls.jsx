import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, HeadphoneOff, Headphones, Mic, MicOff, MonitorUp, Video } from 'lucide-react'
import { readSettings } from './settingsState.js'
import { updateSetting } from './SettingsPanel.jsx'
import './glass-tabs.css'
import './call-controls.css'

function deviceLabel(device, index, fallback) {
  return device.label || `${fallback} ${index + 1}`
}

function PanelHead({ icon, title, live }) {
  return <div className="cc-head"><span className="cc-head-icon">{icon}</span><span><b>{title}</b><small>{live ? 'Em uso nesta chamada' : 'Ajustes da chamada'}</small></span>{live && <i className="cc-live" />}</div>
}

function Row({ label, hint, children }) {
  return <label className="cc-row"><span>{label}{hint && <small>{hint}</small>}</span>{children}</label>
}

function Toggle({ label, checked, onChange }) {
  return <label className="cc-toggle"><span>{label}</span><input type="checkbox" checked={!!checked} onChange={(event) => onChange(event.target.checked)} /><i /></label>
}

function MicPanel({ onNotice, onPushToTalkChange }) {
  const [settings, setSettings] = useState(readSettings)
  const [devices, setDevices] = useState([])
  const [testing, setTesting] = useState(false)
  const [level, setLevel] = useState(0)
  const testRef = useRef({})

  useEffect(() => {
    let active = true
    navigator.mediaDevices?.enumerateDevices?.().then((list) => { if (active) setDevices(list.filter((device) => device.kind === 'audioinput')) }).catch(() => {})
    return () => { active = false }
  }, [])
  useEffect(() => () => {
    const current = testRef.current
    if (current.frame) cancelAnimationFrame(current.frame)
    current.stream?.getTracks().forEach((track) => track.stop())
    current.source?.disconnect()
    if (current.context) void current.context.close().catch(() => {})
    testRef.current = {}
  }, [])

  function change(key, value) {
    updateSetting(key, value)
    setSettings((current) => ({ ...current, [key]: value }))
  }
  function stopTest() {
    const current = testRef.current
    if (current.frame) cancelAnimationFrame(current.frame)
    current.stream?.getTracks().forEach((track) => track.stop())
    current.source?.disconnect()
    if (current.context) void current.context.close().catch(() => {})
    testRef.current = {}
    setTesting(false)
    setLevel(0)
  }
  async function toggleTest() {
    if (testing) return stopTest()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: {
        deviceId: settings.microphoneId ? { ideal: settings.microphoneId } : undefined,
        echoCancellation: settings.echoCancellation,
        noiseSuppression: false,
        autoGainControl: settings.autoGain,
      } })
      const context = new AudioContext()
      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 512
      source.connect(analyser)
      const samples = new Uint8Array(analyser.fftSize)
      testRef.current = { stream, context, source, analyser }
      setTesting(true)
      const read = () => {
        analyser.getByteTimeDomainData(samples)
        let sum = 0
        for (const sample of samples) sum += ((sample - 128) / 128) ** 2
        setLevel(Math.min(100, Math.round(Math.sqrt(sum / samples.length) * 400)))
        testRef.current.frame = requestAnimationFrame(read)
      }
      read()
      const list = await navigator.mediaDevices.enumerateDevices()
      setDevices(list.filter((device) => device.kind === 'audioinput'))
    } catch (error) {
      onNotice(error.name === 'NotAllowedError' ? 'Permita o acesso ao microfone para testá-lo.' : error.message)
    }
  }

  return <>
    <PanelHead icon={<Mic size={15} />} title="Microfone" live />
    <Row label="Dispositivo de entrada" hint="Vale na próxima conexão.">
      <select value={settings.microphoneId || ''} onChange={(event) => change('microphoneId', event.target.value)}>
        <option value="">Padrão do sistema</option>
        {devices.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{deviceLabel(device, index, 'Microfone')}</option>)}
      </select>
    </Row>
    <Row label="Volume do microfone" hint={`${settings.microphoneGain ?? 100}%`}>
      <input type="range" min="0" max="200" value={settings.microphoneGain ?? 100} onChange={(event) => change('microphoneGain', Number(event.target.value))} />
    </Row>
    <div className="cc-test"><button type="button" onClick={() => void toggleTest()}>{testing ? 'Parar teste' : 'Testar microfone'}</button><span className="cc-meter"><i style={{ width: `${level}%` }} /></span></div>
    <div className="cc-toggles">
      <Toggle label="Tratamento de voz" checked={settings.autoGain} onChange={(value) => change('autoGain', value)} />
      <Toggle label="Cancelamento de eco" checked={settings.echoCancellation} onChange={(value) => change('echoCancellation', value)} />
      <Toggle label="RNNoise" checked={settings.noiseSuppression} onChange={(value) => change('noiseSuppression', value)} />
      <Toggle label="Apertar para falar (Espaço)" checked={settings.pushToTalk} onChange={(value) => { change('pushToTalk', value); onPushToTalkChange?.(value) }} />
    </div>
  </>
}

function AudioPanel({ onNotice }) {
  const [settings, setSettings] = useState(readSettings)
  const [devices, setDevices] = useState([])
  useEffect(() => {
    let active = true
    navigator.mediaDevices?.enumerateDevices?.().then((list) => { if (active) setDevices(list.filter((device) => device.kind === 'audiooutput')) }).catch(() => {})
    return () => { active = false }
  }, [])
  function change(key, value) {
    updateSetting(key, value)
    setSettings((current) => ({ ...current, [key]: value }))
  }
  async function testOutput() {
    try {
      const context = new AudioContext()
      const oscillator = context.createOscillator()
      const destination = context.createMediaStreamDestination()
      oscillator.connect(destination)
      oscillator.frequency.value = 660
      const audio = new Audio()
      audio.srcObject = destination.stream
      if (audio.setSinkId && settings.speakerId) await audio.setSinkId(settings.speakerId)
      oscillator.start()
      await audio.play()
      window.setTimeout(() => { oscillator.stop(); void context.close(); audio.pause(); audio.srcObject = null }, 700)
    } catch (error) { onNotice(error.message) }
  }
  return <>
    <PanelHead icon={<Headphones size={15} />} title="Áudio" live />
    <Row label="Saída de áudio">
      <select value={settings.speakerId || ''} onChange={(event) => change('speakerId', event.target.value)}>
        <option value="">Padrão do sistema</option>
        {devices.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{deviceLabel(device, index, 'Saída')}</option>)}
      </select>
    </Row>
    <Row label="Volume dos sons" hint={`${settings.soundVolume ?? 60}%`}>
      <input type="range" min="0" max="100" value={settings.soundVolume ?? 60} onChange={(event) => change('soundVolume', Number(event.target.value))} />
    </Row>
    <div className="cc-test"><button type="button" onClick={() => void testOutput()}>Testar saída</button><span className="cc-hint">Toca um tom curto no dispositivo escolhido.</span></div>
    <div className="cc-toggles"><Toggle label="Sons do aplicativo" checked={settings.sounds} onChange={(value) => change('sounds', value)} /></div>
  </>
}

function ScreenPanel({ screenStream, onNotice, onStop }) {
  const track = screenStream?.getVideoTracks()[0]
  const current = track?.getSettings?.() || {}
  const initial = readSettings()
  const [resolution, setResolution] = useState(() => String(Math.round(current.height || initial.screenResolution || 720)) === '1080' ? '1080' : '720')
  const [fps, setFps] = useState(() => Number(current.frameRate) >= 50 ? 60 : 30)
  const [optimize, setOptimize] = useState(() => track?.contentHint === 'detail' ? 'detail' : 'motion')
  const [audio, setAudio] = useState(() => !!screenStream?.getAudioTracks().length)

  async function applyVideo(next) {
    const height = Number(next.resolution ?? resolution)
    const frameRate = Number(next.fps ?? fps)
    const hint = next.optimize ?? optimize
    if (next.resolution) setResolution(next.resolution)
    if (next.fps) setFps(next.fps)
    if (next.optimize) setOptimize(next.optimize)
    updateSetting('screenResolution', String(height))
    updateSetting('screenFps', frameRate)
    updateSetting('screenOptimize', hint)
    const video = screenStream?.getVideoTracks()[0]
    if (!video) return
    try { await video.applyConstraints({ frameRate: { ideal: frameRate }, height: { ideal: height } }) }
    catch { onNotice('Este dispositivo não aceitou todas as configurações.') }
    if ('contentHint' in video) video.contentHint = hint === 'detail' ? 'detail' : 'motion'
  }
  function toggleAudio() {
    const next = !audio
    setAudio(next)
    updateSetting('shareScreenAudio', next)
    if (!next) screenStream?.getAudioTracks().forEach((item) => item.stop())
    else onNotice('Para incluir o áudio, inicie uma nova transmissão.')
  }
  return <>
    <PanelHead icon={<MonitorUp size={15} />} title="Transmissão de tela" live />
    <div className="cc-seg-row"><span>Qualidade</span><div className="cc-seg">{['720', '1080'].map((value) => <button type="button" key={value} className={resolution === value ? 'on' : ''} onClick={() => void applyVideo({ resolution: value })}>{value}p</button>)}</div></div>
    <div className="cc-seg-row"><span>Quadros por segundo</span><div className="cc-seg">{[30, 60].map((value) => <button type="button" key={value} className={fps === value ? 'on' : ''} onClick={() => void applyVideo({ fps: value })}>{value} fps</button>)}</div></div>
    <div className="cc-seg-row"><span>Otimizar para</span><div className="cc-seg"><button type="button" className={optimize === 'motion' ? 'on' : ''} onClick={() => void applyVideo({ optimize: 'motion' })}>Jogos/vídeo</button><button type="button" className={optimize === 'detail' ? 'on' : ''} onClick={() => void applyVideo({ optimize: 'detail' })}>Texto e código</button></div></div>
    <div className="cc-toggles"><Toggle label="Compartilhar áudio da tela" checked={audio} onChange={toggleAudio} /></div>
    <button type="button" className="cc-stop" onClick={onStop}>Parar transmissão</button>
  </>
}

export default function CallControls({ call, onChange, onNotice }) {
  const rootRef = useRef(null)
  const [openMenu, setOpenMenu] = useState(null)
  const [pushToTalk, setPushToTalk] = useState(() => !!readSettings().pushToTalk)
  const callRef = useRef(call)
  callRef.current = call
  const [indicator, setIndicator] = useState({ x: 0, width: 0, ready: false })
  const muted = !!call.muted || !!call.serverMuted
  const deafened = !!call.deafened
  const screenOn = !!call.screenStream

  useEffect(() => {
    const sync = (event) => setPushToTalk(!!event.detail?.pushToTalk)
    window.addEventListener('polcord-settings-change', sync)
    return () => window.removeEventListener('polcord-settings-change', sync)
  }, [])

  useEffect(() => {
    if (!pushToTalk) return undefined
    let releasedByPtt = false
    const ignoredTarget = (target) => target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target?.isContentEditable
    const onKeyDown = (event) => {
      const currentCall = callRef.current
      if (event.code !== 'Space' || event.repeat || ignoredTarget(event.target) || !currentCall.joined || currentCall.serverMuted || !currentCall.muted) return
      event.preventDefault()
      currentCall.toggleMute()
      releasedByPtt = true
    }
    const onKeyUp = (event) => {
      if (event.code !== 'Space' || !releasedByPtt) return
      event.preventDefault()
      releasedByPtt = false
      if (!callRef.current.muted) callRef.current.toggleMute()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp) }
  }, [pushToTalk, call.joined, call.serverMuted])

  useEffect(() => {
    if (!openMenu) return undefined
    const close = (event) => { if (!rootRef.current?.contains(event.target)) setOpenMenu(null) }
    const escape = (event) => { if (event.key === 'Escape') setOpenMenu(null) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape) }
  }, [openMenu])

  useLayoutEffect(() => {
    const root = rootRef.current
    const active = root?.querySelector('[data-state="active"]')
    if (!root || !active) { setIndicator((current) => ({ ...current, ready: false })); return }
    const box = root.getBoundingClientRect()
    const target = active.getBoundingClientRect()
    setIndicator({ x: target.left - box.left, width: target.width, ready: true })
  }, [muted, deafened, screenOn, call.cameraStream])

  const items = [
    { value: 'mute', title: call.serverMuted ? 'Microfone silenciado pela moderação' : muted ? 'Ativar microfone' : 'Desativar microfone', icon: muted ? <MicOff /> : <Mic />, tone: muted ? 'off' : '', disabled: call.serverMuted, menuActive: true, menu: <MicPanel onNotice={onNotice} onPushToTalkChange={(value) => { setPushToTalk(value); if (value && call.joined && !call.serverMuted && !call.muted) call.toggleMute() }} /> },
    { value: 'deafen', title: deafened ? 'Ativar áudio' : 'Desativar áudio', icon: deafened ? <HeadphoneOff /> : <Headphones />, tone: deafened ? 'off' : '', menuActive: !deafened, menu: <AudioPanel onNotice={onNotice} /> },
    { value: 'camera', title: call.cameraStream ? 'Desligar câmera' : 'Ligar câmera', icon: <Video />, tone: call.cameraStream ? 'on' : '' },
    { value: 'screen', title: screenOn ? 'Parar transmissão' : 'Transmitir tela', icon: <MonitorUp />, tone: screenOn ? 'on' : '', menuActive: screenOn, menu: <ScreenPanel screenStream={call.screenStream} onNotice={onNotice} onStop={() => { setOpenMenu(null); onChange?.('screen') }} /> },
  ]

  return <div className="gc-tabs cc-tabs" ref={rootRef} role="tablist" aria-label="Controles da chamada">
    <span className="gc-tabs-indicator" aria-hidden="true" style={{ transform: `translateX(${indicator.x}px)`, width: indicator.width, opacity: indicator.ready ? 1 : 0 }} />
    {items.map((item) => <span className="cc-slot" key={item.value}>
      <button type="button" role="tab" aria-selected={(item.value === 'mute' && muted) || (item.value === 'deafen' && deafened) || (item.value === 'camera' && !!call.cameraStream) || (item.value === 'screen' && screenOn)} aria-label={item.title} title={item.title} disabled={item.disabled} data-state={item.value === 'screen' && screenOn || item.value === 'mute' && muted || item.value === 'deafen' && deafened || item.value === 'camera' && !!call.cameraStream ? 'active' : 'inactive'} className={`gc-tabs-trigger ${item.tone ? `tone-${item.tone}` : ''}`} onClick={() => { setOpenMenu(null); onChange?.(item.value) }}>{item.icon}</button>
      {item.menuActive && <>
        <button type="button" className="cc-caret" aria-label={`Abrir opções: ${item.title}`} title="Opções" aria-expanded={openMenu === item.value} onClick={() => setOpenMenu((current) => current === item.value ? null : item.value)}><ChevronDown size={12} /></button>
        {openMenu === item.value && <div className="cc-pop" role="dialog" aria-label={`Opções de ${item.title}`} onClick={(event) => event.stopPropagation()}><span className="cc-arrow" />{item.menu}</div>}
      </>}
    </span>)}
  </div>
}
