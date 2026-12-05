(() => {
  const validId = /^[A-Za-z0-9_-]{11}$/
  const validSpotifyId = /^[A-Za-z0-9]{10,40}$/
  const lyricsCache = new Map()
  let results = [], changing = false, previewOpen = false, showLyrics = false, durationPending = '', draftStart = null, editorPreviewOpen = false
  let previewPlayer = null, previewTimer = null, previewGeneration = 0, youtubeApiPromise = null, activeLyricIndex = -1
  const decode = value => { const el = document.createElement('textarea'); el.innerHTML = String(value || ''); return el.value }
  const seconds = value => Math.max(0, Math.min(86400, Math.floor(Number(value) || 0)))
  const time = value => `${Math.floor(seconds(value) / 60)}:${String(seconds(value) % 60).padStart(2, '0')}`
  let draftLength = null
  const savedLength = music => Math.min(30, seconds(music.durationSeconds) || 30, Math.max(1, seconds(music.clipSeconds ?? 30)))
  const lengthFor = music => draftLength ?? savedLength(music)
  const timelineDuration = music => seconds(music.durationSeconds) || 300
  const maxStart = music => Math.max(0, timelineDuration(music) - lengthFor(music))
  const selected = () => state.music?.provider === 'spotify' && validSpotifyId.test(state.music.spotifyId || '') ? state.music : validId.test(state.music?.videoId || '') ? state.music : null
  function youtubeApi() {
    if (window.YT?.Player) return Promise.resolve(window.YT)
    if (!youtubeApiPromise) youtubeApiPromise = new Promise((resolve, reject) => {
      const previousReady = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => { previousReady?.(); resolve(window.YT) }
      const script = document.createElement('script')
      script.src = 'https://www.youtube.com/iframe_api'
      script.onerror = () => { youtubeApiPromise = null; reject(new Error('YouTube IFrame API indisponível')) }
      document.head.append(script)
    })
    return youtubeApiPromise
  }
  function stopPreviewTracking() {
    previewGeneration += 1
    clearInterval(previewTimer)
    previewTimer = null
    activeLyricIndex = -1
    if (previewPlayer) { try { previewPlayer.destroy() } catch (_) { /* Player já fechado. */ } }
    previewPlayer = null
  }
  function updatePreviewPosition(currentTime, music) {
    if (!Number.isFinite(currentTime)) return
    const start = Math.min(draftStart ?? seconds(music.startSeconds), maxStart(music))
    const playhead = document.querySelector('#musicTimelinePlayhead')
    if (playhead) playhead.style.left = `${Math.max(0, Math.min(100, (currentTime - start) / Math.min(lengthFor(music), timelineDuration(music)) * 100))}%`
    const lines = parseLyrics(music.lyricsOverride || lyricsCache.get(music.videoId)?.lrc)
    let index = -1
    for (let i = 0; i < lines.length && lines[i].second <= currentTime + 0.12; i++) index = i
    if (index === activeLyricIndex) return
    activeLyricIndex = index
    const list = document.querySelector('#musicLyricsList')
    const rows = list?.querySelectorAll('[data-lyric-second]') || []
    rows.forEach((row, rowIndex) => row.classList.toggle('selected', rowIndex === index))
    const row = rows[index]
    if (row && list) {
      const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop
      list.scrollTo({ top: top - (list.clientHeight - row.clientHeight) / 2, behavior: 'smooth' })
    }
  }
  async function trackPreview(music) {
    const iframe = document.querySelector('#musicPreviewFrame')
    if (!iframe) return
    const generation = previewGeneration
    try {
      const YT = await youtubeApi()
      if (generation !== previewGeneration || !previewOpen || iframe !== document.querySelector('#musicPreviewFrame')) return
      const onStateChange = event => {
        if (generation !== previewGeneration) return
        clearInterval(previewTimer)
        previewTimer = null
        if (event.data === YT.PlayerState.PLAYING) {
          document.querySelector('#musicTimelinePlayhead')?.classList.add('is-playing')
          updatePreviewPosition(event.target.getCurrentTime(), music)
          previewTimer = setInterval(() => updatePreviewPosition(event.target.getCurrentTime(), music), 200)
        } else if (event.data === YT.PlayerState.ENDED) {
          previewOpen = false
          renderMusicTab()
        } else {
          document.querySelector('#musicTimelinePlayhead')?.classList.remove('is-playing')
        }
      }
      previewPlayer = new YT.Player(iframe, { events: {
        onReady: event => { if (event.target.getPlayerState() === YT.PlayerState.PLAYING) onStateChange({ data: YT.PlayerState.PLAYING, target: event.target }) },
        onStateChange,
      } })
    } catch (_) { /* A prévia ainda toca mesmo se a API de tempo falhar. */ }
  }
  function videoId(input) {
    try {
      const url = new URL(input.trim()), host = url.hostname.toLowerCase().replace(/^www\./, '')
      const id = host === 'youtu.be' ? url.pathname.split('/')[1] : ['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'].includes(host) ? url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1] : ''
      return validId.test(id || '') ? id : ''
    } catch (_) { return '' }
  }
  function save(music, message) {
    previewOpen = false
    editorPreviewOpen = false
    draftLength = null
    draftStart = null
    state.music = music
    commit(message || (music ? 'Música atualizada' : 'Música removida do perfil'))
    if (window.parent !== window) window.parent.postMessage({ type: 'polcord-profile-music-update', music }, location.origin)
  }
  function setStart(value) {
    const music = selected()
    if (!music) return
    draftStart = Math.min(maxStart(music), seconds(value))
    previewOpen = false
    renderMusicTab()
  }
  function saveStart() {
    const music = selected()
    if (!music) return
    const startSeconds = Math.min(maxStart(music), draftStart ?? seconds(music.startSeconds))
    if (startSeconds !== seconds(music.startSeconds) || lengthFor(music) !== savedLength(music)) save({ ...music, startSeconds, clipSeconds: lengthFor(music) }, 'Trecho da música atualizado')
    else { draftStart = null; renderMusicTab() }
  }
  window.suspendMusicEditor = function suspendMusicEditor() {
    previewOpen = false
    editorPreviewOpen = false
    draftLength = null
    draftStart = null
    stopPreviewTracking()
    renderEditorMusicPreview()
  }
  window.renderEditorMusicPreview = function renderEditorMusicPreview() {
    const container = document.querySelector('#editorMusicPreview')
    if (!container) return
    const music = selected()
    if (!music) { editorPreviewOpen = false; container.replaceChildren(); container.hidden = true; return }
    const title = esc(decode(music.title || (music.provider === 'spotify' ? 'Música do Spotify' : 'Vídeo do YouTube')))
    const channel = esc(decode(music.channel || (music.provider === 'spotify' ? 'Spotify' : 'YouTube')))
    const image = music.provider === 'spotify' ? music.imageUrl : `https://i.ytimg.com/vi/${music.videoId}/mqdefault.jpg`
    container.hidden = false
    container.innerHTML = `<h3>Música</h3><div class="editor-music-card"><img src="${esc(image || '')}" alt=""><span class="editor-music-info"><strong title="${title}">${title}</strong><small title="${channel}">${channel}</small></span>${music.provider === 'spotify' && music.externalUrl ? `<a class="editor-music-play" href="${esc(music.externalUrl)}" target="_blank" rel="noreferrer" aria-label="Abrir ${title} no Spotify">↗</a>` : `<button type="button" class="editor-music-play" aria-label="${editorPreviewOpen ? 'Parar música' : `Reproduzir ${title}`}" aria-pressed="${editorPreviewOpen}">${editorPreviewOpen ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7z"/></svg>'}</button>`}</div>`
    container.querySelector('.editor-music-play').addEventListener('click', () => {
      if (music.provider !== 'spotify') toast('A prévia de áudio não está disponível neste aparelho.')
    })
  }
  function parseLyrics(lrc) {
    return String(lrc || '').split(/\r?\n/).flatMap(line => {
      const match = line.match(/^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]\s*(.*)$/)
      return match && match[4].trim() ? [{ second: Number(match[1]) * 60 + Number(match[2]) + (match[3] ? Number(match[3]) / 10 ** match[3].length : 0), text: match[4].trim() }] : []
    }).sort((a, b) => a.second - b.second).slice(0, 300)
  }
  async function loadLyrics(music) {
    if (lyricsCache.has(music.videoId)) return
    lyricsCache.set(music.videoId, { state: 'loading', lrc: '' })
    try {
      const title = decode(music.title).replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/\b(?:official|video|lyrics|audio|visualizer)\b/gi, '').trim()
      const artist = decode(music.channel).replace(/\s*-\s*Topic$/i, '').trim()
      const url = new URL('https://lrclib.net/api/search')
      url.searchParams.set('q', `${title} ${artist}`.trim().slice(0, 100))
      const response = await fetch(url, { signal: AbortSignal.timeout(9000) })
      if (!response.ok) throw new Error('Lyrics lookup failed')
      const matches = await response.json()
      const preferred = matches.filter(item => item.syncedLyrics).sort((a, b) => {
        const target = Number(music.durationSeconds) || 0
        return target ? Math.abs((a.duration || 0) - target) - Math.abs((b.duration || 0) - target) : 0
      })[0]
      lyricsCache.set(music.videoId, { state: preferred ? 'ready' : 'empty', lrc: String(preferred?.syncedLyrics || '').slice(0, 12000) })
    } catch (_) { lyricsCache.set(music.videoId, { state: 'error', lrc: '' }) }
    if (selected()?.videoId === music.videoId && document.querySelector('#musicLyricsList')) {
      if (previewOpen) {
        document.querySelector('#musicLyricsList').innerHTML = lyricMarkup(selected())
        bindLyricButtons()
        activeLyricIndex = -1
        if (previewPlayer?.getCurrentTime) updatePreviewPosition(previewPlayer.getCurrentTime(), selected())
      } else renderMusicTab()
    }
  }
  async function loadDuration(music) {
    if (music.durationSeconds || durationPending === music.videoId) return
    durationPending = music.videoId
    try {
      const response = await fetch(`/api/youtube-music?id=${encodeURIComponent(music.videoId)}`)
      if (!response.ok) return
      const details = await response.json()
      if (selected()?.videoId === music.videoId && details.durationSeconds) save({ ...selected(), durationSeconds: details.durationSeconds, startSeconds: Math.min(seconds(selected().startSeconds), Math.max(0, seconds(details.durationSeconds) - lengthFor(music))) }, 'Duração carregada')
    } catch (_) { /* O trecho pode ser escolhido sem duração. */ }
    finally { durationPending = '' }
  }
  function lyricMarkup(music) {
    const lines = parseLyrics(music.lyricsOverride || lyricsCache.get(music.videoId)?.lrc)
    const chosen = lines.findLastIndex(line => line.second <= (draftStart ?? seconds(music.startSeconds)))
    if (lines.length) return lines.map((line, index) => `<button type="button" class="music-lyric-line ${index === chosen ? 'selected' : ''}" data-lyric-second="${Math.floor(line.second)}"><span>${time(line.second)}</span><span>${esc(line.text)}</span></button>`).join('')
    return `<p class="music-lyrics-empty">${lyricsCache.get(music.videoId)?.state === 'loading' ? 'Buscando letra sincronizada…' : 'Letra sincronizada indisponível. Use “Corrigir a letra” para adicionar uma.'}</p>`
  }
  function timelineMarkup(music) {
    const duration = timelineDuration(music)
    const start = Math.min(draftStart ?? seconds(music.startSeconds), maxStart(music))
    const tickCount = Math.floor(duration / 30)
    const labelEvery = Math.max(1, Math.ceil(tickCount / 7))
    const ticks = Array.from({ length: tickCount + 1 }, (_, index) => {
      const at = index * 30
      const label = index % labelEvery === 0 || at === duration
      return `<span class="xp-play-tick ${at === duration ? 'is-last' : ''}" style="left:${at / duration * 100}%">${label ? `<small>${time(at)}</small>` : ''}</span>`
    }).join('')
    const extraEnd = duration % 30 ? `<span class="xp-play-tick is-last" style="left:100%"><small>${time(duration)}</small></span>` : ''
    return `<div class="xp-play" id="musicTimeline"><div class="xp-play-head"><span>Duração <b id="clipSecondsLabel">${lengthFor(music)} s</b></span><strong id="musicTimelineValue">${time(start)} – ${time(Math.min(duration, start + lengthFor(music)))}</strong></div><div class="xp-play-track" id="musicTimelineTrack" role="slider" tabindex="0" aria-label="Trecho da música. Use esquerda e direita para mover, cima e baixo para ajustar a duração." aria-valuemin="0" aria-valuemax="${maxStart(music)}" aria-valuenow="${start}" aria-valuetext="${time(start)} até ${time(Math.min(duration, start + lengthFor(music)))}"><div class="xp-play-rail"></div>${ticks}${extraEnd}<div class="xp-play-selection" id="musicTimelineSelection" style="left:${start / duration * 100}%;width:${Math.min(lengthFor(music), duration) / duration * 100}%"><span class="xp-play-handle left" data-edge="left" title="Arrastar início"></span><span class="xp-play-handle right" data-edge="right" title="Arrastar fim"></span><span class="xp-play-playhead" id="musicTimelinePlayhead"></span></div></div></div>`
  }
  function selectedMarkup(music) {
    if (music.provider === 'spotify') {
      const title = esc(decode(music.title || 'Música do Spotify')), channel = esc(decode(music.channel || 'Spotify'))
      return `<div class="music-selected"><div class="music-selected-head"><img src="${esc(music.imageUrl || '')}" alt=""><div class="music-selected-info"><strong title="${title}">${title}</strong><small title="${channel}">${channel}</small><div class="music-selected-actions"><button type="button" id="syncSpotify">Atualizar música atual</button><button type="button" id="removeMusic">Remover</button></div></div></div><div class="music-clip"><div class="music-clip-title"><strong>Spotify sincronizado</strong> <small>A faixa atual aparece no seu perfil.</small></div><p>O Vision X salva apenas o nome, artista e capa da faixa; a reprodução continua no Spotify.</p></div></div>`
    }
    const start = Math.min(draftStart ?? seconds(music.startSeconds), maxStart(music)), duration = seconds(music.durationSeconds)
    const title = esc(decode(music.title || 'Vídeo do YouTube')), channel = esc(decode(music.channel || 'YouTube'))
    return `<div class="music-selected"><div class="music-selected-head"><img src="https://i.ytimg.com/vi/${music.videoId}/mqdefault.jpg" alt=""><div class="music-selected-info"><strong title="${title}">${title}</strong><small title="${channel}">${channel}</small><div class="music-selected-actions"><button type="button" id="changeMusic">Trocar música</button><button type="button" id="removeMusic">Remover</button></div></div></div><div class="music-clip"><div class="music-clip-title">Começa em <strong id="musicStartLabel">${time(start)}</strong> <small>de ${duration ? time(duration) : '--:--'}</small></div><div class="music-clip-actions"><button type="button" id="musicSaveStart" class="music-save-start" ${(draftStart ?? seconds(music.startSeconds)) === seconds(music.startSeconds) && lengthFor(music) === savedLength(music) ? 'disabled' : ''}>Salvar mudança</button><button type="button" class="music-primary" id="musicListen">${previewOpen && !showLyrics ? 'Parar trecho' : 'Ouvir trecho'}</button></div><div class="music-clip-actions"><button type="button" id="musicWithLyrics">${showLyrics && previewOpen ? 'Ocultar letra' : 'Ver com a letra'}</button><button type="button" id="musicEditLyrics">Corrigir a letra</button></div>${timelineMarkup(music)}<p>Ou clique na frase em que a música deve começar:</p><div class="music-lyrics-list ${showLyrics ? 'is-active' : ''}" id="musicLyricsList">${lyricMarkup(music)}</div>${music.lyricsOverride ? '<button type="button" class="music-reset-lyrics" id="musicResetLyrics">Restaurar letra encontrada</button>' : ''}<small class="music-lyrics-credit">Letra sincronizada: <a href="https://lrclib.net" target="_blank" rel="noopener noreferrer">LRCLIB</a></small></div></div><dialog class="music-lyrics-dialog" id="musicLyricsDialog"><form method="dialog"><h3>Corrigir a letra</h3><p>Uma linha por frase, no formato [mm:ss.xx] Texto da frase.</p><textarea id="musicLyricsText" maxlength="12000" spellcheck="false"></textarea><div><button type="submit">Cancelar</button><button type="button" class="music-primary" id="musicSaveLyrics">Salvar letra</button></div></form></dialog>`
  }
  const searchMarkup = () => `<form class="music-search" id="musicSearch"><input id="musicQuery" type="text" autocomplete="off" aria-label="Buscar música ou colar link do YouTube" placeholder="Nome da música ou link do YouTube" required><button type="submit">Buscar</button></form><div class="music-help" id="musicHelp">Você também pode colar o link de um vídeo.</div><div class="music-results" id="musicResults"></div><div class="spotify-connect"><button type="button" id="connectSpotify">${window.PolcordSpotify?.isConnected?.() ? 'Sincronizar Spotify' : 'Conectar Spotify'}</button><small>${window.PolcordSpotify?.hasClientId?.() ? 'Mostre no perfil a música que está tocando agora.' : 'Configure VITE_SPOTIFY_CLIENT_ID para ativar esta opção.'}</small></div>`
  function bindLyricButtons() {
    document.querySelectorAll('[data-lyric-second]').forEach(button => button.addEventListener('click', () => setStart(button.dataset.lyricSecond)))
  }
  function bindTimeline(music) {
    const track = document.querySelector('#musicTimelineTrack')
    if (!track) return
    const selection = document.querySelector('#musicTimelineSelection')
    const label = document.querySelector('#musicTimelineValue')
    const startLabel = document.querySelector('#musicStartLabel')
    const duration = timelineDuration(music)
    let dragged = Math.min(draftStart ?? seconds(music.startSeconds), maxStart(music)), grabOffset = 0
    let edge, anchorX, initialStart, initialLength, previousDraft
    function preview(value) {
      dragged = Math.max(0, Math.min(maxStart(music), Math.round(value)))
      selection.style.left = `${dragged / duration * 100}%`
      selection.style.width = `${lengthFor(music) / duration * 100}%`
      document.querySelector("#clipSecondsLabel").textContent = lengthFor(music) + " s"
      label.textContent = `${time(dragged)} – ${time(Math.min(duration, dragged + lengthFor(music)))}`
      startLabel.textContent = time(dragged)
      track.setAttribute('aria-valuenow', dragged)
      track.setAttribute('aria-valuetext', `${time(dragged)} até ${time(Math.min(duration, dragged + lengthFor(music)))}`)
    }
    function move(event) {
      const bounds = track.getBoundingClientRect()
      if (edge) {
        const offset = Math.round((event.clientX - anchorX) / bounds.width * duration)
        const end = initialStart + initialLength
        if (edge === 'left') {
          const start = Math.max(0, end - 30, Math.min(end - 1, initialStart + offset))
          draftLength = end - start
          preview(start)
        } else {
          draftLength = Math.max(1, Math.min(30, duration - initialStart, initialLength + offset))
          preview(initialStart)
        }
        return
      }
      preview((event.clientX - bounds.left - grabOffset) / bounds.width * duration)
    }
    track.addEventListener('pointerdown', event => {
      if (event.button !== 0) return
      if (!event.isPrimary) return
      edge = event.target.dataset.edge
      anchorX = event.clientX
      initialStart = dragged
      initialLength = lengthFor(music)
      previousDraft = draftLength
      const box = selection.getBoundingClientRect()
      grabOffset = event.clientX >= box.left && event.clientX <= box.right ? event.clientX - box.left : box.width / 2
      track.setPointerCapture(event.pointerId)
      move(event)
    })
    track.addEventListener('pointermove', event => { if (track.hasPointerCapture(event.pointerId)) move(event) })
    track.addEventListener('pointerup', event => { if (track.hasPointerCapture(event.pointerId)) { move(event); track.releasePointerCapture(event.pointerId); setStart(dragged) } })
    track.addEventListener('pointercancel', () => { draftLength = previousDraft; preview(initialStart) })
    track.addEventListener('keydown', event => {
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault()
        draftLength = Math.max(1, Math.min(30, duration - dragged, lengthFor(music) + (event.key === 'ArrowUp' ? 1 : -1)))
        setStart(dragged)
        document.querySelector('#musicTimelineTrack')?.focus()
        return
      }
      const delta = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : event.key === 'PageDown' ? -30 : event.key === 'PageUp' ? 30 : 0
      const target = event.key === 'Home' ? 0 : event.key === 'End' ? maxStart(music) : delta ? (draftStart ?? seconds(music.startSeconds)) + delta : null
      if (target === null) return
      event.preventDefault()
      setStart(target)
    })
  }
  window.renderMusicTab = function renderMusicTab() {
    stopPreviewTracking()
    const music = selected()
    document.querySelector('#tabContent').innerHTML = `<section class="music-fields"><p>Quem abrir o seu perfil pode ouvir até 30 segundos da música a partir do ponto que você escolher.</p>${!music || changing ? searchMarkup() : ''}${music ? selectedMarkup(music) : '<p>Nenhuma música selecionada para o seu perfil.</p>'}</section>`
    document.querySelector('#musicSearch')?.addEventListener('submit', search)
    document.querySelector('#changeMusic')?.addEventListener('click', () => { previewOpen = false; changing = true; renderMusicTab(); document.querySelector('#musicQuery')?.focus() })
    document.querySelector('#removeMusic')?.addEventListener('click', () => { changing = false; save(null) })
    document.querySelector('#connectSpotify')?.addEventListener('click', async () => {
      try {
        if (!window.PolcordSpotify?.hasClientId?.()) throw new Error('Configure VITE_SPOTIFY_CLIENT_ID antes de conectar o Spotify.')
        if (!window.PolcordSpotify.isConnected()) return await window.PolcordSpotify.startAuth()
        const owner = window.PolcordSpotify?.accountId?.()
        const current = await window.PolcordSpotify.currentPlayback(owner)
        if (owner !== window.PolcordSpotify.accountId()) return
        if (!current) { toast('Nenhuma música está tocando no Spotify agora.'); return }
        save(current, 'Música do Spotify sincronizada')
      } catch (error) { toast(error.message || 'Não foi possível conectar ao Spotify.') }
    })
    document.querySelector('#syncSpotify')?.addEventListener('click', async () => {
      try {
        const owner = window.PolcordSpotify?.accountId?.()
        const current = await window.PolcordSpotify.currentPlayback(owner)
        if (owner !== window.PolcordSpotify.accountId()) return
        if (!current) { toast('Nenhuma música está tocando no Spotify agora.'); return }
        save(current, 'Música do Spotify sincronizada')
      } catch (error) { toast(error.message || 'Não foi possível consultar o Spotify.') }
    })
    document.querySelector('#musicSaveStart')?.addEventListener('click', saveStart)
    if (music) bindTimeline(music)
    bindLyricButtons()
    document.querySelector('#musicListen')?.addEventListener('click', () => { toast('A prévia de áudio não está disponível neste aparelho.') })
    document.querySelector('#musicWithLyrics')?.addEventListener('click', () => { previewOpen = !(previewOpen && showLyrics); showLyrics = previewOpen; renderMusicTab() })
    document.querySelector('#musicEditLyrics')?.addEventListener('click', () => {
      document.querySelector('#musicLyricsText').value = music.lyricsOverride || lyricsCache.get(music.videoId)?.lrc || ''
      document.querySelector('#musicLyricsDialog').showModal()
    })
    document.querySelector('#musicSaveLyrics')?.addEventListener('click', () => {
      const value = document.querySelector('#musicLyricsText').value.trim()
      if (value && !parseLyrics(value).length) { alert('Use o formato [mm:ss.xx] Texto da frase.'); return }
      document.querySelector('#musicLyricsDialog').close()
      save({ ...music, lyricsOverride: value }, 'Letra atualizada')
    })
    document.querySelector('#musicResetLyrics')?.addEventListener('click', () => save({ ...music, lyricsOverride: '' }, 'Letra restaurada'))
    if (music?.provider !== 'spotify' && music && !music.lyricsOverride) void loadLyrics(music)
    if (music?.provider !== 'spotify' && music && !music.durationSeconds) void loadDuration(music)
    if (music?.provider !== 'spotify' && music && previewOpen) void trackPreview(music)
  }
  async function search(event) {
    event.preventDefault()
    const query = document.querySelector('#musicQuery').value.trim(), id = videoId(query)
    const help = document.querySelector('#musicHelp'), list = document.querySelector('#musicResults')
    help.textContent = 'Consultando o YouTube…'
    list.replaceChildren()
    try {
      const response = await fetch(`/api/youtube-music?${id ? `id=${encodeURIComponent(id)}` : `q=${encodeURIComponent(query)}`}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Busca indisponível.')
      results = id ? [data] : data.items || []
      help.textContent = results.length ? 'Selecione uma música:' : 'Nenhum vídeo encontrado.'
      list.innerHTML = results.map((item, index) => `<div class="music-result"><img src="${item.thumbnail}" alt=""><span><strong>${esc(decode(item.title))}</strong><br>${esc(decode(item.channel))}</span><button type="button" data-music-index="${index}">Selecionar</button></div>`).join('')
      list.querySelectorAll('[data-music-index]').forEach(button => button.addEventListener('click', () => {
        const item = results[Number(button.dataset.musicIndex)]
        changing = false
        save({ videoId: item.id, title: decode(item.title), channel: decode(item.channel), durationSeconds: item.durationSeconds, startSeconds: 0, lyricsOverride: '' }, 'Música adicionada ao perfil')
      }))
    } catch (error) {
      if (id) help.textContent = 'Não foi possível obter os detalhes do vídeo. Confira o link e tente novamente.'
      else help.innerHTML = `${esc(error.message)} <a href="https://www.youtube.com/results?search_query=${encodeURIComponent(query)}" target="_blank" rel="noopener noreferrer">Procurar no YouTube</a> e cole o link aqui.`
    }
  }
})()
