function normalizedName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(?:edition|edicao|enhanced|legacy)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function matchingGame(items, requestedName) {
  const requested = normalizedName(requestedName)
  if (!requested) return null
  const candidates = Array.isArray(items) ? items : []
  return candidates.find((item) => normalizedName(item?.name) === requested) || candidates.find((item) => {
    const candidate = normalizedName(item?.name)
    return candidate.startsWith(`${requested} `) || requested.startsWith(`${candidate} `)
  }) || null
}

export default async function handler(request, response) {
  if (request.method !== 'GET') return response.status(405).json({ error: 'Método não permitido.' })
  const name = String(request.query.name || '').trim().slice(0, 100)
  if (!name) return response.status(400).json({ error: 'Informe o nome do jogo.' })
  response.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000')

  try {
    const searchUrl = new URL('https://store.steampowered.com/api/storesearch/')
    searchUrl.search = new URLSearchParams({ term: name, l: 'portuguese', cc: 'BR' }).toString()
    const searchResponse = await fetch(searchUrl, { signal: AbortSignal.timeout(8000) })
    if (!searchResponse.ok) throw new Error('Store search failed')
    const game = matchingGame((await searchResponse.json()).items, name)
    if (!game?.id) return response.status(404).json({ error: 'Capa não encontrada.' })

    const detailsUrl = new URL('https://store.steampowered.com/api/appdetails')
    detailsUrl.search = new URLSearchParams({ appids: String(game.id), cc: 'BR', l: 'portuguese' }).toString()
    const detailsResponse = await fetch(detailsUrl, { signal: AbortSignal.timeout(8000) })
    if (!detailsResponse.ok) throw new Error('App details failed')
    const details = (await detailsResponse.json())[game.id]
    const image = details?.success ? details.data?.header_image : ''
    if (!image) return response.status(404).json({ error: 'Capa não encontrada.' })
    return response.status(200).json({ image, name: details.data.name, appId: game.id })
  } catch (_) {
    return response.status(502).json({ error: 'Não foi possível consultar a capa agora.' })
  }
}
