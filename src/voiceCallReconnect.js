export const isPeerJoinEvent = (eventType, row, old) => eventType === 'INSERT'
  || (eventType === 'UPDATE' && Boolean(row?.joined_at) && row.joined_at !== old?.joined_at)
