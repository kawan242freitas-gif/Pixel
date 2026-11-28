export function filterInstalledGames(items) {
  return (Array.isArray(items) ? items : []).filter((game) => !/sdk/i.test(String(game?.name || '')))
}

export function adjacentGameIndex(games, selectedId, step) {
  if (!games.length) return -1
  const current = Math.max(0, games.findIndex((game) => game.id === selectedId))
  return (current + step + games.length) % games.length
}

export function carouselDirectionForKey(event) {
  if (event?.ctrlKey || event?.metaKey || event?.altKey) return 0
  if (event?.code === 'ArrowLeft' || event?.code === 'KeyA') return -1
  if (event?.code === 'ArrowRight' || event?.code === 'KeyD') return 1
  return 0
}

export function carouselRepeatReady(event, lastAt, now, interval = 120) {
  return !event?.repeat || now - lastAt >= interval
}

export function gameArtworkCandidates(game, verifiedArtwork = '') {
  return [...new Set([
    verifiedArtwork,
    game?.icon || '',
  ].filter(Boolean))]
}
