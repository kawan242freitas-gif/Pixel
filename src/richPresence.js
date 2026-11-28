import { useEffect } from 'react'
import { supabase } from './supabase'
import { readSettings } from './SettingsPanel.jsx'

const knownGames = [
  ['valorant-win64-shipping', 'VALORANT'], ['fortniteclient-win64-shipping', 'Fortnite'],
  ['gta5_enhanced', 'Grand Theft Auto V'], ['gta5', 'Grand Theft Auto V'],
  ['robloxplayerbeta', 'Roblox'], ['minecraft.windows', 'Minecraft'],
  ['league of legends', 'League of Legends'], ['leagueclient', 'League of Legends'],
  ['fivem', 'FiveM'], ['redm', 'RedM'], ['rustclient', 'Rust'],
  ['cs2', 'Counter-Strike 2'], ['r5apex', 'Apex Legends'],
  ['so tf', 'Sons of the Forest'], ['sotf', 'Sons of the Forest'],
  ['genshinimpact', 'Genshin Impact'], ['overwatch', 'Overwatch 2'],
  ['eldenring', 'Elden Ring'], ['rocketleague', 'Rocket League'],
  ['fallguys_client_game', 'Fall Guys'], ['helldivers2', 'Helldivers 2'],
]

const normalized = value => String(value || '').trim().toLowerCase().replace(/\.exe$/, '')
const variableProcessPrefixes = new Set(['fivem', 'redm'])
const processMatches = (expected, actual) => actual === expected || (variableProcessPrefixes.has(expected) && actual.startsWith(`${expected}_`))
export function detectedGame(processes, customGames = []) {
  const running = new Set((Array.isArray(processes) ? processes : []).map(normalized))
  for (const item of Array.isArray(customGames) ? customGames : []) {
    const expected = normalized(item?.process)
    if ([...running].some(actual => processMatches(expected, actual)) && typeof item?.name === 'string' && item.name.trim()) return item.name.trim().slice(0, 80)
  }
  return knownGames.find(([process]) => [...running].some(actual => processMatches(process, actual)))?.[1] || ''
}

function iconPath(id, name) {
  return id + '/game-icons/' + Array.from(new TextEncoder().encode(name), b => b.toString(16).padStart(2, '0')).join('') + '.png'
}
export function activityIcon(profile) {
  if (!profile?.activity_name) return null
  if (profile.activity_name === 'Rust') return '/rust-activity.png'
  return supabase?.storage.from('avatars').getPublicUrl(iconPath(profile.id, profile.activity_name)).data.publicUrl
}
export function activeActivity(profile, now = Date.now()) {
  if (!profile?.activity_name || profile.status === 'invisible') return null
  const updated = new Date(profile.activity_updated_at).getTime()
  if (!Number.isFinite(updated) || now - updated > 120_000) return null
  return { name: profile.activity_name, away: profile.activity_details === 'Ausente', startedAt: profile.activity_started_at, icon: activityIcon(profile) }
}

export function useRichPresence(userId, status, setProfile, setMembers) {
  useEffect(() => {
    const desktop = window.polcordDesktop
    if (!supabase || !userId || typeof desktop?.listRunningProcesses !== 'function') return
    let cancelled = false, busy = false, lastName = null, lastSent = 0, startedAt = null, backgroundSince = null, lastAway = false
    const collected = new Set()
    const poll = async () => {
      if (cancelled || busy) return
      busy = true
      try {
        const settings = readSettings()
        const enabled = settings.activityEnabled && status !== 'invisible'
        const processes = enabled ? await desktop.listRunningProcesses() : []
        if (cancelled) return
        const name = enabled ? detectedGame(processes, settings.activityCustomGames) : ''
        const source = name ? processes.find(proc => detectedGame([proc], settings.activityCustomGames) === name) : null
        const foreground = name && typeof desktop.foregroundProcess === 'function' ? await desktop.foregroundProcess() : null
        if (cancelled) return
        const now = Date.now()
        const canTrackForeground = typeof foreground === 'string' && foreground.length > 0
        const gameInForeground = canTrackForeground && (normalized(source) === normalized(foreground) || detectedGame([foreground], settings.activityCustomGames) === name)
        if (name !== lastName) {
          startedAt = name ? new Date(now).toISOString() : null
          backgroundSince = name && canTrackForeground && !gameInForeground ? now : null
        } else if (!name || !canTrackForeground || gameInForeground) backgroundSince = null
        else if (backgroundSince === null) backgroundSince = now
        const away = !!(name && backgroundSince !== null && now - backgroundSince >= 10 * 60_000)
        if (name === lastName && away === lastAway && now - lastSent < 55_000) return
        if (name && desktop.gameIcon && !collected.has(name)) {
          try {
            const image = await desktop.gameIcon(source)
            if (image?.startsWith('data:image/png;base64,') && !cancelled) {
              const blob = await (await fetch(image)).blob()
              const { error } = await supabase.storage.from('avatars').upload(iconPath(userId, name), blob, { contentType: 'image/png' })
              if (!error || String(error.statusCode) === '409') collected.add(name)
            }
          } catch { /* O jogo ainda pode aparecer sem imagem. */ }
          if (cancelled) return
        }
        const updatedAt = name ? new Date().toISOString() : null
        const patch = { activity_name: name || null, activity_details: name ? (away ? 'Ausente' : 'Jogando') : null, activity_started_at: startedAt, activity_updated_at: updatedAt }
        const { error } = await supabase.from('profiles').update(patch).eq('id', userId)
        if (error || cancelled) return
        lastName = name
        lastAway = away
        lastSent = Date.now()
        setProfile(current => current?.id === userId ? { ...current, ...patch } : current)
        setMembers(current => current.map(member => member.user_id === userId ? { ...member, profiles: { ...member.profiles, ...patch } } : member))
      } catch { /* A detecção será tentada de novo no próximo ciclo. */ }
      finally { busy = false }
    }
    void poll()
    const timer = window.setInterval(poll, 15_000)
    const onSettings = () => { void poll() }
    window.addEventListener('polcord-settings-change', onSettings)
    return () => { cancelled = true; window.clearInterval(timer); window.removeEventListener('polcord-settings-change', onSettings) }
  }, [userId, status, setProfile, setMembers])
}
