import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import Pilot from './Pilot.jsx'
import './pilot.css'

const QA_SUPABASE = 'https://wtmcxbosxyxqimdtnlhh.supabase.co'
const configured = import.meta.env.VITE_SUPABASE_URL === QA_SUPABASE && !!import.meta.env.VITE_SUPABASE_ANON_KEY
const value = new URLSearchParams(location.search).get('sessao') || 'padrao'
const lane = /^[a-z0-9-]{1,24}$/.test(value) ? value : 'padrao'

export default function QaPilotLogin() {
  const client = useMemo(() => configured ? createClient(QA_SUPABASE, import.meta.env.VITE_SUPABASE_ANON_KEY, {
    auth:{storage:window.sessionStorage,storageKey:'vision-x-qa-auth-'+lane,persistSession:true,autoRefreshToken:true,detectSessionInUrl:false},
  }) : null, [])
  const isolatedStorage = useMemo(() => ({
    open(name, version) { return window.indexedDB.open(lane === 'padrao' ? name : name + '-qa-' + lane, version) },
  }), [])
  const [session,setSession] = useState(null)
  const [loading,setLoading] = useState(!!client)
  const [email,setEmail] = useState('')
  const [password,setPassword] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  useEffect(() => {
    if (!client) return
    const {data:{subscription}} = client.auth.onAuthStateChange((_event,next) => {
      setSession(next)
      setLoading(false)
    })
    return () => subscription.unsubscribe()
  },[client])
  async function signIn(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      const {error} = await client.auth.signInWithPassword({email:email.trim(),password})
      if (error) setError('Não foi possível entrar com esta conta de QA.')
      else setPassword('')
    } catch { setError('Não foi possível conectar ao Supabase de QA.') }
    finally { setBusy(false) }
  }
  if (!client) return <main className="vx-pilot"><h1>QA indisponível</h1><p>Este teste exige o banco isolado do Vision X. Não é permitido usar a produção.</p></main>
  if (loading) return <main className="vx-pilot"><p>Carregando sessão de QA…</p></main>
  if (session) return <>
    <div className="vx-pilot"><span>Sessão de QA: {lane}</span> <button type="button" onClick={() => void client.auth.signOut({scope:'local'})}>Sair da conta de QA</button></div>
    <Pilot key={session.user.id} client={client} accountId={session.user.id} indexedDB={isolatedStorage} />
  </>
  return <main className="vx-pilot">
    <h1>Entrar no Vision X QA</h1><p>Sessão separada: {lane}. Use apenas contas fictícias.</p>
    <form onSubmit={signIn} className="vx-pilot-row">
      <input required type="email" aria-label="E-mail de QA" autoComplete="username" value={email} onChange={event=>setEmail(event.target.value)} />
      <input required type="password" aria-label="Senha de QA" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} />
      <button disabled={busy}>Entrar no QA</button>
    </form>
    {error && <p role="alert">{error}</p>}
  </main>
}
