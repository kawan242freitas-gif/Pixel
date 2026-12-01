// Uma faixa sem frames (muted) mostra o último quadro congelado no <video>.
// Isso acontece quando o outro usuário para de compartilhar sem ligar a câmera.
export const hasVideo = (stream) => stream?.getVideoTracks().some((track) => track.readyState !== 'ended' && !track.muted)

export function sortCallParticipants(participants = []) {
  return [...participants].sort((first, second) =>
    Number(Boolean(second.sharing_screen)) - Number(Boolean(first.sharing_screen))
    || (Date.parse(first.joined_at || '') || 0) - (Date.parse(second.joined_at || '') || 0)
    || String(first.user_id || first.id).localeCompare(String(second.user_id || second.id)))
}

const remoteHasVideo = (peer) => peer.videoReady !== false && hasVideo(peer.stream)

export function selectCallStage({ localScreen, localCamera, remote = [], sharingIds = new Set() }) {
  if (hasVideo(localScreen)) return { stream: localScreen, ownerId: 'local' }
  const remoteScreen = remote.find((peer) => sharingIds.has(peer.id) && remoteHasVideo(peer))
  if (remoteScreen) return { stream: remoteScreen.stream, ownerId: remoteScreen.id }
  if (hasVideo(localCamera)) return { stream: localCamera, ownerId: 'local' }
  const remoteVideo = remote.find((peer) => remoteHasVideo(peer))
  return remoteVideo ? { stream: remoteVideo.stream, ownerId: remoteVideo.id } : null
}
