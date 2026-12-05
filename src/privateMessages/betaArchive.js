import { betaAuthDomain } from '../betaAccounts.js'
import { createPrivateHistory } from './history.js'

const PAGE_LIMIT = 250
export function eligibleForBetaBackup(user, accountId, now = Date.now()) {
  const email = user?.email?.toLowerCase().trim()
  const grant = user?.app_metadata?.vision_backup
  return !!(accountId && user?.id === accountId && user.email_confirmed_at && email
    && !email.endsWith('@' + betaAuthDomain) && !user.user_metadata?.is_beta && !user.user_metadata?.beta_account
    && ['plus','pro'].includes(grant?.plan) && Date.parse(grant?.until) > now)
}

export function createBetaArchive({ client, accountId, startAt, indexedDB }) {
  const local = createPrivateHistory({ accountId, indexedDB, databaseName: 'vision-x-beta-archive-v1' })
  const startTimestamp = Date.parse(startAt)
  if (!Number.isFinite(startTimestamp)) throw new Error('O backup beta está fechado até configurar uma data inicial válida.')
  async function verify() {
    const { data, error } = await client.auth.getUser()
    if (error || !eligibleForBetaBackup(data?.user, accountId)) {
      throw new Error('O backup exige conta com e-mail confirmado e Vision Plus ou Pro ativo.')
    }
  }
  return {
    authorize: verify,
    async list() { await verify(); return local.list() },
    async mergeSnapshot(bytes) {
      if (!(bytes instanceof Uint8Array) || bytes.byteLength > 4 * 1024 * 1024) throw new Error('Histórico de backup inválido.')
      await verify()
      const snapshot = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      if (snapshot?.source !== 'beta-text-v1') throw new Error('Esta cópia não foi criada no beta do Vision X.')
      await local.mergeSnapshot(bytes)
    },
    async exportSnapshot(signal) {
      const since = new Date(startTimestamp).toISOString()
      await verify()
      signal?.throwIfAborted()
      function recent(table, fields, bind = query => query) {
        const query = bind(client.from(table).select(fields)).gte('created_at', since)
          .order('created_at', { ascending: false }).order('id').limit(PAGE_LIMIT + 1)
        return signal ? query.abortSignal(signal) : query
      }
      const [dm, channel] = await Promise.all([
        recent('direct_messages', 'id,sender_id,recipient_id,content,created_at', query =>
          query.or(`sender_id.eq.${accountId},recipient_id.eq.${accountId}`)),
        recent('messages', 'id,author_id,channel_id,content,created_at', query => query.eq('kind', 'text').is('attachment_path',null)),
      ])
      if (dm.error || channel.error) throw new Error('Não foi possível ler o histórico. Nenhuma cópia foi criada.')
      if (!Array.isArray(dm.data) || !Array.isArray(channel.data)) throw new Error('Não foi possível ler o histórico. Nenhuma cópia foi criada.')
      if (dm.data.length > PAGE_LIMIT || channel.data.length > PAGE_LIMIT) {
        throw new Error('O histórico excede o limite de 250 DMs ou 250 mensagens de canais. Nenhuma cópia foi criada.')
      }
      signal?.throwIfAborted()
      await verify()
      const messages = [
        ...dm.data.map(row => ({...row, sender: row.sender_id, recipient: row.recipient_id, kind: 'dm'})),
        ...channel.data.map(row => ({...row, sender: row.author_id, recipient: row.channel_id, kind: 'channel'})),
      ].filter(row => typeof row.content === 'string' && row.content.trim() && row.content.length <= 4000)
        .map(({ id, sender, recipient, kind, content, created_at }) =>
          ({ id, sender, recipient, kind, text: content, sentAt: Date.parse(created_at) }))
      const history = new Map((await local.list()).map(row => [row.id, row]))
      for (const row of messages) if (!history.has(row.id)) history.set(row.id, row)
      const counts = [...history.values()].reduce((result, row) => {
        result[row.kind === 'channel' ? 'channel' : 'dm'] += 1
        return result
      }, { dm: 0, channel: 0 })
      if (counts.dm > PAGE_LIMIT || counts.channel > PAGE_LIMIT) {
        throw new Error('O histórico local excede o limite de 250 DMs ou 250 mensagens de canais. Nenhuma cópia foi criada.')
      }
      return new TextEncoder().encode(JSON.stringify({
        version: 1, account: accountId, source: 'beta-text-v1', messages: [...history.values()],
      }))
    },
  }
}



