// O Realtime do Supabase não inclui `old` completo em UPDATE (REPLICA IDENTITY DEFAULT).
// Sem a checagem em `old`, cada heartbeat de call_peers parecia um novo participante.
export const isPeerJoinEvent = (eventType, row, old) => eventType === 'INSERT'
  || (eventType === 'UPDATE' && Boolean(row?.joined_at) && Boolean(old?.joined_at) && row.joined_at !== old.joined_at)
