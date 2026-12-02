import { useEffect, useState } from 'react'

const stillAvatarCache = new Map()

function stillAvatar(url) {
  if (!stillAvatarCache.has(url)) stillAvatarCache.set(url, (async () => {
    const response = await fetch(url)
    if (!response.ok) throw new Error('Não foi possível carregar o avatar.')
    const bitmap = await createImageBitmap(await response.blob())
    const side = 256
    const canvas = document.createElement('canvas')
    canvas.width = side
    canvas.height = side
    const context = canvas.getContext('2d')
    // Preenche um quadrado com "cover" centralizado: nunca distorce nem achata o GIF.
    const scale = Math.max(side / bitmap.width, side / bitmap.height)
    const width = bitmap.width * scale
    const height = bitmap.height * scale
    context.drawImage(bitmap, (side - width) / 2, (side - height) / 2, width, height)
    bitmap.close()
    return canvas.toDataURL('image/png')
  })().catch(() => null))
  return stillAvatarCache.get(url)
}

export function useAvatarImage(url = '', freezeGif = true) {
  const needsStill = freezeGif && /\.gif(?:[?#]|$)/i.test(url)
  const [still, setStill] = useState({ source: '', url: null })
  useEffect(() => {
    if (!needsStill) return undefined
    let active = true
    void stillAvatar(url).then((image) => { if (active) setStill({ source: url, url: image }) })
    return () => { active = false }
  }, [url, needsStill])
  return needsStill ? (still.source === url ? still.url : null) : url
}
