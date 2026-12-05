import { supabase } from './supabase.js'
import { useEffect, useState } from 'react'

export default function SpotifyCallback() {
  const [message, setMessage] = useState('Conectando ao Spotify…')
  useEffect(() => {
    let active = true
    async function finish() {
      const current = await supabase?.auth.getSession()
      const owner = current?.data.session?.user?.id
      if (!owner || !window.PolcordSpotify?.completeAuth) throw new Error('Entre na mesma conta do Vision X que iniciou a conexão.')
      const returnPath = await window.PolcordSpotify.completeAuth(owner)
      if (!active) return
      if (window.opener && window.opener !== window) {
        window.opener.postMessage({ type: 'polcord-spotify-connected' }, window.location.origin)
        window.close()
        return
      }
      window.location.assign(returnPath || '/')
    }
    void finish().catch(error => {
      if (active) setMessage(error.message || 'Não foi possível conectar ao Spotify.')
    })
    return () => { active = false }
  }, [])
  return <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 24, background: '#080808', color: '#f5f5f5', fontFamily: 'system-ui, sans-serif' }}><section style={{ maxWidth: 420, textAlign: 'center' }}><h1 style={{ fontSize: 22 }}>Spotify</h1><p style={{ color: '#aaa' }}>{message}</p>{message !== 'Conectando ao Spotify…' && <a href="/" style={{ color: '#9db5ff' }}>Voltar ao Vision X</a>}</section></main>
}
