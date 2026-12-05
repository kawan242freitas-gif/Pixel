export function clampSpotifyProgress(value, duration = 0) {
  const progress = Math.max(0, Math.floor(Number(value) || 0))
  const safeDuration = Number(duration) > 0 ? Number(duration) : 0
  return safeDuration ? Math.min(safeDuration, progress) : progress
}

export function advanceSpotifyProgress(progress, duration = 0, isPlaying = false) {
  return clampSpotifyProgress(isPlaying ? Number(progress) + 1 : progress, duration)
}
