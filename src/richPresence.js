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
export function detectedGame(processes, customGames = []) {
  const running = new Set((Array.isArray(processes) ? processes : []).map(normalized))
  for (const item of Array.isArray(customGames) ? customGames : []) {
    if (running.has(normalized(item?.process)) && typeof item?.name === 'string' && item.name.trim()) return item.name.trim().slice(0, 80)
  }
  return knownGames.find(([process]) => running.has(process))?.[1] || ''
}

export function activeActivity(profile, now = Date.now()) {
  if (!profile?.activity_name || profile.status === 'invisible') return null
  const updated = new Date(profile.activity_updated_at).getTime()
  if (!Number.isFinite(updated) || now - updated > 120_000) return null
  return { name: profile.activity_name, details: profile.activity_details || '', startedAt: profile.activity_started_at }
}

export function useRichPresence(userId, status, setProfile, setMembers) {
  useEffect(() => {
    const desktop = window.polcordDesktop
    if (!supabase || !userId || typeof desktop?.listRunningProcesses !== 'function') return
    let cancelled = false, busy = false, lastName = null, lastSent = 0, startedAt = null
    const poll = async () => {
      if (cancelled || busy) return
      busy = true
      try {
        const settings = readSettings()
        const enabled = settings.activityEnabled && status !== 'invisible'
        const processes = enabled ? await desktop.listRunningProcesses() : []
        if (cancelled) return
        const name = enabled ? detectedGame(processes, settings.activityCustomGames) : ''
        if (name === lastName && Date.now() - lastSent < 55_000) return
        if (name !== lastName) startedAt = name ? new Date().toISOString() : null
        const updatedAt = name ? new Date().toISOString() : null
        const patch = { activity_name: name || null, activity_details: name ? `Jogando ${name}` : null, activity_started_at: startedAt, activity_updated_at: updatedAt }
        const { error } = await supabase.from('profiles').update(patch).eq('id', userId)
        if (error || cancelled) return
        lastName = name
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
