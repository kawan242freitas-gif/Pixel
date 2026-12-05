import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { Smartphone, X } from 'lucide-react'
import { supabase } from './supabase.js'
import { openPhoneCamera, pairFromHash, phoneCameraLink } from './phoneCamera.js'
import './phone-camera.css'

const statusText = { opening: 'Preparando o link…', waiting: 'Aguardando o celular…', connecting: 'Conectando…', connected: 'Conexão estabelecida' }

export function DesktopPhoneCamera({ client, call, userId }) {
  const [panel, setPanel] = useState(false)
  const [invite, setInvite] = useState('')
  const [qr, setQr] = useState('')
  const [status, setStatus] = useState('')
  const [found, setFound] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const link = useRef(null)
  const camera = useRef(null)
  const callRef = useRef(call)
  callRef.current = call

  useEffect(() => () => {
    const current = link.current
    link.current = null
    current?.close()
    if (camera.current) void callRef.current.detachPhoneCamera(camera.current).catch(() => {})
    camera.current = null
  }, [userId, call.channelId])

  function close() {
    link.current?.close()
    setPanel(false)
  }
  async function start() {
    setPanel(true); setInvite(''); setQr(''); setFound(false); setCopied(false); setError(''); setStatus('opening')
    link.current?.close()
    setError('')
    let connection
    try {
      if (callRef.current.screenStream || callRef.current.cameraStream) throw new Error('Desligue a câmera ou a transmissão atual antes de usar o celular.')
      const pairId = crypto.randomUUID()
      const url = phoneCameraLink(location.origin, pairId)
      connection = openPhoneCamera({
        client, userId, pairId, role: 'desktop',
        onPhone: () => { if (link.current === connection) setFound(true) },
        onTrack: track => {
          if (link.current !== connection || camera.current) return
          camera.current = track
          void callRef.current.attachPhoneCamera(track, () => connection.close()).then(attached => {
            if (!attached && link.current === connection) connection.close()
          }).catch(() => connection.close())
        },
        onStatus: (next, message) => {
          if (link.current !== connection) return
          setStatus(next)
          if (next === 'closed') {
            link.current = null
            setInvite(''); setQr(''); setFound(false)
            if (camera.current) void callRef.current.detachPhoneCamera(camera.current).catch(() => {})
            camera.current = null
            if (message) setError(message)
          }
        },
      })
      link.current = connection
      await connection.ready
      if (link.current !== connection) return
      setInvite(url); setStatus('waiting')
      try {
        const data = await QRCode.toDataURL(url, { margin: 2, width: 208, errorCorrectionLevel: 'M' })
        if (link.current === connection) setQr(data)
      } catch { /* O link copiável continua disponível. */ }
    } catch (e) {
      connection?.close()
      setStatus('closed'); setError(e.message || 'A câmera do celular não está disponível neste navegador.')
    }
  }
  return <div className="pc-phone-camera">
    <button type="button" className="pc-phone-camera-trigger" title="Usar câmera do celular" aria-label="Usar câmera do celular" onClick={() => panel ? close() : void start()}><Smartphone size={19} /></button>
    {panel && <section className="pc-phone-camera-panel" role="dialog" aria-label="Câmera do celular">
      <header><strong>Câmera do celular</strong><button type="button" onClick={close} aria-label="Fechar e desconectar"><X size={18} /></button></header>
      <p>Abra a câmera do celular, escaneie o QR e use a mesma conta do Vision X. Mantenha os dois aparelhos no mesmo Wi-Fi.</p>
      {qr && status === 'waiting' && <img width="208" height="208" alt="QR Code para parear a câmera do celular" src={qr} />}
      <p role="status">{error || statusText[status]}</p>
      {invite && status === 'waiting' && <button type="button" onClick={() => void navigator.clipboard.writeText(invite).then(() => setCopied(true)).catch(() => setError('Não foi possível copiar. Use o QR Code.'))}>{copied ? 'Link copiado' : 'Copiar link'}</button>}
      {found && status === 'waiting' && <button type="button" className="primary-button" onClick={() => void link.current?.accept()}>Aceitar câmera do celular</button>}
      {status === 'closed' && <button type="button" onClick={() => void start()}>Gerar novo pareamento</button>}
      {['connecting', 'connected'].includes(status) && <button type="button" onClick={close}>Desconectar câmera</button>}
    </section>}
  </div>
}

