import { test } from 'node:test'
import assert from 'node:assert/strict'
import { directExpressionAsset, parseDirectContent, selectRecentDirectMessages, summarizeRecentDirectMessages, updateDirectDraft } from './directContent.js'

test('newest messages survive a 500-row cutoff in a 640-message DM', () => {
  const rows = Array.from({ length: 640 }, (_, i) => ({
    id: String(i).padStart(4, '0'),
    created_at: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(),
  }))
  const orders = []
  const query = {
    order(column, { ascending }) { orders.push([column, ascending]); return this },
    limit(n) {
      return [...rows].sort((a, b) => {
        for (const [key, ascending] of orders) {
          const cmp = a[key].localeCompare(b[key])
          if (cmp) return ascending ? cmp : -cmp
        }
        return 0
      }).slice(0, n)
    },
  }
  const timeline = selectRecentDirectMessages(query).reverse()
  assert.equal(timeline[0].id, '0140')
  assert.equal(timeline.at(-1).id, '0639')
  assert.deepEqual(orders, [['created_at', false], ['id', false]])
})

test('conversation summary keeps newest preview and counts unread in fallback window', () => {
  const message = (id, sender, recipient, read_at) => ({
    id, sender_id: sender, recipient_id: recipient, content: id, created_at: id, read_at,
  })
  const summaries = summarizeRecentDirectMessages([
    message('05', 'self', 'a', null), message('04', 'b', 'self', null),
    message('03', 'a', 'self', 'read'), message('02', 'a', 'self', null),
    message('01', 'a', 'self', null),
  ], 'self')
  assert.deepEqual(summaries.map(row => [row.peer_id, row.last_content, row.unread_count]), [
    ['a', '05', 2], ['b', '04', 1],
  ])
})

test('preserves text and multiple expressions in their original order', () => {
  const sticker = '[[polcord-expression|sticker||Estrela|p%2Fa.png]]'
  const emoji = '[[polcord-expression|emoji||Lua|p%2Fb.png]]'
  const parts = parseDirectContent(`Hoje ${sticker} e ${emoji} amanhã`)
  assert.deepEqual(parts.map(p => p.text ?? p.expression.name), ['Hoje ', 'Estrela', ' e ', 'Lua', ' amanhã'])
  assert.equal(parts[1].expression.storagePath, 'p/a.png')
  assert.equal(parseDirectContent(sticker).length, 1)
})

test('malformed encodings remain literal and do not suppress the rest of the message', () => {
  const broken = '[[polcord-expression|sticker||%ZZ|p.png]]'
  const good = '[[polcord-expression|sticker||Estrela|p.png]]'
  const parts = parseDirectContent(`${broken} ${good} fim`)
  assert.equal(parts[0].text, `${broken} `)
  assert.equal(parts[1].expression.name, 'Estrela')
  assert.equal(parts[2].text, ' fim')
})

test('does not load image URLs outside the configured Supabase origin or expression bucket', () => {
  const origin = 'https://qa.example'
  const good = `${origin}/storage/v1/object/sign/server-stickers/folder/a.png?token=demo`
  assert.equal(directExpressionAsset({ type: 'sticker', url: good }, origin).url, good)
  assert.equal(directExpressionAsset({ type: 'emoji', url: good }, origin), null)
  assert.equal(directExpressionAsset({ type: 'sticker', url: good.replace('qa.example', 'other.example') }, origin), null)
  assert.deepEqual(directExpressionAsset({ type: 'sticker', storagePath: 'f/a.png', url: 'https://other.example/img' }, origin),
    { bucket: 'server-stickers', path: 'f/a.png', url: '' })
})

test('switching contacts keeps separate drafts, including when a send finishes later', () => {
  let drafts = updateDirectDraft({}, 'a', 'Para A')
  assert.equal(drafts.b, undefined)
  drafts = updateDirectDraft(drafts, 'b', 'Para B')
  const cleared = updateDirectDraft(drafts, 'a', '', 'Para A')
  assert.deepEqual(cleared, { b: 'Para B' })
  const edited = updateDirectDraft(drafts, 'a', value => value + ' editado')
  assert.equal(updateDirectDraft(edited, 'a', '', 'Para A'), edited)
})
