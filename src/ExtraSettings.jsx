import { useEffect, useRef, useState } from 'react'

const eventSounds = [
  ['message', 'Mensagem nova'], ['mention', 'Menção e DM'], ['join', 'Alguém entrou na call'],
  ['leave', 'Alguém saiu da call'], ['mute', 'Silenciar / ativar microfone'],
  ['deafen', 'Ensurdecer / ouvir de novo'], ['pushToTalk', 'Apertar para falar'],
  ['screen', 'Transmissão começou / parou'], ['connection', 'Conexão caiu / voltou'],
  ['ring', 'Chamada recebida e chamando'], ['badge', 'Insígnia nova'],
]

function SwitchRow({ title, description, checked, onChange, onPreview }) {
  return <div className="pset-extra-row"><span>{onPreview && <button type="button" className="pset-sound-preview" onClick={onPreview} aria-label={`Ouvir ${title}`}>▶</button>}<strong>{title}</strong>{description && <small>{description}</small>}</span><label className="pset-switch"><input type="checkbox" checked={!!checked} onChange={(event) => onChange(event.target.checked)} /><i /></label></div>
}

export function NotificationDetails({ settings, change, playSound }) {
  return <div className="pset-narrow pset-extra-notifications">
    <SwitchRow title="Avisos dentro do app" description="Um cartão no canto da tela quando chega mensagem em outra conversa." checked={settings.inAppAlerts} onChange={(value) => change('inAppAlerts', value)} />
    <label className="pset-label">SONS</label><p className="pset-help">Desligue os sons que você não quer ouvir. O ▶ toca o som.</p>
    {eventSounds.map(([id, label]) => <SwitchRow key={id} title={label} checked={settings.eventSounds?.[id] !== false} onChange={(value) => change('eventSounds', { ...settings.eventSounds, [id]: value })} onPreview={() => playSound(settings.sound, settings.soundVolume)} />)}
  </div>
}

