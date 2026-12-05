import { useRef, useState } from 'react'
import { requestDriveToken } from './driveConsent.js'
import { checkDriveAccess } from './driveBackup.js'
import { restoreDummyBackup, saveDummyBackup } from './driveQaRoundtrip.js'
import './pilot.css'

const appOrigin = 'https://polcord-git-feature-dms-privadas-backup-vanillaunicorn.vercel.app'

export default function DriveQaCheck() {
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [receipt, setReceipt] = useState('')
  const [reveal, setReveal] = useState(false)
  const [pasted, setPasted] = useState('')
  const [restored, setRestored] = useState([])
  const pending = useRef(false)
  const isAllowed = location.origin === appOrigin

  async function run(mode) {
    if (pending.current || !isAllowed) return
    pending.current = true
    setBusy(true)
    setNotice('Aguardando autorização do Google…')
    if (mode === 'restore') setRestored([])
    try {
      const accessToken = await requestDriveToken({ consentUrl: import.meta.env.VITE_PRIVATE_DRIVE_CONSENT_URL })
      const opts = { accessToken, signal: AbortSignal.timeout(25000) }
      if (mode === 'save') {
        setNotice('Cifrando e enviando somente as mensagens fictícias…')
        const code = await saveDummyBackup(opts)
        setReceipt(code)
        setReveal(false)
        setNotice('Backup fictício cifrado salvo no Google Drive.')
      } else if (mode === 'restore') {
        const data = await restoreDummyBackup({ ...opts, receipt:pasted })
        setRestored(data)
        setPasted('')
        setNotice('Backup fictício restaurado. As duas mensagens conferem.')
      } else {
        await checkDriveAccess(opts)
        setNotice('Google Drive autorizado. Nenhum arquivo foi lido ou alterado.')
      }
    } catch (error) {
      setNotice(error.message || 'Não foi possível concluir o teste.')
    } finally {
      setBusy(false)
      pending.current = false
    }
  }

  async function copy() {
    try { await navigator.clipboard.writeText(receipt); setNotice('Código copiado. Guarde-o para testar no outro aparelho.') }
    catch { setReveal(true); setNotice('A cópia automática não funcionou. Selecione o código e copie manualmente.') }
  }

  return <main className="vx-pilot">
    <h1>Vision X · Backup de teste</h1>
    <p>Este teste só usa duas mensagens inventadas. O Vision X não abre o histórico da sua conta e não toca nos seus arquivos pessoais.</p>
    {!isAllowed ? <a href={appOrigin + '/backup-drive-qa'}>Abrir o endereço autorizado do Preview</a> : <>
      <button type="button" disabled={busy} onClick={() => void run('verify')}>Testar só a autorização</button>
      <section>
        <h2>1. Criar no primeiro aparelho</h2>
        <p>Isso salva um arquivo fictício cifrado na pasta do Vision X no Drive.</p>
        <button type="button" disabled={busy || !!receipt} onClick={() => void run('save')}>Salvar backup fictício</button>
        {receipt && <>
          <p>O código inclui a chave deste backup de teste. Copie antes de fechar e transfira para o outro aparelho por um meio privado.</p>
          <div className="vx-pilot-row">
            <button type="button" onClick={() => void copy()}>Copiar código de teste</button>
            <button type="button" onClick={() => setReveal(value => !value)}>{reveal ? 'Ocultar código' : 'Mostrar código'}</button>
          </div>
          {reveal && <textarea readOnly value={receipt} aria-label="Seu código de backup de teste" spellCheck={false} />}
        </>}
      </section>
      <section>
        <h2>2. Restaurar no outro aparelho</h2>
        <p>Abra este mesmo link no outro aparelho e selecione a mesma conta Google.</p>
        <form className="vx-pilot-row" onSubmit={event => { event.preventDefault(); void run('restore') }}>
          <input type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label="Código do backup de teste" placeholder="Cole o código que começa com VXQA1" value={pasted} onChange={event => setPasted(event.target.value)} maxLength={300} />
          <button type="submit" disabled={busy || !pasted.trim()}>Restaurar backup fictício</button>
        </form>
        {!!restored.length && <div className="vx-pilot-chat">{restored.map(item => <article key={item.label}><small>{item.label}</small><p>{item.text}</p></article>)}</div>}
      </section>
    </>}
    {notice && <p role="status">{notice}</p>}
  </main>
}
