import { useEffect, useState } from 'react'

const stillAvatarCache = new Map()

function stillAvatar(url) {
  if (!stillAvatarCache.has(url)) stillAvatarCache.set(url, (async () => {
    const response = await fetch(url)
    if (!response.ok) throw new Error('Não foi possível carregar o avatar.')
    const bitmap = await createImageBitmap(await response.blob())
    const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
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
