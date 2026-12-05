import { useEffect, useRef, useState } from 'react'
import BackupSettings from './BackupSettings.jsx'
import { createPilot } from './transport.js'
import { ID } from './envelopes.js'
import './pilot.css'

export default function Pilot({ client, accountId, indexedDB }) {
  const [pilot,setPilot]=useState(null), [kind,setKind]=useState('dm'), [scope,setScope]=useState('')
  const [room,setRoom]=useState(null), [roster,setRoster]=useState([]), [pending,setPending]=useState([])
  const [messages,setMessages]=useState([]), [draft,setDraft]=useState(''), [verify,setVerify]=useState('')
  const [notice,setNotice]=useState(''), [busy,setBusy]=useState(false)
  const lock=useRef(false), mounted=useRef(true)

  useEffect(() => { mounted.current=true; return () => { mounted.current=false } },[])
  async function run(fn) {
    if (lock.current) return
    lock.current=true; setBusy(true); setNotice('')
    try { await fn() }
    catch (error) { if (mounted.current) setNotice(error.message || 'Não foi possível concluir.') }
    finally { lock.current=false; if (mounted.current) setBusy(false) }
  }
  useEffect(() => {
    if (!pilot) return
    let alive=true, pulling=false
    async function poll() {
      if (!alive || pulling) return
      pulling=true
      try {
        const next=await pilot.sync()
        const list=await pilot.history.list()
        if (alive) { setPending(next.unverified); setMessages(list); if (next.failed) setNotice('Algumas mensagens não passaram na validação ou não puderam ser salvas.') }
      } catch (error) { if (alive) setNotice(error.message) }
      finally { pulling=false }
    }
    void poll()
    const timer=setInterval(poll,5000)
    return () => { alive=false; clearInterval(timer) }
  },[pilot])

  async function refreshRoom(next = room) {
    if (!next) return
    const rows=await pilot.roster(next.kind,next.scope)
    setRoster(rows)
  }
  function openRoom(event) {
    event.preventDefault()
    const normalized=scope.trim().toLowerCase()
    if (!ID.test(normalized)) return setNotice('Cole o ID do perfil amigo ou do canal de texto.')
    void run(async () => { const next={kind,scope:normalized}; await refreshRoom(next); setRoom(next) })
  }
  const visible=room ? messages.filter(m => room.kind==='channel'
    ? m.kind==='channel' && m.recipient===room.scope
    : m.kind!=='channel' && [m.sender,m.recipient].includes(room.scope)) : []
  const peers=roster.filter(row => row.id!==pilot?.id)

  return <main className="vx-pilot">
    <a href="/">Voltar ao Vision X</a>
    <h1>Laboratório de mensagens privadas</h1>
    <p>Teste separado. Só texto, sem histórico antigo. Confirme os códigos dos aparelhos por outro meio antes de conversar.</p>
    {!pilot && <button disabled={busy} onClick={() => void run(async () => setPilot(await createPilot({accountId,client,indexedDB})))}>Ativar neste aparelho</button>}
    {notice && <p role="status">{notice}</p>}
    {pilot && <>
      <details open><summary>Seu código de verificação</summary><p>Compartilhe este código público com quem vai testar contigo. Não é a chave do backup.</p>
        <code>{pilot.ownCode}</code><p><small>ID da conta: {accountId}</small></p>
      </details>
      <form onSubmit={openRoom} className="vx-pilot-row">
        <select aria-label="Tipo de conversa" value={kind} onChange={event=>setKind(event.target.value)}><option value="dm">DM com amigo</option><option value="channel">Canal de servidor (texto)</option></select>
        <input aria-label="ID da conversa" placeholder="UUID do amigo ou canal" value={scope} onChange={event=>setScope(event.target.value)} />
        <button disabled={busy}>Abrir conversa</button>
      </form>
      {room && <>
        <button type="button" disabled={busy} onClick={() => void run(() => refreshRoom())}>Atualizar aparelhos</button>
        <p>{peers.length} outro(s) aparelho(s) inscritos. A mensagem só vai para aparelhos inscritos e verificados.</p>
      </>}
      {[...new Map([...peers.filter(row=>!row.verified),...pending].map(row=>[row.id,row])).values()].map(row =>
        <article key={row.id} className="vx-pilot-row">
          <span>Aparelho {row.id.slice(0,8)} · conta {row.account_id.slice(0,8)}</span>
          <input aria-label={'Código de ' + row.id.slice(0,8)} value={verify} onChange={e=>setVerify(e.target.value)} placeholder="Cole o código confirmado" />
          <button disabled={busy || !verify} onClick={() => void run(async()=>{
            await pilot.verify(row,verify);setVerify('');setPending(old=>old.filter(peer=>peer.id!==row.id));await refreshRoom()
          })}>Verificar</button>
        </article>)}
      {room && <>
        <div className="vx-pilot-chat" aria-label="Mensagens privadas">
          {visible.map(msg=><article key={msg.id}><small>{msg.sender===accountId?'Você':msg.sender.slice(0,8)}</small><p>{msg.text}</p></article>)}
        </div>
        <form className="vx-pilot-row" onSubmit={event=>{event.preventDefault();void run(async()=>{
          await pilot.send(room.kind,room.scope,draft);setDraft('');setMessages(await pilot.history.list())
        })}}>
          <textarea aria-label="Mensagem cifrada" maxLength={4000} value={draft} onChange={e=>setDraft(e.target.value)}/>
          <button disabled={busy || !draft.trim() || !peers.length || peers.some(peer=>!peer.verified)}>Enviar cifrada</button>
        </form>
        {peers.filter(row=>row.account_id===accountId).map(row=><button key={row.id} disabled={busy} onClick={()=>{
          if(window.confirm('Revogar este outro aparelho? Ele deixará de receber novas mensagens.'))void run(async()=>{await pilot.revoke(row.id);await refreshRoom()})
        }}>Revogar meu outro aparelho {row.id.slice(0,8)}</button>)}
      </>}
      <details><summary>Configurações de backup</summary>
        <BackupSettings key={accountId} accountId={accountId} history={pilot.history} onRestored={async()=>setMessages(await pilot.history.list())}/>
      </details>
    </>}
  </main>
}
