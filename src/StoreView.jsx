import { useMemo, useState } from 'react'
import { ArrowRight, Box, ChevronRight, Eye, Heart, Search, ShoppingBag, Sparkles, X } from 'lucide-react'

const products = [
  { id: 'eclipse', name: 'Eclipse', type: 'avatar', label: 'Destaque', price: 'R$ 14,90', description: 'Um anel cósmico em prata e azul lunar.', accent: '#9fc6ff' },
  { id: 'seraph', name: 'Seraph', type: 'avatar', label: 'Coleção celestial', price: 'R$ 19,90', description: 'Asas de luz e fragmentos de estrelas.', accent: '#d9b8ff' },
  { id: 'nebula', name: 'Nebulosa', type: 'effect', label: 'Animado', price: 'R$ 24,90', description: 'Uma aurora de partículas envolve o perfil.', accent: '#a79aff' },
  { id: 'obsidian', name: 'Obsidian', type: 'banner', label: 'Premium', price: 'R$ 9,90', description: 'Camadas de vidro escuro e brilho metálico.', accent: '#b3c5df' },
  { id: 'rose', name: 'Rose Quartz', type: 'avatar', label: 'Animado', price: 'R$ 14,90', description: 'Cristais rosados e uma órbita delicada.', accent: '#f2a9cb' },
  { id: 'celestial', name: 'Celestial Set', type: 'bundle', label: '3 itens', price: 'R$ 34,90', description: 'Decoração, efeito e banner em uma coleção.', accent: '#c9b0ff' },
]

const typeLabels = { avatar: 'Decoração de avatar', effect: 'Efeito de perfil', banner: 'Banner de perfil', bundle: 'Coleção' }

function ProductArt({ product }) {
  return <div className={`pc-store-art pc-store-art-${product.type}`} style={{ '--store-accent': product.accent }} aria-hidden="true">
    <span className="pc-store-orbit orbit-one" /><span className="pc-store-orbit orbit-two" />
    <span className="pc-store-art-core">{product.type === 'bundle' ? <Box size={39} /> : product.type === 'effect' ? <Sparkles size={42} /> : <span className="pc-store-art-gem" />}</span>
    <i className="pc-store-star star-one" /><i className="pc-store-star star-two" /><i className="pc-store-star star-three" />
  </div>
}

