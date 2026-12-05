import { useEffect, useMemo, useRef, useState } from 'react'
import { BACKUP_MAX_SIZE, generateBackupRecoveryKey, openBackup, sealBackup } from './backup.js'
import { listDriveBackups, restoreDriveBackup, uploadDriveBackup } from './driveBackup.js'
import { requestDriveToken } from './driveConsent.js'
import { createPrivateHistory } from './history.js'
import './pilot.css'

const qaConsentUrl = import.meta.env.VITE_PRIVATE_DRIVE_CONSENT_URL
const validKey = value => /^(?:[a-f0-9]{8}-){7}[a-f0-9]{8}$/i.test(value.trim())

export function useBackupHistory(accountId, indexedDB) {
  return useMemo(() => createPrivateHistory({ accountId, indexedDB }), [accountId,indexedDB])
}

export default function BackupSettings({ accountId, history, onRestored, consentUrl = qaConsentUrl, description, betaArchive = false }) {
  const [key,setKey] = useState('')
  const [showKey,setShowKey] = useState(false)
  const [status,setStatus] = useState('')
  const [connected,setConnected] = useState(false)
  const [busy,setBusy] = useState(false)
  const [backups,setBackups] = useState([])
  const [page,setPage] = useState(null)
  const [listed,setListed] = useState(false)
  const token = useRef('')
  const active = useRef(null)
  const mounted = useRef(false)
  const input = useRef(null)
  const keyOk = validKey(key)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      active.current?.abort()
      token.current = ''
    }
  },[])

  function disconnect(message = 'Drive desconectado nesta sessão. Os backups continuam no Google Drive.') {
    token.current = ''
    setConnected(false)
    setBackups([])
    setPage(null)
    setListed(false)
    setStatus(message)
  }
  async function run(label, task) {
    if (active.current || !mounted.current) return
    const operation = new AbortController()
    active.current = operation
    setBusy(true)
    setStatus(label)
    try { await task(operation.signal) }
    catch (error) {
      if (!mounted.current || operation.signal.aborted) return
      if (error?.code === 'DRIVE_AUTH') disconnect(error.message)
      else setStatus(error?.message || 'Não foi possível concluir a operação.')
    } finally {
      if (active.current === operation) active.current = null
      if (mounted.current) setBusy(false)
    }
  }
  async function getSnapshot(signal) {
    const payload = await history.exportSnapshot(signal)
    try {
      if (JSON.parse(new TextDecoder().decode(payload)).messages.length === 0) throw new Error('Não há mensagens privadas neste aparelho para salvar.')
      return payload
    } catch (error) { payload.fill(0); throw error }
  }
  async function merge(snapshot, signal) {
    try {
      signal.throwIfAborted()
      await history.mergeSnapshot(snapshot)
    } finally { snapshot.fill(0) }
    if (mounted.current && !signal.aborted) {
      await onRestored?.()
      setStatus('Histórico restaurado neste aparelho. As conversas existentes foram preservadas.')
    }
  }
  async function connect(signal) {
    const accessToken = await requestDriveToken({ consentUrl, signal })
    signal.throwIfAborted()
    token.current = accessToken
    setConnected(true)
    setStatus('Google Drive autorizado para esta sessão.')
  }
  async function list(signal, nextPage) {
    await history.authorize?.()
    signal.throwIfAborted()
    const result = await listDriveBackups({ accessToken:token.current,accountId,pageToken:nextPage,signal:AbortSignal.any([signal,AbortSignal.timeout(25000)]) })
    signal.throwIfAborted()
    setBackups(current => nextPage ? [...new Map([...current, ...(result.files || [])].map(file => [file.id,file])).values()] : result.files || [])
    setPage(result.nextPageToken || null)
    setListed(true)
    setStatus(result.files?.length ? 'Escolha qual backup restaurar.' : 'Nenhum backup encontrado nesta conta do Drive.')
  }
  async function saveDrive(signal) {
    const payload = await getSnapshot(signal)
    try {
      signal.throwIfAborted()
      await uploadDriveBackup({accountId,payload,recoveryKey:key,accessToken:token.current,signal:AbortSignal.any([signal,AbortSignal.timeout(45000)])})
    } finally { payload.fill(0) }
    signal.throwIfAborted()
    setBackups([])
    setPage(null)
    setListed(false)
    setStatus('Backup cifrado salvo no Google Drive. A cópia anterior não foi apagada.')
  }
  async function saveFile(signal) {
    const payload = await getSnapshot(signal)
    try {
      const encrypted = await sealBackup({accountId,payload,recoveryKey:key})
      signal.throwIfAborted()
      const url = URL.createObjectURL(new Blob([encrypted],{type:'application/octet-stream'}))
      const link = document.createElement('a')
      link.href = url
      link.download = 'vision-x-backup-cifrado.vxb'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url),30_000)
      setStatus('Arquivo cifrado gerado. Guarde a chave separadamente.')
    } finally { payload.fill(0) }
  }
  function readFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !keyOk) return
    void run('Verificando o arquivo…',async signal => {
      await history.authorize?.()
      signal.throwIfAborted()
      if (file.size > BACKUP_MAX_SIZE) throw new Error('O arquivo é maior que o limite de 4 MiB.')
      const encrypted = new Uint8Array(await file.arrayBuffer())
      await merge(await openBackup({accountId,recoveryKey:key,encrypted}),signal)
    })
  }

  return <section className="vx-backup" aria-label="Backup de conversas privadas">
    <h2>{betaArchive ? 'Backup de conversas do beta' : 'Backup de conversas privadas'}</h2>
    <p>{description ?? 'Salva só o histórico privado deste aparelho. Conversas antigas do servidor não são copiadas nem apagadas. A chave e o conteúdo em texto não são enviados ao Google.'}</p>
    <p>Guarde a chave. Sem ela, o Vision X não consegue restaurar sua cópia.</p>
    <div className="vx-pilot-row">
      <input aria-label="Chave de recuperação do backup" type={showKey ? 'text' : 'password'} autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={100} value={key} disabled={busy} onChange={e=>setKey(e.target.value)} />
      <button disabled={busy || !key} type="button" onClick={()=>setShowKey(value=>!value)}>{showKey?'Ocultar chave':'Mostrar chave'}</button>
      <button disabled={busy} type="button" onClick={()=>{
        if (key && !window.confirm('Gerar nova chave? As cópias anteriores continuarão exigindo a chave antiga.')) return
        setKey(generateBackupRecoveryKey());setShowKey(false);setStatus('Chave gerada. Copie e guarde antes de sair.')
      }}>Gerar chave</button>
      <button disabled={busy || !keyOk} type="button" onClick={()=>void run('Copiando…',async()=>{
        try { await navigator.clipboard.writeText(key.trim()); setStatus('Chave copiada. Guarde-a num local seguro.') }
        catch { setStatus('Não foi possível copiar. Use Mostrar chave para copiar manualmente.') }
      })}>Copiar chave</button>
    </div>
    <h3>Google Drive</h3>
    {consentUrl ? <div className="vx-pilot-row">
      {!connected ? <button type="button" disabled={busy} onClick={()=>void run('Aguardando autorização do Google…',connect)}>Autorizar Google Drive</button> : <>
        <button type="button" disabled={busy || !keyOk} onClick={()=>void run('Cifrando e salvando no Drive…',saveDrive)}>Salvar no Google Drive</button>
        <button type="button" disabled={busy} onClick={()=>void run('Buscando backups…',signal=>list(signal,null))}>Listar backups</button>
        <button type="button" disabled={busy} onClick={()=>disconnect()}>Desconectar nesta sessão</button>
      </>}
    </div> : <p>Google Drive não está habilitado neste ambiente. Use um arquivo cifrado.</p>}
    {listed && backups.length > 0 && <ul className="vx-backup-files">
      {backups.map(item=><li key={item.id}><button type="button" disabled={busy || !keyOk} onClick={()=>void run('Restaurando do Google Drive…',async signal=>{
        await history.authorize?.()
        signal.throwIfAborted()
        await merge(await restoreDriveBackup({accountId,fileId:item.id,recoveryKey:key,accessToken:token.current,signal:AbortSignal.any([signal,AbortSignal.timeout(45000)])}),signal)
      })}>Restaurar backup de {new Date(item.createdTime).toLocaleString('pt-BR')}</button>{item.legacy && <small> Cópia anterior</small>}</li>)}
    </ul>}
    {page && <button type="button" disabled={busy} onClick={()=>void run('Buscando mais backups…',signal=>list(signal,page))}>Mostrar mais backups</button>}
    <h3>Arquivo cifrado</h3>
    <div className="vx-pilot-row">
      <button type="button" disabled={busy || !keyOk} onClick={()=>void run('Preparando o arquivo…',saveFile)}>Baixar backup cifrado</button>
      <button type="button" disabled={busy || !keyOk} onClick={()=>input.current?.click()}>Restaurar de um arquivo</button>
      <input ref={input} type="file" accept=".vxb,application/octet-stream" hidden onChange={readFile}/>
    </div>
    {status && <p role="status">{status}</p>}
  </section>
}



