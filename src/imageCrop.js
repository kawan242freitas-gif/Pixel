// Recorte quadrado usado pelo editor de emojis: o mesmo resultado aparece na moldura e nas prévias.
export function renderCrop(source, scale = 1, offset = { x: 0, y: 0 }, frameSize = 180, outputSize = 128, mode = 'contain') {
  return new Promise((resolve) => {
    if (!source) { resolve(null); return }
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = outputSize
      const context = canvas.getContext('2d')
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      const fit = outputSize / (mode === 'cover' ? Math.min(image.width, image.height) : Math.max(image.width, image.height))
      const draw = fit * Math.max(1, scale)
      const width = image.width * draw
      const height = image.height * draw
      const factor = outputSize / frameSize
      const wantedX = (outputSize - width) / 2 + (offset.x || 0) * factor
      const wantedY = (outputSize - height) / 2 + (offset.y || 0) * factor
      const x = width >= outputSize ? Math.min(0, Math.max(outputSize - width, wantedX)) : wantedX
      const y = height >= outputSize ? Math.min(0, Math.max(outputSize - height, wantedY)) : wantedY
      context.drawImage(image, x, y, width, height)
      resolve(canvas.toDataURL('image/png'))
    }
    image.onerror = () => resolve(null)
    image.src = source
  })
}

export function dataUrlToFile(dataUrl, name = 'crop.png') {
  if (!dataUrl?.startsWith('data:')) return null
  const [header, body] = dataUrl.split(',')
  const mime = header.match(/:(.*?);/)?.[1] || 'image/png'
  const bytes = atob(body)
  const array = new Uint8Array(bytes.length)
  for (let index = 0; index < bytes.length; index += 1) array[index] = bytes.charCodeAt(index)
  return new File([array], name, { type: mime })
}