export function VoiceSettings({ settings, change, onNotice }) {
  const [devices, setDevices] = useState([])
  const [testing, setTesting] = useState(false)
  const [level, setLevel] = useState(0)
  const [cameraTesting, setCameraTesting] = useState(false)
  const [cameraStream, setCameraStream] = useState(null)
  const testRef = useRef({})
  const cameraRef = useRef(null)
  const cameraVideoRef = useRef(null)
  useEffect(() => {
    let active = true
    navigator.mediaDevices?.enumerateDevices?.().then((list) => { if (active) setDevices(list) }).catch(() => {})
    return () => { active = false }
  }, [])
  useEffect(() => () => stopTest(), [])
  useEffect(() => {
    if (!cameraVideoRef.current) return
    cameraVideoRef.current.srcObject = cameraStream
    if (cameraStream) void cameraVideoRef.current.play().catch(() => {})
  }, [cameraStream])
  useEffect(() => () => stopCameraTest(), [])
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
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: settings.microphoneId ? { ideal: settings.microphoneId } : undefined, echoCancellation: settings.echoCancellation, noiseSuppression: false, autoGainControl: settings.autoGain }, video: false })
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
      setDevices(list)
    } catch (error) { onNotice(error.name === 'NotAllowedError' ? 'Permita o acesso ao microfone para testá-lo.' : error.message) }
  }
  function stopCameraTest() {
    cameraRef.current?.getTracks().forEach((track) => track.stop())
    cameraRef.current = null
    setCameraStream(null)
    setCameraTesting(false)
  }
  async function toggleCameraTest() {
    if (cameraTesting) return stopCameraTest()
    if (!navigator.mediaDevices?.getUserMedia) return onNotice('A câmera não está disponível neste navegador.')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: settings.cameraId ? { deviceId: { exact: settings.cameraId } } : true, audio: false })
      cameraRef.current = stream
      setCameraStream(stream)
      setCameraTesting(true)
    } catch (error) {
      onNotice(error.name === 'NotAllowedError' ? 'Permita o acesso à câmera para testá-la.' : error.message)
    }
  }
  const inputs = devices.filter((device) => device.kind === 'audioinput')
  const outputs = devices.filter((device) => device.kind === 'audiooutput')
  const cameras = devices.filter((device) => device.kind === 'videoinput')
  return <><h2>Voz e vídeo</h2><div className="pset-narrow">
    <div className="pset-device-grid"><label>Microfone<select value={settings.microphoneId || ''} onChange={(event) => change('microphoneId', event.target.value)}><option value="">Padrão do sistema</option>{inputs.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Microfone ${index + 1}`}</option>)}</select></label><label>Saída de áudio<select value={settings.speakerId || ''} onChange={(event) => change('speakerId', event.target.value)}><option value="">Padrão do sistema</option>{outputs.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Saída ${index + 1}`}</option>)}</select></label><label>Câmera<select value={settings.cameraId || ''} onChange={(event) => change('cameraId', event.target.value)}><option value="">Padrão do sistema</option>{cameras.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Câmera ${index + 1}`}</option>)}</select></label></div>
    <div className="pset-mic-card"><div className="pset-mic-head"><span><strong>Volume do microfone</strong><small>O volume da sua voz durante a chamada.</small></span><b>{settings.microphoneGain ?? 100}%</b></div><input type="range" min="0" max="200" value={settings.microphoneGain ?? 100} onChange={(event) => change('microphoneGain', Number(event.target.value))} /><div className="pset-mic-test"><button type="button" className="pset-primary" onClick={toggleTest}>{testing ? 'Parar teste' : 'Testar microfone'}</button><span className="pset-meter"><i style={{ width: `${level}%` }} /></span></div><small>Trocar o dispositivo ou o processamento vale na próxima conexão.</small></div>
    <label className="pset-label">MODO DE ENTRADA</label><div className="pset-segment"><button type="button" className={!settings.pushToTalk ? 'active' : ''} aria-pressed={!settings.pushToTalk} onClick={() => change('pushToTalk', false)}>Detecção de voz</button><button type="button" className={settings.pushToTalk ? 'active' : ''} aria-pressed={!!settings.pushToTalk} onClick={() => change('pushToTalk', true)}>Apertar para falar</button></div><p className="pset-help">Mantenha Espaço pressionado durante a chamada para falar.</p>
    <label className="pset-label">PROCESSAMENTO DE VOZ</label><SwitchRow title="Tratamento de voz" description="Ajusta automaticamente o volume da voz." checked={settings.autoGain} onChange={(value) => change('autoGain', value)} /><SwitchRow title="Cancelamento de eco" description="Reduz o retorno do áudio dos alto-falantes no microfone." checked={settings.echoCancellation} onChange={(value) => change('echoCancellation', value)} /><SwitchRow title="RNNoise" description="Reduz sons de fundo captados pelo microfone usando processamento local." checked={settings.noiseSuppression} onChange={(value) => change('noiseSuppression', value)} />
    <label className="pset-label">CÂMERA</label><div className="pset-camera-card"><button type="button" className="pset-primary" disabled={!cameras.length && !cameraTesting} onClick={() => void toggleCameraTest()}>{cameraTesting ? 'Parar teste' : 'Testar câmera'}</button>{cameraTesting && <video ref={cameraVideoRef} autoPlay muted playsInline aria-label="Prévia da câmera" />}{!cameras.length && <small>Nenhuma câmera foi detectada.</small>}</div>
    <label className="pset-label">TRANSMISSÃO DE TELA</label><p className="pset-help">A qualidade e o áudio compartilhado dependem do navegador e da janela escolhida.</p><label className="pset-label">Resolução</label><div className="pset-segment">{[['720', '720p'], ['1080', '1080p']].map(([id, label]) => <button type="button" key={id} className={String(settings.screenResolution) === id ? 'active' : ''} onClick={() => change('screenResolution', id)}>{label}</button>)}</div><label className="pset-label">Quadros por segundo</label><div className="pset-segment">{[15, 30, 60].map((fps) => <button type="button" key={fps} className={settings.screenFps === fps ? 'active' : ''} onClick={() => change('screenFps', fps)}>{fps} FPS</button>)}</div><label className="pset-label">Otimizar para</label><div className="pset-segment">{[['motion', 'Movimento (jogos, vídeo)'], ['detail', 'Nitidez (texto, código)']].map(([id, label]) => <button type="button" key={id} className={settings.screenOptimize === id ? 'active' : ''} onClick={() => change('screenOptimize', id)}>{label}</button>)}</div><label className="pset-audio-share"><input type="checkbox" checked={!!settings.shareScreenAudio} onChange={(event) => change('shareScreenAudio', event.target.checked)} /> Transmitir o áudio da tela ou aba</label></div></>
}

export function ShortcutsSettings() {
  const shortcuts = [['Silenciar / ligar microfone', 'Ctrl + Shift + M'], ['Ensurdecer', 'Ctrl + Shift + D'], ['Abrir configurações', 'Ctrl + ,'], ['Enviar mensagem', 'Enter'], ['Nova linha', 'Shift + Enter'], ['Fechar janelas e cancelar edição', 'Esc']]
  return <><h2>Atalhos</h2><div className="pset-shortcuts">{shortcuts.map(([title, keys]) => <div key={title}><span>{title}</span><kbd>{keys}</kbd></div>)}</div></>
}
