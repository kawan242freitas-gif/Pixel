// Uma faixa sem frames (muted) mostra o último quadro congelado no <video>.
// Isso acontece quando o outro usuário para de compartilhar sem ligar a câmera.
export const hasVideo = (stream) => stream?.getVideoTracks().some((track) => track.readyState !== 'ended' && !track.muted)

export function sortCallParticipants(participants = []) {
  return [...participants].sort((first, second) =>
    Number(Boolean(second.sharing_screen)) - Number(Boolean(first.sharing_screen))
    || (Date.parse(first.joined_at || '') || 0) - (Date.parse(second.joined_at || '') || 0)
    || String(first.user_id || first.id).localeCompare(String(second.user_id || second.id)))
}

const remoteHasVideo = (peer) => peer.videoActive !== false && peer.videoReady !== false && hasVideo(peer.stream)

export function presenceVideoState(sessions) {
  if (!Array.isArray(sessions) || !sessions.length) return undefined
  const supportsVideoFlags = sessions.some((session) => typeof session?.camera === 'boolean' || typeof session?.screen === 'boolean')
  if (!supportsVideoFlags) return undefined
  return {
    camera: sessions.some((session) => session?.camera === true),
    screen: sessions.some((session) => session?.screen === true),
  }
}

export function decodedVideoFrames(stats) {
  let frames = 0
  if (!stats) return frames
  for (const report of stats.values()) {
    if (report?.type === 'inbound-rtp' && (report.kind === 'video' || report.mediaType === 'video')) {
      frames = Math.max(frames, Number(report.framesDecoded || 0) || (Number(report.frameWidth || 0) > 0 ? 1 : 0))
    }
  }
  return frames
}

export function selectCallStage({ localScreen, localCamera, remote = [], sharingIds = new Set() }) {
  if (hasVideo(localScreen)) return { stream: localScreen, ownerId: 'local' }
  const remoteScreen = remote.find((peer) => sharingIds.has(peer.id) && remoteHasVideo(peer))
  if (remoteScreen) return { stream: remoteScreen.stream, ownerId: remoteScreen.id }
  if (hasVideo(localCamera)) return { stream: localCamera, ownerId: 'local' }
  const remoteVideo = remote.find((peer) => remoteHasVideo(peer))
  return remoteVideo ? { stream: remoteVideo.stream, ownerId: remoteVideo.id } : null
}
