// Proxy para a API pública de modelos do Discord.
// O navegador não consegue chamar discord.com diretamente por CORS.

export function templateCode(input) {
  const raw = String(input || '').trim()
  if (!raw) return ''
  const match = raw.match(/(?:discord\.new|discord\.com\/template)\/([A-Za-z0-9_-]+)/i) || raw.match(/^([A-Za-z0-9_-]{6,32})$/)
  return match ? match[1] : ''
}

export default async function handler(request, response) {
  if (request.method !== 'GET') return response.status(405).json({ error: 'Método não permitido.' })
  const code = templateCode(request.query?.code || request.query?.link || '')
  if (!code) return response.status(400).json({ error: 'Informe um link válido de modelo (discord.new/...).' })

  try {
    const upstream = await fetch(`https://discord.com/api/v10/guilds/templates/${encodeURIComponent(code)}`, {
      headers: { 'User-Agent': 'VisionX/1.0 (server-template-import)' },
      signal: AbortSignal.timeout(10000),
    })
    if (upstream.status === 404) return response.status(404).json({ error: 'Modelo não encontrado. Verifique o link.' })
    if (!upstream.ok) return response.status(502).json({ error: 'O Discord não conseguiu entregar este modelo agora.' })
    const data = await upstream.json()
    if (!data?.serialized_source_guild) return response.status(502).json({ error: 'Modelo inválido.' })
    response.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600, stale-while-revalidate=3600')
    return response.status(200).json({
      code: data.code,
      name: data.name || 'Servidor importado',
      description: data.description || '',
      guild: data.serialized_source_guild,
    })
  } catch (_) {
    return response.status(502).json({ error: 'Não foi possível consultar o modelo do Discord.' })
  }
}
