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
    channel.on('presence', { event: 'sync' }, () => setOnlineUserIds(presenceUserIds(channel.presenceState())))
      .subscribe((status) => { if (status === 'SUBSCRIBED') void channel.track({ user_id: userId, online_at: new Date().toISOString() }) })
    return () => { void channel.untrack(); void client.removeChannel(channel) }
  }, [client, userId])
  return onlineUserIds
}
