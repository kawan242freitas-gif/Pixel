import { useState } from 'react'
import './glass-input.css'

// Porta do componente GlassInput do websiteglass.com para React puro (sem Tailwind).
// Mantém as props públicas: icon, tint (0–1), radius e todos os atributos de <input>.
export default function GlassInput({ icon, tint = 0.4, radius = 9999, placeholder = 'Buscar…', className = '', onFocus, onBlur, ...props }) {
  const [focused, setFocused] = useState(false)
  const surfaceStyle = { borderRadius: radius }
  const tintStyle = { background: `rgba(70,72,78,${Math.max(0.04, tint * 0.42 + (focused ? 0.1 : 0))})` }
  const backdropStyle = { backdropFilter: `blur(${Math.max(3, 14 * (0.4 + tint * 0.6))}px) saturate(${1 + 0.6 * Math.max(tint, 0.25)})` }
  return <div className={`wg-glass-input ${focused ? 'is-focused' : ''} ${className}`} style={surfaceStyle}>
    <div className="wg-glass-layer" style={backdropStyle} aria-hidden="true" />
    <div className="wg-glass-layer" style={tintStyle} aria-hidden="true" />
    <div className="wg-glass-layer wg-glass-sheen" aria-hidden="true" />
    <div className="wg-glass-content">
      {icon && <span className="wg-glass-icon" aria-hidden="true">{icon}</span>}
      <input
        placeholder={placeholder}
        onFocus={(event) => { setFocused(true); onFocus?.(event) }}
        onBlur={(event) => { setFocused(false); onBlur?.(event) }}
        {...props}
      />
    </div>
  </div>
}