export default function MobilePhoneCamera() {
  const pairId = pairFromHash(location.hash)
  const [session, setSession] = useState(undefined)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [facing, setFacing] = useState('user')
  const connection = useRef(null)
  const stream = useRef(null)
  const preview = useRef(null)
  const sessionRef = useRef(null)
  const sequence = useRef(0)
  const [locked, setLocked] = useState(false)
  const stopCapture = () => {
    sequence.current += 1
    stream.current?.getTracks().forEach(track => track.stop())
    stream.current = null
    if (preview.current) preview.current.srcObject = null
  }
  const stop = () => {
    const previous = connection.current
    connection.current = null
    previous?.close()
    stopCapture()
  }
  useEffect(() => {
    if (!supabase) { setSession(null); return }
    let active = true
    function sync(next) {
      if (!active) return
      if (sessionRef.current?.user?.id !== next?.user?.id) { stop(); setLocked(false); setStatus(''); setError('') }
      sessionRef.current = next
      setSession(next)
    }
    void supabase.auth.getSession().then(({ data }) => sync(data.session)).catch(() => sync(null))
    const { data } = supabase.auth.onAuthStateChange((_event, next) => sync(next))
    // Stop local capture whenever the sender page goes away.
    window.addEventListener('pagehide', stop)
    return () => {
      active = false
      window.removeEventListener('pagehide', stop)
      data.subscription.unsubscribe()
      stop()
    }
  }, [])
  async function start() {
    const owner = sessionRef.current?.user?.id
    if (!pairId || !owner || locked) return
    const attempt = ++sequence.current
    setLocked(true); setError(''); setStatus('opening')
    let current
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Abra este link em um navegador com suporte à câmera e HTTPS.')
      const source = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 24, max: 30 } } })
      if (sequence.current !== attempt || sessionRef.current?.user?.id !== owner) { source.getTracks().forEach(track => track.stop()); return }
      stream.current = source
      if (preview.current) preview.current.srcObject = source
      const track = source.getVideoTracks()[0]
      if (!track) throw new Error('Nenhuma câmera foi encontrada no celular.')
      current = openPhoneCamera({
        client: supabase, userId: owner, pairId, role: 'phone', videoTrack: track,
        onStatus: (next, message) => {
          if (connection.current !== current) return
          setStatus(next)
          if (next === 'closed') {
            connection.current = null
            stopCapture()
            setLocked(false)
            setError(message)
          }
        },
      })
      connection.current = current
      track.onended = () => {
        if (connection.current !== current) return
        stop(); setStatus(''); setLocked(false); setError('A câmera do celular foi desligada.')
      }
      await current.ready
      if (connection.current === current) setStatus(previous => previous === 'opening' ? 'waiting' : previous)
    } catch (e) {
      if (attempt !== sequence.current) return
      stop(); setStatus(''); setLocked(false)
      setError(e.name === 'NotAllowedError' ? 'Permita o uso da câmera neste navegador e tente novamente.' : e.message || 'Não foi possível iniciar a câmera.')
    }
  }
  return <main className="pc-phone-camera-page"><section>
    <Smartphone size={27} /><h1>Câmera do celular</h1>
    <p>Só o vídeo segue para o Vision X. O microfone não será ligado. Mantenha esta tela aberta e os aparelhos no mesmo Wi-Fi.</p>
    {!pairId ? <p>Escaneie um QR Code novo, gerado dentro da chamada no PC.</p>
    : session === undefined ? <p>Carregando a conta…</p>
    : !session ? <p>Entre na mesma conta no <a href="/" target="_blank" rel="noreferrer">Vision X</a> e volte a esta tela.</p>
    : <>
      <video ref={preview} autoPlay playsInline muted aria-label="Prévia da câmera no celular" hidden={!locked} />
      {!locked && <label>Câmera <select value={facing} onChange={e => setFacing(e.target.value)}><option value="user">Frontal</option><option value="environment">Traseira</option></select></label>}
      <p role="status">{error || (status === 'waiting' ? 'Confirme a câmera no PC.' : statusText[status])}</p>
      <button type="button" className="primary-button" onClick={() => { if (locked) { stop(); setStatus(''); setError(''); setLocked(false) } else void start() }}>{locked ? 'Desligar câmera' : 'Ligar câmera'}</button>
    </>}
  </section></main>
}
