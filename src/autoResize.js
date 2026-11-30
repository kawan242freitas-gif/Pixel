// Aumenta a altura do campo conforme o texto, sem barra de rolagem até o limite da tela.
export function autoResizeTextarea(element, maxHeight = Math.round(window.innerHeight * 0.55)) {
  if (!element) return
  element.style.height = 'auto'
  element.style.height = `${Math.min(element.scrollHeight, maxHeight)}px`
  element.style.overflowY = element.scrollHeight > maxHeight ? 'auto' : 'hidden'
}
