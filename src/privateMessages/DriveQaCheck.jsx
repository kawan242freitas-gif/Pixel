import { useRef, useState } from 'react'
import { requestDriveToken } from './driveConsent.js'
import { checkDriveAccess } from './driveBackup.js'
import './pilot.css'

const appOrigin = 'https://polcord-git-feature-dms-privadas-backup-vanillaunicorn.vercel.app'

export default function DriveQaCheck() {
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const isAllowed = location.origin === appOrigin
  async function verify() {
    if (pending.current || !isAllowed) return
    pending.current = true
    setBusy(true)
    setNotice('Aguardando autorização do Google…')
    try {
      const accessToken = await requestDriveToken({ consentUrl: import.meta.env.VITE_PRIVATE_DRIVE_CONSENT_URL })
      await checkDriveAccess({ accessToken, signal: AbortSignal.timeout(15000) })
      setNotice('Google Drive autorizado. Nenhum arquivo foi lido ou alterado.')
    } catch (error) {
      setNotice(error.message || 'Não foi possível verificar a autorização.')
    } finally {
      setBusy(false)
      pending.current = false
    }
  }
  return <main className="vx-pilot">
    <h1>Vision X · Teste do Google Drive</h1>
    <p>Este teste só confirma o acesso à pasta reservada do Vision X. Não envia conversas, não lê arquivos e não cria backups.</p>
    {isAllowed
      ? <button type="button" disabled={busy} onClick={() => void verify()}>Testar autorização do Google Drive</button>
      : <a href={appOrigin + '/backup-drive-qa'}>Abrir o endereço autorizado do Preview</a>}
    {notice && <p role="status">{notice}</p>}
  </main>
}
