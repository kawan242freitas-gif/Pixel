export function normalizeCinemaUrl(value, fallback = '') {
  const raw = value.trim() || fallback
  if (!raw) return null
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null
  } catch { return null }
}

export function readCinemaRecents(channelId) {
  try { return JSON.parse(localStorage.getItem(`polcord.cinema.recents.${channelId}`) || '[]').slice(0, 3) }
  catch { return [] }
}

export function saveCinemaRecent(channelId, item) {
  const recents = [item, ...readCinemaRecents(channelId).filter((recent) => recent.url !== item.url)].slice(0, 3)
  localStorage.setItem(`polcord.cinema.recents.${channelId}`, JSON.stringify(recents))
  return recents
}

export function cinemaAudienceStream({ joined, hosting, owner, remote = [], remoteVideo = {} }) {
  if (!joined || hosting || !owner || !remoteVideo[owner]?.screen) return null
  const peer = remote.find(peer => peer.id === owner)
  if (!peer?.videoReady) return null
  return peer.stream?.getVideoTracks().some(track => track.readyState === 'live' && !track.muted) ? peer.stream : null
}
