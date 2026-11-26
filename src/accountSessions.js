// Only the active Supabase session uses its existing persistent auth storage.
// Other accounts remain available until this page is reloaded.
let accounts = []

export function readAccounts() {
  return accounts.map((entry) => ({ ...entry }))
}

export function rememberAccount(session, profile) {
  if (!session?.user?.id || !session.access_token || !session.refresh_token) return readAccounts()
  const previous = readAccounts()
  const old = previous.find((entry) => entry.id === session.user.id)
  const entry = {
    id: session.user.id,
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    name: profile?.display_name || profile?.username || old?.name || session.user.user_metadata?.display_name || session.user.user_metadata?.username || session.user.email?.split('@')[0] || 'Usuário',
    avatarUrl: profile?.avatar_url ?? old?.avatarUrl ?? '',
  }
  accounts = [...previous.filter((item) => item.id !== entry.id), entry]
  return readAccounts()
}

export function forgetAccount(id) {
  accounts = readAccounts().filter((entry) => entry.id !== id)
  return readAccounts()
}
