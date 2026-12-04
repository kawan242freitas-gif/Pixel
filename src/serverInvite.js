export function inviteCodeFromText(value) {
  const match = String(value || '').match(/(?:https?:\/\/[^\s/]+)?\/invite\/([A-Za-z0-9_-]+)/i)
  return match?.[1] || null
}

export async function fetchInvitePreview(client, code) {
  if (!client || !code) return { unavailable: true, code }
  const { data, error } = await client.rpc('get_server_invite_preview', { invite_code: code })
  if (error || !data?.[0]) return { unavailable: true, code }
  return data[0]
}

export function serverInviteIsMember(preview, servers) {
  return Boolean(preview?.is_member || (preview?.server_id && servers?.some((item) => item?.id === preview.server_id)))
}
