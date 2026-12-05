import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Box, Check, Heart, Search, ShoppingBag, Sparkles } from 'lucide-react'

const products = []

const typeLabels = { avatar: 'Decoração de avatar', effect: 'Efeito de perfil', banner: 'Banner de perfil', bundle: 'Coleção' }
const priceValue = (price) => {
  const value = Number(String(price).replace(',', '.').replace('R$ ', ''))
  return Number.isFinite(value) ? value : 0
}
const plans = [
  { id: 'plus', name: 'Vision Plus', price: 'R$ 9,90', description: 'Para quem quer levar o perfil além do essencial.', features: ['Mais personalização para o seu perfil', 'Decorações e efeitos exclusivos', 'Recursos premium no Vision X', 'Benefícios para a comunidade'] },
  { id: 'pro', name: 'Vision Pro', price: 'R$ 19,90', description: 'A experiência completa para quem quer tudo desbloqueado.', features: ['Personalização avançada e ilimitada', 'Acesso antecipado a novidades', 'Efeitos e coleções premium', 'Benefícios exclusivos do Vision Pro'] },
]

function ProductArt({ product }) {
  if (product.assetUrl) return <div className={`pc-store-art pc-store-art-${product.type} pc-store-art-real`} style={{ '--store-accent': product.accent }} aria-hidden="true"><img src={product.assetUrl} alt="" loading="lazy" decoding="async" /></div>
  return <div className={`pc-store-art pc-store-art-${product.type}`} style={{ '--store-accent': product.accent }} aria-hidden="true">
    <span className="pc-store-orbit orbit-one" /><span className="pc-store-orbit orbit-two" />
    <span className="pc-store-art-core">{product.type === 'bundle' ? <Box size={39} /> : product.type === 'effect' ? <Sparkles size={42} /> : <span className="pc-store-art-gem" />}</span>
    <i className="pc-store-star star-one" /><i className="pc-store-star star-two" /><i className="pc-store-star star-three" />
  </div>
}

