export const AUTO_AWAY_AFTER_MS = 30 * 60 * 1000

export function cursorMoved(previous, current) {
  return !!previous && !!current && (previous.x !== current.x || previous.y !== current.y)
}

export function shouldAutoAway(status, lastMouseMove, now = Date.now()) {
  return status === 'online' && now - lastMouseMove >= AUTO_AWAY_AFTER_MS
}
