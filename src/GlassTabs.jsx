import { useLayoutEffect, useRef, useState } from 'react'
import './glass-tabs.css'

// Porta do componente Tabs do glasscn.app: cápsula de vidro com pílula deslizante.
export default function GlassTabs({ value, onChange, items = [], className = '' }) {
  const listRef = useRef(null)
  const [indicator, setIndicator] = useState({ x: 0, width: 0, ready: false })

  useLayoutEffect(() => {
    const list = listRef.current
    const active = list?.querySelector('[data-state="active"]')
    if (!list || !active) { setIndicator((current) => ({ ...current, ready: false })); return }
    const box = list.getBoundingClientRect()
    const target = active.getBoundingClientRect()
    setIndicator({ x: target.left - box.left, width: target.width, ready: true })
  }, [value, items])

  return <div className={`gc-tabs ${className}`} ref={listRef} role="tablist" aria-label="Controles da chamada">
    <span className="gc-tabs-indicator" aria-hidden="true" style={{ transform: `translateX(${indicator.x}px)`, width: indicator.width, opacity: indicator.ready ? 1 : 0 }} />
    {items.map((item) => <button
      key={item.value}
      type="button"
      role="tab"
      aria-selected={value === item.value}
      aria-label={item.title}
      title={item.title}
      disabled={item.disabled}
      data-state={value === item.value ? 'active' : 'inactive'}
      className={`gc-tabs-trigger ${item.tone ? `tone-${item.tone}` : ''}`}
      onClick={() => onChange?.(item.value)}
    >{item.icon}</button>)}
  </div>
}
