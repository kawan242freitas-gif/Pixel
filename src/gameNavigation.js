export function filterInstalledGames(items) {
  return (Array.isArray(items) ? items : []).filter((game) => !/sdk/i.test(String(game?.name || '')))
}

export function adjacentGameIndex(games, selectedId, step) {
  if (!games.length) return -1
  const current = Math.max(0, games.findIndex((game) => game.id === selectedId))
  return (current + step + games.length) % games.length
}

export function gameArtworkCandidates(game, verifiedArtwork = '') {
  return [...new Set([
    verifiedArtwork,
    game?.icon || '',
  ].filter(Boolean))]
}
