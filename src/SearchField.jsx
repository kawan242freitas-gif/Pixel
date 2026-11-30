import { useId, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import './search-field.css'

// Porta do SearchField do glasscn.app para React/CSS puro.
export default function SearchField({
  value,
  defaultValue = '',
  onValueChange,
  placeholder = 'Buscar',
  className = '',
  cancelLabel = 'Cancelar',
  showCancel = 'auto',
  onSubmit,
  suggestions = [],
  onSuggestionSelect,
  'aria-label': ariaLabel,
}) {
  const [inner, setInner] = useState(defaultValue)
  const [focused, setFocused] = useState(false)
  const [active, setActive] = useState(-1)
  const inputRef = useRef(null)
  const listId = useId()
  const text = value ?? inner
  const listOpen = focused && suggestions.length > 0
  const cancel = showCancel === 'always' || (showCancel === 'auto' && focused)

  const setValue = (next) => { setInner(next); onValueChange?.(next) }
  const clear = () => { setValue(''); setActive(-1); inputRef.current?.focus() }
  const finish = () => { setValue(''); setActive(-1); inputRef.current?.blur() }
  const pick = (item) => { const val = typeof item === 'string' ? item : item.value; setValue(val); setActive(-1); onSuggestionSelect?.(val) }

  return <div className={`gsf ${className}`} data-slot="search-field">
    <div className="gsf-control">
      <Search className="gsf-icon" size={17} aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        aria-label={ariaLabel || placeholder}
        placeholder={placeholder}
        value={text}
        role={suggestions.length ? 'combobox' : undefined}
        aria-expanded={suggestions.length ? listOpen : undefined}
        aria-controls={suggestions.length ? listId : undefined}
        aria-activedescendant={listOpen && active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(event) => { setValue(event.target.value); setActive(-1) }}
        onFocus={() => setFocused(true)}
        onBlur={() => { setFocused(false); setActive(-1) }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && listOpen) { setActive((i) => (i + 1) % suggestions.length); event.preventDefault() }
          else if (event.key === 'ArrowUp' && listOpen) { setActive((i) => (i - 1 + suggestions.length) % suggestions.length); event.preventDefault() }
          else if (event.key === 'Enter') { if (listOpen && active >= 0) pick(suggestions[active]); else onSubmit?.(text); event.preventDefault() }
          else if (event.key === 'Escape') { if (text) clear(); else finish(); event.preventDefault() }
        }}
      />
      {text && <button type="button" className="gsf-clear" aria-label="Limpar busca" onMouseDown={(event) => event.preventDefault()} onClick={clear}><X size={14} /></button>}
    </div>
    {cancel && <button type="button" className="gsf-cancel" onMouseDown={(event) => event.preventDefault()} onClick={finish}>{cancelLabel}</button>}
    {listOpen && <ul className="gsf-suggestions" id={listId} role="listbox" aria-label="Sugestões">
      {suggestions.map((item, index) => {
        const val = typeof item === 'string' ? item : item.value
        const label = typeof item === 'string' ? item : item.label
        return <li key={val} id={`${listId}-${index}`} role="option" aria-selected={index === active} onMouseDown={(event) => event.preventDefault()} onPointerMove={() => setActive(index)} onClick={() => pick(item)}>{label}</li>
      })}
    </ul>}
  </div>
}
