export const betaAccountsKey = 'polcord.beta-accounts'

export function readBetaAccounts(storage = globalThis.localStorage) {
  try {
    const rows = JSON.parse(storage?.getItem(betaAccountsKey) || '[]')
    return Array.isArray(rows) ? rows.filter((item) => item?.username && item?.id) : []
  } catch { return [] }
}

export function betaUserFromUsername(username) {
  const display = String(username || '').trim().slice(0, 40)
  const slug = display.toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  return { id: `beta-${slug}`, username: display, display_name: display, status: 'online' }
}

// Beta accounts use a deterministic, non-deliverable identity only to bridge
// the username-only UI to Supabase Auth. The resulting user is still a real
// auth.users/profile row and therefore receives the same RLS permissions.
export const betaAuthDomain = 'beta.visionx.test'

export function betaAuthCredentials(username) {
  const user = betaUserFromUsername(username)
  if (user.username.length < 2) return { error: 'Use pelo menos 2 caracteres no nome de usuário.' }
  const slug = user.id.replace(/^beta-/, '') || 'user'
  return {
    user,
    email: `beta+${slug}@${betaAuthDomain}`,
    password: `VisionX-Beta-${slug}-2026`,
  }
}

export function betaAccountAction(username, accounts, create = false) {
  const nextUser = betaUserFromUsername(username)
  if (nextUser.username.length < 2) return { error: 'Use pelo menos 2 caracteres no nome de usuário.' }
  const exists = (accounts || []).some((account) => account.id === nextUser.id)
  if (create && exists) return { error: 'Essa conta beta já existe. Entre usando o nome dela.' }
  if (!create && !exists) return { error: 'Conta beta não encontrada. Crie essa conta primeiro.' }
  return { user: (accounts || []).find((account) => account.id === nextUser.id) || nextUser, created: create }
}
