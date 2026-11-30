import { memo } from 'react'
import { Search } from 'lucide-react'
import './search-bar.css'

// Barra de pesquisa estável: componente de módulo (não é recriado a cada render),
// controlado por value/onValueChange. Use em vez de <input> solto para não perder o foco.
const SearchBar = memo(function SearchBar({
  value,
  onValueChange,
  placeholder = 'Buscar',
  className = '',
  icon = true,
  ...props
}) {
  const input = <input {...props} className={className} value={value ?? ''} placeholder={placeholder} onChange={(event) => onValueChange?.(event.target.value)} />
  if (!icon) return input
  return <span className={`pc-searchbar ${className ? 'has-input-class' : ''}`}><Search size={16} aria-hidden="true" />{input}</span>
})

export default SearchBar
