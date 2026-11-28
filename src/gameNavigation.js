export function filterInstalledGames(items) {
  return (Array.isArray(items) ? items : []).filter((game) => !/sdk/i.test(String(game?.name || '')))
}

export function adjacentGameIndex(games, selectedId, step) {
  if (!games.length) return -1
  const current = Math.max(0, games.findIndex((game) => game.id === selectedId))
  return (current + step + games.length) % games.length
}

export function gameArtworkCandidates(game) {
  const steamId = String(game?.id || '').match(/^steam:(\d+)$/)?.[1]
  return [...new Set([
    steamId ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamId}/header.jpg` : '',
    game?.icon || '',
  ].filter(Boolean))]
}
