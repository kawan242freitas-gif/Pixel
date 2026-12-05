import React, { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import AppErrorBoundary from './AppErrorBoundary.jsx'
import SpotifyCallback from './SpotifyCallback.jsx'
import DriveQaCheck from './privateMessages/DriveQaCheck.jsx'
import './polcord-base.css'
import './app.css'
import './settings-panel.css'
import './cinema-channel.css'
import './light-theme.css'
import './mobile.css'

window.__POLCORD_SPOTIFY_CLIENT_ID = String(import.meta.env.VITE_SPOTIFY_CLIENT_ID || '').trim()

// Migração: remove posts de teste legados do Home em qualquer conta.
try {
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith('polcord.home.posts.')) continue
    const posts = JSON.parse(localStorage.getItem(key) || '[]')
    if (!Array.isArray(posts)) continue
    const kept = posts.filter((post) => !['polcord-welcome', 'polcord-community'].includes(post?.id)
      && !/Bem-vindo à Home do Vision X|Um espaço para descobrir pessoas/.test(post?.text || ''))
    if (kept.length !== posts.length) localStorage.setItem(key, JSON.stringify(kept))
  }
} catch { /* localStorage indisponível */ }

if (window.polcordDesktop?.isDesktop) document.documentElement.dataset.desktop = 'true'

const isDriveQa = location.pathname === '/backup-drive-qa' && !!import.meta.env.VITE_PRIVATE_DRIVE_CONSENT_URL
const PrivateChatQa = lazy(() => import('./privateMessages/QaPilotLogin.jsx'))
const isPrivateChatQa = location.pathname === '/mensagens-privadas-qa' && import.meta.env.VITE_PRIVATE_CHAT_PILOT === 'qa-only'
const rootView = isPrivateChatQa ? <Suspense fallback={<div>Carregando QA…</div>}><PrivateChatQa /></Suspense> : isDriveQa ? <DriveQaCheck /> : window.location.pathname === '/spotify/callback' ? <SpotifyCallback /> : <AppErrorBoundary><App /></AppErrorBoundary>
createRoot(document.getElementById('root')).render(rootView)
