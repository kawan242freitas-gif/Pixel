const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

function durationSeconds(value) {
  const match = String(value || '').match(/^P(?:\d+D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
  return match ? Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0) : null
}

async function videoDurations(ids, key) {
  if (!key || !ids.length) return {}
  const url = new URL('https://www.googleapis.com/youtube/v3/videos')
  url.search = new URLSearchParams({ part: 'contentDetails', id: ids.join(','), key }).toString()
  const result = await fetch(url, { signal: AbortSignal.timeout(8000) })
  if (!result.ok) return {}
  const data = await result.json()
  return Object.fromEntries((data.items || []).map(item => [item.id, durationSeconds(item.contentDetails?.duration)]))
}

export default async function handler(request, response) {
  if (request.method !== 'GET') return response.status(405).json({ error: 'Método não permitido.' })
  const id = String(request.query.id || '')
  const query = String(request.query.q || '').trim().slice(0, 100)
  response.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600')

  try {
    if (id) {
      if (!VIDEO_ID.test(id)) return response.status(400).json({ error: 'Link do YouTube inválido.' })
      const url = new URL('https://www.youtube.com/oembed')
      url.searchParams.set('url', `https://www.youtube.com/watch?v=${id}`)
      url.searchParams.set('format', 'json')
      const result = await fetch(url, { signal: AbortSignal.timeout(8000) })
      if (!result.ok) return response.status(404).json({ error: 'Este vídeo não está disponível para incorporar.' })
      const data = await result.json()
      const durations = await videoDurations([id], process.env.YOUTUBE_API_KEY).catch(() => ({}))
      return response.status(200).json({ id, title: String(data.title || '').slice(0, 150), channel: String(data.author_name || '').slice(0, 100), thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, durationSeconds: durations[id] ?? null })
    }

    if (query) {
      const key = process.env.YOUTUBE_API_KEY
      if (!key) return response.status(503).json({ error: 'A pesquisa integrada ainda precisa de uma chave da API do YouTube.', code: 'key_required' })
      const url = new URL('https://www.googleapis.com/youtube/v3/search')
      url.search = new URLSearchParams({ part: 'snippet', type: 'video', videoEmbeddable: 'true', videoSyndicated: 'true', maxResults: '8', q: query, key }).toString()
      const result = await fetch(url, { signal: AbortSignal.timeout(8000) })
      if (!result.ok) return response.status(502).json({ error: 'Não foi possível pesquisar no YouTube.' })
      const data = await result.json()
      const ids = (data.items || []).map(item => item.id?.videoId).filter(id => VIDEO_ID.test(id || ''))
      const durations = await videoDurations(ids, key).catch(() => ({}))
      const items = (data.items || []).filter(item => VIDEO_ID.test(item.id?.videoId || '')).map(item => ({
        id: item.id.videoId,
        title: String(item.snippet?.title || '').slice(0, 150),
        channel: String(item.snippet?.channelTitle || '').slice(0, 100),
        thumbnail: `https://i.ytimg.com/vi/${item.id.videoId}/hqdefault.jpg`,
        durationSeconds: durations[item.id.videoId] ?? null,
      }))
      return response.status(200).json({ items })
    }
    return response.status(400).json({ error: 'Informe uma música ou um link.' })
  } catch (_) {
    return response.status(502).json({ error: 'Não foi possível consultar o YouTube agora.' })
  }
}
