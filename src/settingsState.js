export const settingsKey = 'polcord.settings.v1'
const defaults = {
  dmAudience: 'anyone', friendRequests: true, wallpaper: 'none', wallpaperUrl: '',
  showServerTheme: true, theme: 'mono-black', textSize: 100, density: 'comfortable',
  chatFrames: 'hover', motion: 'system', clock24: true, spellcheck: true,
  systemNotifications: false, mentionsOnly: false, sounds: true, soundVolume: 60, sound: 'bubble',
  inAppAlerts: true, eventSounds: {}, microphoneId: '', speakerId: '', cameraId: '', microphoneGain: 100,
  autoGain: true, echoCancellation: true, noiseSuppression: true, screenResolution: '720',
  screenFps: 30, screenOptimize: 'motion', shareScreenAudio: false, pushToTalk: false,
  activityEnabled: true, activityCustomGames: [],
}

export function readSettings() {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(settingsKey) || '{}') } }
  catch { return { ...defaults } }
}

export function applySettings(settings) {
  const root = document.documentElement
  if (settings.theme === 'mono-black') root.removeAttribute('data-theme')
  else root.dataset.theme = settings.theme
  root.dataset.pcDensity = settings.density
  root.dataset.pcFrames = settings.chatFrames
  root.dataset.motion = settings.motion
  root.style.setProperty('--pc-message-font-size', `${Math.round(14 * settings.textSize / 100)}px`)
  root.style.setProperty('--pc-wallpaper', settings.wallpaperUrl ? `url("${settings.wallpaperUrl.replaceAll('"', '%22')}")` : settings.wallpaper === 'none' ? 'none' : `var(--pc-wallpaper-${settings.wallpaper})`)
}

export function playSettingsSound(name = 'bubble', volume = 60) {
  if (!volume) return
  const AudioContext = window.AudioContext || window.webkitAudioContext
  if (!AudioContext) return
  const context = new AudioContext()
  const notes = {
    bubble: [720, 980], breeze: [440, 660, 880], crystal: [880, 1320, 1760],
    classic: [520, 680], spooky: [410, 350, 290],
  }[name] || [720, 980]
  notes.forEach((frequency, index) => {
    const oscillator = context.createOscillator(), gain = context.createGain()
    oscillator.type = name === 'spooky' ? 'triangle' : 'sine'
    oscillator.frequency.value = frequency
    const start = context.currentTime + index * .12
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume / 100 * .065, start + .015)
    gain.gain.exponentialRampToValueAtTime(.001, start + .22)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(start)
    oscillator.stop(start + .23)
  })
  window.setTimeout(() => context.close(), notes.length * 120 + 500)
}