export default function StoreView({ profile, onClose, onNotice }) {
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('featured')
  const [wishlist, setWishlist] = useState(() => new Set())
  const [bag, setBag] = useState(() => new Set())

  const visibleProducts = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('pt-BR')
    const list = products.filter((product) => {
      const matchesFilter = filter === 'all' || filter === product.type
      const matchesQuery = !normalized || `${product.name} ${typeLabels[product.type]} ${product.description}`.toLocaleLowerCase('pt-BR').includes(normalized)
      return matchesFilter && matchesQuery
    })
    if (sort === 'low') return [...list].sort((a, b) => Number(a.price.replace(',', '.').replace('R$ ', '')) - Number(b.price.replace(',', '.').replace('R$ ', '')))
    if (sort === 'high') return [...list].sort((a, b) => Number(b.price.replace(',', '.').replace('R$ ', '')) - Number(a.price.replace(',', '.').replace('R$ ', '')))
    return list
  }, [filter, query, sort])

  const toggleWishlist = (id) => setWishlist((current) => {
    const next = new Set(current)
    next.has(id) ? next.delete(id) : next.add(id)
    return next
  })

  const addToBag = (product) => {
    setBag((current) => new Set(current).add(product.id))
    onNotice?.(`${product.name} foi adicionado à sacola.`)
  }

  return <div className="pc-store-shell" role="dialog" aria-modal="true" aria-label="Vision Store">
    <aside className="pc-store-sidebar">
      <div className="pc-store-brand"><span className="pc-store-brand-mark">V</span><strong>Vision Store</strong></div>
      <div className="pc-store-workspace"><span className="pc-store-workspace-icon"><ShoppingBag size={19} /></span><span><b>Vision X</b><small>Eleve sua experiência.</small></span></div>
      <span className="pc-store-label">DESCOBRIR</span>
      <nav className="pc-store-nav" aria-label="Categorias da loja">
        <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}><Sparkles size={17} /> Início</button>
        <button className={filter === 'avatar' ? 'active' : ''} onClick={() => setFilter('avatar')}><span className="pc-store-nav-gem">✦</span> Decorações de avatar</button>
        <button className={filter === 'effect' ? 'active' : ''} onClick={() => setFilter('effect')}><Sparkles size={17} /> Efeitos de perfil</button>
        <button className={filter === 'banner' ? 'active' : ''} onClick={() => setFilter('banner')}><Box size={17} /> Banners</button>
        <button className={filter === 'bundle' ? 'active' : ''} onClick={() => setFilter('bundle')}><Box size={17} /> Coleções</button>
      </nav>
      <span className="pc-store-label pc-store-label-secondary">SUA LOJA</span>
      <nav className="pc-store-nav">
        <button onClick={() => onNotice?.('A lista de desejos ficará disponível com a conta de loja.')}><Heart size={17} /> Lista de desejos <small>{wishlist.size}</small></button>
        <button onClick={() => onNotice?.('Sua coleção aparecerá aqui após adquirir um item.')}><Box size={17} /> Minha coleção</button>
      </nav>
      <div className="pc-store-sidebar-bottom"><button className="pc-store-back" onClick={onClose}><ChevronRight size={17} /> Voltar para o Feed</button><div className="pc-store-account"><span>{(profile?.display_name || profile?.username || 'V').slice(0, 1).toUpperCase()}</span><b>{profile?.display_name || profile?.username || 'Seu perfil'}</b></div></div>
    </aside>
    <section className="pc-store-main">
      <header className="pc-store-header"><div className="pc-store-breadcrumb"><span>Vision X</span><ChevronRight size={14} /><b>Loja</b></div><div className="pc-store-header-actions"><label className="pc-store-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar na loja..." aria-label="Buscar na loja" /></label><button type="button" className="pc-store-header-button" aria-label="Lista de desejos" onClick={() => onNotice?.(`${wishlist.size} item(ns) na lista de desejos.`)}><Heart size={18} /></button><button type="button" className="pc-store-header-button pc-store-bag" aria-label="Sacola" onClick={() => onNotice?.(`${bag.size} item(ns) na sacola.`)}><ShoppingBag size={18} />{bag.size > 0 && <span>{bag.size}</span>}</button><button type="button" className="pc-store-close" onClick={onClose} aria-label="Fechar loja"><X size={19} /></button></div></header>
      <main className="pc-store-content">
        <div className="pc-store-intro"><div><span className="pc-store-eyebrow"><i /> A SUA IDENTIDADE, DO SEU JEITO</span><h1>Vision Store<span>.</span></h1><p>Descubra novas formas de se expressar no Vision X.</p></div><button className="pc-store-outline" onClick={() => onNotice?.('Sua coleção aparecerá aqui após adquirir um item.')}><Box size={16} /> Minha coleção</button></div>
        <section className="pc-store-hero"><div className="pc-store-hero-copy"><span className="pc-store-hero-kicker"><Sparkles size={14} /> VISION X PLUS <i /> MEMBERSHIP</span><h2>Além do<br /><em>extraordinário.</em></h2><p>Personalize seu perfil, desbloqueie benefícios exclusivos e conecte-se em alta qualidade.</p><button className="pc-store-primary" onClick={() => onNotice?.('O Vision X Plus estará disponível em breve.')} >Conhecer o Plus <ArrowRight size={16} /></button></div><div className="pc-store-hero-art"><span className="pc-store-hero-orb" /><span className="pc-store-hero-x">X</span><small>THE PREMIUM EXPERIENCE <b>01 / VX</b></small></div></section>
        <section className="pc-store-catalog"><div className="pc-store-section-head"><div><span className="pc-store-eyebrow">CURADORIA VISION X</span><h2>{filter === 'all' ? 'Explore sua identidade' : typeLabels[filter]}</h2></div><select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Ordenar produtos"><option value="featured">Em destaque</option><option value="low">Menor preço</option><option value="high">Maior preço</option></select></div><div className="pc-store-filters"><button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>Todos os itens</button><button className={filter === 'avatar' ? 'active' : ''} onClick={() => setFilter('avatar')}>Decorações</button><button className={filter === 'effect' ? 'active' : ''} onClick={() => setFilter('effect')}>Efeitos de perfil</button><button className={filter === 'banner' ? 'active' : ''} onClick={() => setFilter('banner')}>Banners</button><button className={filter === 'bundle' ? 'active' : ''} onClick={() => setFilter('bundle')}>Coleções</button></div><div className="pc-store-products">{visibleProducts.length ? visibleProducts.map((product) => <article className="pc-store-product" key={product.id}><ProductArt product={product} /><span className="pc-store-tag">{product.label}</span><button className={`pc-store-favorite ${wishlist.has(product.id) ? 'active' : ''}`} onClick={() => toggleWishlist(product.id)} aria-label={`${wishlist.has(product.id) ? 'Remover' : 'Adicionar'} ${product.name} dos favoritos`} aria-pressed={wishlist.has(product.id)}><Heart size={16} /></button><div className="pc-store-product-info"><span>{typeLabels[product.type]}</span><h3>{product.name}</h3><p>{product.description}</p><footer><strong>{product.price}<small>Compra única</small></strong><button onClick={() => addToBag(product)}><Eye size={15} /> Prévia</button></footer></div></article>) : <div className="pc-store-empty">Nenhum item encontrado nesta seção.</div>}</div></section>
        <footer className="pc-store-footer"><span>VISION X · STORE / BETA</span><span>Protótipo visual — valores ilustrativos, sem pagamentos reais.</span></footer>
      </main>
    </section>
  </div>
}
