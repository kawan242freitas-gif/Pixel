let context = null
let idleTimer = null
let heldForCall = false

const sounds = {
  join: [[520, 0], [660, 0.09], [784, 0.18]],
  leave: [[659, 0], [494, 0.1], [392, 0.2]],
  mute: [[440, 0], [330, 0.09]],
  unmute: [[440, 0], [587, 0.09]],
  deafen: [[523, 0], [392, 0.08], [262, 0.16]],
  undeafen: [[262, 0], [392, 0.08], [523, 0.16]],
  screenStart: [[392, 0], [523, 0.1], [698, 0.2]],
  screenStop: [[698, 0], [523, 0.1], [392, 0.2]],
}

export function prepareCallSounds() {
  const AudioContextType = window.AudioContext || window.webkitAudioContext
  if (!AudioContextType) return null
  try {
    if (!context || context.state === 'closed') context = new AudioContextType()
    if (context.state !== 'running') void context.resume().catch(() => {})
    if (idleTimer) window.clearTimeout(idleTimer)
    idleTimer = heldForCall ? null : window.setTimeout(() => {
      const oldContext = context
      context = null
      idleTimer = null
      if (oldContext) void oldContext.close().catch(() => {})
    }, 30_000)
    return context
  } catch { return null }
}

export function holdCallSounds() {
  heldForCall = true
  prepareCallSounds()
}

export function releaseCallSounds() {
  heldForCall = false
  if (context) prepareCallSounds()
}

export function playCallSound(kind) {
  let preferences = {}
  try { preferences = JSON.parse(localStorage.getItem('polcord.settings.v1') || '{}') } catch { /* usar padrão */ }
  const category = kind === 'join' ? 'join' : kind === 'leave' ? 'leave' : kind === 'mute' || kind === 'unmute' ? 'mute' : kind === 'deafen' || kind === 'undeafen' ? 'deafen' : 'screen'
  if (preferences.sounds === false || preferences.eventSounds?.[category] === false || preferences.soundVolume === 0) return
  const notes = sounds[kind]
  const audio = notes && prepareCallSounds()
  if (!audio) return
  const start = audio.currentTime
  for (const [frequency, offset] of notes) {
    const oscillator = audio.createOscillator()
    const volume = audio.createGain()
    const at = start + offset
    oscillator.type = kind.startsWith('screen') ? 'triangle' : 'sine'
    oscillator.frequency.setValueAtTime(frequency, at)
    volume.gain.setValueAtTime(0.0001, at)
    volume.gain.exponentialRampToValueAtTime(0.035 * Math.max(0.001, Number(preferences.soundVolume ?? 60) / 60), at + 0.012)
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.14)
    oscillator.connect(volume)
    volume.connect(audio.destination)
    oscillator.start(at)
    oscillator.stop(at + 0.15)
    oscillator.onended = () => { oscillator.disconnect(); volume.disconnect() }
  }
}
