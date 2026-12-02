export function upsertServerMember(current = [], member) {
  if (!member?.user_id) return current
  const exists = current.some((item) => item.user_id === member.user_id)
  if (!exists) {
    return [...current, { ...member, profiles: member.profiles || {} }]
  }
  return current.map((item) => (
    item.user_id === member.user_id
      ? { ...item, ...member, profiles: member.profiles || item.profiles || {} }
      : item
  ))
}

export function removeServerMember(current = [], userId) {
  if (!userId) return current
  return current.filter((item) => item.user_id !== userId)
}

export function activeServerMembers(members = []) {
  return members.filter((member) => !member?.profiles?.is_unavailable)
}
