import { useEffect, useState } from 'react'

export function presenceUserIds(state) {
  return new Set(Object.entries(state || {}).filter(([, sessions]) => sessions?.length).map(([id]) => id))
}

export function profileWithPresence(profile, onlineUserIds, ownUserId) {
  if (!profile?.id || profile.id === ownUserId || onlineUserIds.has(profile.id)) return profile
  return { ...profile, status: 'invisible' }
}

export function useOnlinePresence(client, userId) {
  const [onlineUserIds, setOnlineUserIds] = useState(() => new Set(userId ? [userId] : []))
  useEffect(() => {
    if (!client || !userId) { setOnlineUserIds(new Set(userId ? [userId] : [])); return undefined }
    const channel = client.channel('polcord:online', { config: { presence: { key: userId } } })
    const syncPresence = () => setOnlineUserIds(presenceUserIds(channel.presenceState()))
    const untrackOnLeave = () => { void channel.untrack() }
    channel.on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence)
      .subscribe((status) => { if (status === 'SUBSCRIBED') void channel.track({ user_id: userId, online_at: new Date().toISOString() }) })
    window.addEventListener('beforeunload', untrackOnLeave)
    window.addEventListener('pagehide', untrackOnLeave)
    return () => {
      window.removeEventListener('beforeunload', untrackOnLeave)
      window.removeEventListener('pagehide', untrackOnLeave)
      void channel.untrack()
      void client.removeChannel(channel)
    }
  }, [client, userId])
  return onlineUserIds
}
