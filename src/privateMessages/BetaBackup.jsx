import { useEffect, useMemo, useState } from 'react'
import BackupSettings from './BackupSettings.jsx'
import { createBetaArchive } from './betaArchive.js'

export default function BetaBackup({ accountId, client, startAt, consentUrl }) {
  const history = useMemo(() => createBetaArchive({ accountId, client, startAt }), [accountId, client, startAt])
  const [rows, setRows] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [visible, setVisible] = useState(50)
  useEffect(() => {
    let active = true
    history.list().then(data => { if (active) setRows(data) })
      .catch(() => { if (active) setError('Não foi possível abrir o arquivo local com esta conta.') })
      .finally(() => { if (active) setLoaded(true) })
    return () => { active = false }
  }, [history])
  return <>
    {loaded && !error && <BackupSettings accountId={accountId} history={history} consentUrl={consentUrl || null} betaArchive
      description="Cópia manual de até 250 DMs e 250 mensagens de texto de canais recentes acessíveis à sua conta, a partir do início do beta de backup. Não inclui anexos. A restauração abre um arquivo neste aparelho, sem alterar conversas no servidor."
      onRestored={async () => { setRows(await history.list()); setError('') }} />}
    <details className="vx-backup">
      <summary>Arquivo restaurado neste aparelho ({rows.length})</summary>
      {error && <p role="status">{error}</p>}
      {loaded && !error && !rows.length && <p>Nenhuma conversa restaurada.</p>}
      <ul>{rows.slice().reverse().slice(0, visible).map(row => <li key={row.id}>
        <small>{row.kind === 'channel' ? 'Canal' : 'DM'} · {new Date(row.sentAt).toLocaleString('pt-BR')}</small>
        <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{row.text}</p>
      </li>)}</ul>
      {visible < rows.length && <button type="button" onClick={() => setVisible(n => n + 50)}>Mostrar mais</button>}
    </details>
  </>
}



