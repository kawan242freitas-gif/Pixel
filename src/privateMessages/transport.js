import { chatContext, fingerprint, openMessage, sealMessage } from './envelopes.js'
import { createPrivateHistory } from './history.js'
import { openDeviceStore } from './deviceStore.js'

export async function createPilot({ accountId, client, indexedDB }) {
  const devices = await openDeviceStore(accountId, indexedDB)
  const history = createPrivateHistory({ accountId, indexedDB })
  const me = devices.identity
  async function rpc(action, args) {
    const {data,error} = await client.rpc('private_pilot_' + action,args)
    if (error) throw new Error(error.message)
    return data
  }
  await rpc('register', { device: me.id, enc: me.encryption_key, sig: me.signing_key })
  const ownCode = await fingerprint(me)
  return {
    id: me.id, ownCode, history,
    async roster(kind, scope) {
      chatContext(kind,accountId,scope)
      const rows = await rpc('roster', { mode:kind, scope })
      const pins = await devices.pins()
      return Promise.all(rows.map(async row => {
        const code = await fingerprint(row)
        return { ...row, code, verified: row.id === me.id ? code === ownCode : pins[row.id] === code }
      }))
    },
    async verify(row, code) {
      const expected = await fingerprint(row)
      if (code.trim() !== expected) throw new Error('O código não confere. Compare com a pessoa por outro meio.')
      await devices.pin(row.id,expected)
    },
    async send(kind, scope, text) {
      const roster = await this.roster(kind,scope)
      if (!roster.some(row => row.id === me.id && row.verified)) throw new Error('Não foi possível verificar seu aparelho.')
      const peers = roster.filter(row => row.id !== me.id)
      if (!peers.length || peers.length > 32 || peers.some(peer => !peer.verified)
        || (kind === 'dm' && !peers.some(peer => peer.account_id === scope))) throw new Error('Verifique todos os aparelhos antes de enviar.')
      if (typeof text !== 'string' || !text.trim() || text.length > 4000) throw new Error('Digite uma mensagem de até 4.000 caracteres.')
      const msg = { id:crypto.randomUUID(), chat:chatContext(kind,accountId,scope), text, sentAt:Date.now() }
      const packets = await Promise.all(peers.map(async peer => ({ recipient:peer.id,envelope:await sealMessage(me,peer,msg) })))
      await rpc('send',{ device:me.id,msg:msg.id,mode:kind,scope,packets })
      await history.save({ id: msg.id, sender:accountId, recipient:scope, kind, text:msg.text, sentAt:msg.sentAt })
    },
    async sync() {
      const rows = await rpc('pull',{ device:me.id })
      const pins = await devices.pins()
      const unverified = new Map()
      let failed = 0, delivered = 0
      for (const row of rows) {
        const sender = { id:row.sender_device,account_id:row.sender_account,signing_key:row.signing_key,encryption_key:row.encryption_key }
        try {
          const code = await fingerprint(sender)
          if (pins[sender.id] !== code) { unverified.set(sender.id,sender); continue }
          const plain = await openMessage(me,sender,row)
          await history.save(plain)
          await rpc('ack',{ device:me.id,sender:sender.id,msg:row.message_id })
          delivered++
        } catch { failed++ }
      }
      return { unverified:[...unverified.values()], failed, delivered }
    },
    revoke: device => rpc('revoke',{ device }),
  }
}
