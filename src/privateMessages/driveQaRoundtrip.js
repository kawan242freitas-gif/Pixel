import { generateBackupRecoveryKey } from './backup.js'
import { restoreDriveTestBackup, uploadDriveTestBackup } from './driveBackup.js'

const testAccount = '00000000-0000-4000-8000-000000000117'
export const dummyMessages = Object.freeze([
  Object.freeze({ label: 'DM fictícia', text: 'Lembra de levar pipoca para a sessão!' }),
  Object.freeze({ label: 'Canal fictício', text: 'Sessão de teste às oito.' }),
])
const fixture = new TextEncoder().encode(JSON.stringify({ version:1, kind:'vision-x-backup-qa', messages:dummyMessages }))
const receiptFormat = /^VXQA1\.([A-Za-z0-9_-]{1,200})\.((?:[a-fA-F0-9]{8}-){7}[a-fA-F0-9]{8})$/

export async function saveDummyBackup({ accessToken, signal, fetchFn }) {
  const recoveryKey = generateBackupRecoveryKey()
  const { id } = await uploadDriveTestBackup({ accessToken, accountId:testAccount, payload:fixture, recoveryKey, signal, fetchFn })
  return 'VXQA1.' + id + '.' + recoveryKey
}

export async function restoreDummyBackup({ receipt, accessToken, signal, fetchFn }) {
  const match = receiptFormat.exec(receipt.trim())
  if (!match) throw new Error('Cole o código completo do backup fictício, começando com VXQA1.')
  const [, fileId, recoveryKey] = match
  const bytes = await restoreDriveTestBackup({ accessToken, fileId, accountId:testAccount, recoveryKey, signal, fetchFn })
  try {
    if (bytes.length !== fixture.length || !fixture.every((part,index) => part === bytes[index])) throw new Error('O backup não corresponde às mensagens fictícias esperadas.')
    return dummyMessages
  } finally { bytes.fill(0) }
}
