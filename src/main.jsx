import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import AppErrorBoundary from './AppErrorBoundary.jsx'
import './polcord-base.css'
import './app.css'
import './settings-panel.css'
import './cinema-channel.css'
import './light-theme.css'
import './mobile.css'

if (window.polcordDesktop?.isDesktop) document.documentElement.dataset.desktop = 'true'

createRoot(document.getElementById('root')).render(<AppErrorBoundary><App /></AppErrorBoundary>)
