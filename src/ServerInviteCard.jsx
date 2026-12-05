import { Users } from 'lucide-react'

function formatDate(value) {
  if (!value) return ''
  return `Desde ${new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric' }).format(new Date(value)).replace('.', '')}`
}

export default function ServerInviteCard({ preview, isMember, onJoin, onOpen }) {
  if (!preview) return <div className="pc-invite-card pc-invite-card-loading" aria-label="Carregando convite">Carregando convite…</div>
  if (preview.unavailable) return <article className="pc-invite-card pc-invite-card-unavailable"><div className="pc-invite-card-body"><h3>Convite indisponível</h3><p>Este convite expirou ou não pôde ser carregado.</p></div></article>
  const bannerStyle = preview.banner_url
    ? { backgroundImage: `url("${String(preview.banner_url).replaceAll('"', '%22')}")` }
    : { background: `linear-gradient(135deg, ${preview.icon_color || '#1e1f24'}, #15151a)` }
  return <article className="pc-invite-card">
    <div className="pc-invite-card-banner" style={bannerStyle} aria-hidden="true" />
    <div className="pc-invite-card-body">
      <div className="pc-invite-card-title"><span className="pc-invite-card-icon" style={{ background: preview.icon_url ? `url("${String(preview.icon_url).replaceAll('"', '%22')}") center / cover` : preview.icon_color || '#5865f2' }} aria-hidden="true" /><div><h3>{preview.name}</h3><p><Users size={14} /> {preview.online_count || 0} online <i>•</i> {preview.member_count || 0} membros</p>{preview.created_at && <small>{formatDate(preview.created_at)}</small>}</div></div>
      <button type="button" className="pc-invite-card-action" onClick={() => (isMember ? onOpen?.(preview.server_id) : onJoin?.(preview.code))}>{isMember ? 'Ir até o servidor' : 'Entrar no servidor'}</button>
    </div>
  </article>
}
