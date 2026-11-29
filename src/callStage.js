const hasVideo = (stream) => stream?.getVideoTracks().some((track) => track.readyState !== 'ended')

export function selectCallStage({ localScreen, localCamera, remote = [], sharingIds = new Set() }) {
  if (hasVideo(localScreen)) return { stream: localScreen, ownerId: 'local' }
  const remoteScreen = remote.find((peer) => sharingIds.has(peer.id) && hasVideo(peer.stream))
  if (remoteScreen) return { stream: remoteScreen.stream, ownerId: remoteScreen.id }
  if (hasVideo(localCamera)) return { stream: localCamera, ownerId: 'local' }
  const remoteVideo = remote.find((peer) => hasVideo(peer.stream))
  return remoteVideo ? { stream: remoteVideo.stream, ownerId: remoteVideo.id } : null
}