export default function StoreView({ profile, onClose, onNotice, onAcquire, onActivateMembership }) {
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('featured')
  const [showPlans, setShowPlans] = useState(false)
  const [storePanel, setStorePanel] = useState(null)
  const [planDetails, setPlanDetails] = useState(null)
  const [activatingPlan, setActivatingPlan] = useState('')
  const [acquiredPlan, setAcquiredPlan] = useState(profile?.membership_plan || '')
  useEffect(() => { setAcquiredPlan(profile?.membership_plan || '') }, [profile?.membership_plan])
  const [wishlist, setWishlist] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(`polcord.store.wishlist.${profile?.id || 'local'}`) || '[]')) } catch { return new Set() }
  })
  const [bag, setBag] = useState(() => new Set())
  const [collection, setCollection] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(`polcord.store.collection.${profile?.id || 'local'}`) || '[]')) } catch { return new Set() }
  })

  const visibleProducts = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('pt-BR')
    const list = products.filter((product) => {
      const matchesFilter = filter === 'all' || filter === product.type
      const matchesQuery = !normalized || `${product.name} ${typeLabels[product.type]} ${product.description}`.toLocaleLowerCase('pt-BR').includes(normalized)
      return matchesFilter && matchesQuery
    })
    if (sort === 'low') return [...list].sort((a, b) => priceValue(a.price) - priceValue(b.price))
    if (sort === 'high') return [...list].sort((a, b) => priceValue(b.price) - priceValue(a.price))
    return list
  }, [filter, query, sort])

  const toggleWishlist = (id) => setWishlist((current) => {
    const next = new Set(current)
    next.has(id) ? next.delete(id) : next.add(id)
    localStorage.setItem(`polcord.store.wishlist.${profile?.id || 'local'}`, JSON.stringify([...next]))
    return next
  })

  const addToBag = (product) => {
    setBag((current) => new Set(current).add(product.id))
    onNotice?.(`${product.name} foi adicionado à sacola.`)
  }

  const acquireProduct = (product) => {
    setCollection((current) => {
      const next = new Set(current).add(product.id)
      localStorage.setItem(`polcord.store.collection.${profile?.id || 'local'}`, JSON.stringify([...next]))
      return next
    })
    onAcquire?.(product)
    setStorePanel('collection')
    onNotice?.(`${product.name} foi adquirido e aplicado ao seu perfil.`)
  }

  const wishlistProducts = products.filter((product) => wishlist.has(product.id))
  const bagProducts = products.filter((product) => bag.has(product.id))
  const collectionProducts = products.filter((product) => collection.has(product.id))
  const bagTotal = bagProducts.reduce((total, product) => total + priceValue(product.price), 0)
  const closeStorePanel = () => setStorePanel(null)
  const removeFromBag = (product) => setBag((current) => {
    const next = new Set(current)
    next.delete(product.id)
    return next
  })

  const activatePlan = async (plan) => {
    if (profile?.membership_plan === plan.id) return
    if (!onActivateMembership) {
      onNotice?.('Conecte sua conta para adquirir o Vision Pro.')
      return
    }
    setActivatingPlan(plan.id)
    try {
      const activated = await onActivateMembership(plan.id)
      if (activated) {
        setAcquiredPlan(plan.id)
        setPlanDetails(null)
        onNotice?.(`${plan.name} adquirido e aplicado à sua conta.`)
      }
    } finally {
      setActivatingPlan('')
    }
  }

  const StorePanel = () => {
    if (!storePanel) return null
    const isCheckout = storePanel === 'checkout'
    const isCollection = storePanel === 'collection'
    const items = storePanel === 'wishlist' ? wishlistProducts : isCollection ? collectionProducts : bagProducts
    return <div className="pc-store-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeStorePanel() }}>
      <section className="pc-store-panel" role="dialog" aria-modal="true" aria-label={isCheckout ? 'Finalizar compra' : storePanel === 'wishlist' ? 'Produtos favoritos' : isCollection ? 'Minha coleção' : 'Sacola'}>
        <header><div>{isCheckout && <button type="button" className="pc-store-panel-back" onClick={() => setStorePanel('bag')} aria-label="Voltar para a sacola"><ArrowLeft size={17} /></button>}<span><small>{isCheckout ? 'SUA COMPRA' : 'VISION STORE'}</small><h2>{isCheckout ? 'Finalizar compra' : storePanel === 'wishlist' ? 'Produtos favoritos' : isCollection ? 'Minha coleção' : 'Sua sacola'}</h2></span></div><button type="button" className="pc-store-panel-close" onClick={closeStorePanel} aria-label="Fechar">×</button></header>
        {isCheckout ? <div className="pc-store-checkout"><div className="pc-store-checkout-note"><strong>Resumo do pedido</strong><span>{bagProducts.length} {bagProducts.length === 1 ? 'item' : 'itens'} selecionados</span></div><div className="pc-store-checkout-items">{bagProducts.map((product) => <div key={product.id}><span>{product.name}</span><b>{product.price}</b></div>)}</div><div className="pc-store-checkout-total"><span>Total</span><strong>{bagTotal ? `R$ ${bagTotal.toFixed(2).replace('.', ',')}` : 'Grátis'}</strong></div><button type="button" className="pc-store-checkout-button" onClick={() => { onNotice?.('A finalização estará disponível em breve.'); setStorePanel(null) }}>Continuar</button><small className="pc-store-checkout-disclaimer">Nenhum pagamento será realizado neste protótipo.</small></div> : items.length ? <div className="pc-store-panel-items">{items.map((product) => <article key={product.id}><ProductArt product={product} /><div><b>{product.name}</b><small>{typeLabels[product.type]}</small><strong>{product.price}</strong></div>{storePanel === 'wishlist' ? <button type="button" onClick={() => { toggleWishlist(product.id); if (wishlistProducts.length === 1) closeStorePanel() }} aria-label={`Remover ${product.name} dos favoritos`}>×</button> : isCollection ? <button type="button" onClick={() => acquireProduct(product)} aria-label={`Aplicar ${product.name}`}>Usar</button> : <button type="button" onClick={() => removeFromBag(product)} aria-label={`Remover ${product.name} da sacola`}>×</button>}</article>)}</div> : <div className="pc-store-panel-empty"><Heart size={25} /><b>{storePanel === 'wishlist' ? 'Nenhum favorito ainda' : isCollection ? 'Sua coleção está vazia' : 'Sua sacola está vazia'}</b><span>{storePanel === 'wishlist' ? 'Salve itens para encontrá-los rapidamente.' : isCollection ? 'Adquira itens para personalizar seu perfil.' : 'Adicione produtos para continuar.'}</span></div>}
        {!isCheckout && storePanel === 'bag' && <footer className="pc-store-panel-footer"><div><span>Total</span><strong>R$ {bagTotal.toFixed(2).replace('.', ',')}</strong></div><button type="button" disabled={!bagProducts.length} onClick={() => setStorePanel('checkout')}>Finalizar compra <ArrowRight size={16} /></button></footer>}
      </section>
    </div>
  }

  const PlansView = () => <main className="pc-store-plans">
    <div className="pc-store-plans-heading"><span className="pc-store-eyebrow"><i /> VISION X MEMBERSHIP</span><h1>Escolha sua experiência<span>.</span></h1><p>Desbloqueie mais possibilidades com um plano criado para o seu jeito de viver o Vision X.</p></div>
    <div className="pc-store-plan-grid">{plans.map((plan, index) => <article className={`pc-store-plan-card ${index === 1 ? 'featured' : ''}`} key={plan.id}><span className="pc-store-plan-label">{index === 1 ? 'EXPERIÊNCIA COMPLETA' : 'PARA COMEÇAR'}</span><h2>{plan.name}</h2><p className="pc-store-plan-description">{plan.description}</p><div className="pc-store-plan-price"><strong>{plan.price}</strong><small>/ mês</small></div><ul>{plan.features.map((feature) => <li key={feature}><Check size={16} />{feature}</li>)}</ul><button type="button" className="pc-store-plan-cta" onClick={() => setPlanDetails(plan)}>Ver detalhes <ArrowRight size={16} /></button></article>)}</div>
  </main>

  return <div className="pc-store-shell" role="dialog" aria-modal="true" aria-label="Vision Store">
    <section className="pc-store-main">
      <header className="pc-store-header"><button type="button" className="pc-store-title-button" onClick={() => showPlans ? setShowPlans(false) : onClose?.()} aria-label={showPlans ? 'Voltar para a loja' : 'Voltar para a tela anterior'}>Vision X</button><label className={`pc-store-search ${showPlans ? 'disabled' : ''}`}><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar na loja..." aria-label="Buscar na loja" disabled={showPlans} /></label><div className="pc-store-header-actions"><button type="button" disabled={showPlans} className={`pc-store-header-button ${storePanel === 'wishlist' ? 'active' : ''}`} aria-label="Produtos favoritos" aria-pressed={storePanel === 'wishlist'} onClick={() => setStorePanel((current) => current === 'wishlist' ? null : 'wishlist')}><Heart size={18} />{wishlist.size > 0 && <span className="pc-store-header-count">{wishlist.size}</span>}</button><button type="button" disabled={showPlans} className={`pc-store-header-button pc-store-bag ${storePanel === 'bag' ? 'active' : ''}`} aria-label="Sacola" aria-pressed={storePanel === 'bag'} onClick={() => setStorePanel((current) => current === 'bag' ? null : 'bag')}><ShoppingBag size={18} />{bag.size > 0 && <span>{bag.size}</span>}</button></div></header>
      <StorePanel />
      {planDetails && <div className="pc-store-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPlanDetails(null) }}><section className="pc-store-panel pc-store-plan-details" role="dialog" aria-modal="true" aria-label={`Detalhes do ${planDetails.name}`}><header><div><small>VISION X MEMBERSHIP</small><h2>{planDetails.name}</h2></div><button type="button" className="pc-store-panel-close" onClick={() => setPlanDetails(null)} aria-label="Fechar">×</button></header><div className="pc-store-checkout"><div className="pc-store-checkout-note"><strong>Sem cobrança neste momento</strong><span>Esta ativação é gratuita e aplica o VIP diretamente à sua conta.</span></div><p>{planDetails.description}</p><ul>{planDetails.features.map((feature) => <li key={feature}><Check size={16} />{feature}</li>)}</ul><button type="button" className="pc-store-checkout-button" disabled={activatingPlan === planDetails.id || acquiredPlan === planDetails.id} onClick={() => void activatePlan(planDetails)}>{acquiredPlan === planDetails.id ? 'Adquirido' : activatingPlan === planDetails.id ? 'Aplicando...' : 'Adquirir'}</button></div></section></div>}
      {showPlans ? <PlansView /> : <main className="pc-store-content">
        <div className="pc-store-intro"><div><span className="pc-store-eyebrow"><i /> PLANOS PARA VIVER O VISION X</span><h1>Escolha seu plano<span>.</span></h1><p>Tenha mais recursos, benefícios exclusivos e uma experiência completa no Vision X.</p></div><button className="pc-store-outline" onClick={() => setStorePanel('collection')}><Box size={16} /> Minha coleção</button></div>
        <section className="pc-store-hero"><div className="pc-store-hero-copy"><span className="pc-store-hero-kicker"><Sparkles size={14} /> VISION X PLUS <i /> MEMBERSHIP</span><h2>Eleve sua<br /><em>experiência.</em></h2><p>Desbloqueie recursos premium, mais personalização e benefícios exclusivos dentro do Vision X.</p><button className="pc-store-primary" onClick={() => setShowPlans(true)} >Ver mais <ArrowRight size={16} /></button></div><div className="pc-store-hero-art"><span className="pc-store-hero-orb" /><span className="pc-store-hero-x">X</span><small>THE PREMIUM EXPERIENCE <b>01 / VX</b></small></div></section>
        <section className="pc-store-catalog"><div className="pc-store-filters"><button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>Todos os itens</button><button className={filter === 'avatar' ? 'active' : ''} onClick={() => setFilter('avatar')}>Decorações</button><button className={filter === 'banner' ? 'active' : ''} onClick={() => setFilter('banner')}>Banners</button><button className={filter === 'bundle' ? 'active' : ''} onClick={() => setFilter('bundle')}>Coleções</button></div><div className="pc-store-products">{visibleProducts.length ? visibleProducts.map((product) => { const acquired = collection.has(product.id); return <article className="pc-store-product" key={product.id}><ProductArt product={product} /><span className="pc-store-tag">{product.label}</span><button className={`pc-store-favorite ${wishlist.has(product.id) ? 'active' : ''}`} onClick={() => toggleWishlist(product.id)} aria-label={`${wishlist.has(product.id) ? 'Remover' : 'Adicionar'} ${product.name} dos favoritos`} aria-pressed={wishlist.has(product.id)}><Heart size={16} /></button><div className="pc-store-product-info"><span>{typeLabels[product.type]}</span><h3>{product.name}</h3><p>{product.description}</p><footer><strong>{product.price}<small>{product.purchaseLabel || 'Compra única'}</small></strong><button disabled={acquired} onClick={() => acquireProduct(product)}>{acquired ? 'Adquirido' : 'Adquirir'}</button></footer></div></article> }) : <div className="pc-store-empty">Nenhum item encontrado nesta seção.</div>}</div></section>
      </main>}
    </section>
  </div>
}
