import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Link, MoreHorizontal, Pencil, Plus, Search, Shield, Trash2, Users, X } from 'lucide-react'
import { supabase } from './supabase'
import { EVERYONE_PERMISSIONS, hasPermission } from './permissions.js'
import SearchBar from './SearchBar.jsx'

const PERMISSIONS = [
  { group: 'Permissões gerais do servidor', items: [
    ['view_channels', 'Ver canais', 'Permite que os membros vejam os canais (exceto canais privados).'],
    ['manage_channels', 'Gerenciar canais', 'Permite que os membros criem, editem ou excluam canais.'],
    ['manage_roles', 'Gerenciar cargos', 'Permite que os membros criem novos cargos e editem ou excluam cargos abaixo do cargo mais alto deles. Também permite alterar permissões de canais individuais que possuam acesso.'],
    ['create_expressions', 'Criar expressões', 'Permite que os membros adicionem emojis, figurinhas e sons personalizados neste servidor.'],
    ['manage_expressions', 'Gerenciar expressões', 'Permite que os membros editem ou removam emojis, figurinhas e sons personalizados neste servidor.'],
  ] },
  { group: 'Permissões da assinatura', items: [
    ['create_instant_invite', 'Criar convite', 'Permite que os membros convidem pessoas novas para este servidor.'],
    ['change_nickname', 'Alterar apelido', 'Permite que os membros mudem seus próprios apelidos, um nome personalizado apenas para este servidor.'],
    ['manage_nicknames', 'Gerenciar apelidos', 'Permite que os membros mudem os apelidos de outros membros.'],
    ['kick_members', 'Expulsar, aprovar e rejeitar membros', 'Expulsar permite que os membros removam outros membros deste servidor.'],
    ['ban_members', 'Banir membros', 'Permite que os membros banam permanentemente outros membros do servidor.'],
    ['moderate_members', 'Moderar membros', 'Permite que os membros silenciem, ensurdeçam e movam outros membros.'],
  ] },
  { group: 'Permissões de canal de texto', items: [
    ['send_messages', 'Enviar mensagens e criar postagens', 'Permite que os membros enviem mensagens em canais de texto e criem postagens em canais de fórum.'],
    ['send_messages_in_threads', 'Enviar mensagens em tópicos e postagens', 'Permite que os membros enviem mensagens em tópicos e postagens de um canal de fórum.'],
    ['create_public_threads', 'Criar tópicos públicos', 'Permitir que membros criem tópicos que todos em um canal podem visualizar.'],
    ['create_private_threads', 'Criar tópicos privados', 'Permite que os membros criem tópicos controlados por convite.'],
    ['embed_links', 'Inserir links', 'Permite que links compartilhados por membros mostrem conteúdo integrado em canais de texto.'],
    ['attach_files', 'Anexar arquivos', 'Permite que os membros enviem arquivos ou mídia em canais de texto.'],
    ['add_reactions', 'Adicionar reações', 'Permite que os membros adicionem novas reações de emoji a uma mensagem.'],
    ['use_external_emojis', 'User emojis externos', 'Permite que os membros usem emojis de outros servidores, se forem membros do Discord Nitro.'],
    ['use_external_stickers', 'User figurinhas externas', 'Permite que os membros usem figurinhas de outros servidores.'],
    ['mention_everyone', 'Mencionar @everyone, @here e todos os cargos', 'Permite que os membros usem @everyone e @here e mencionem todos os cargos.'],
    ['manage_messages', 'Gerenciar mensagens', 'Permite que membros excluam ou removam anexos de mensagens de outros membros.'],
    ['pin_messages', 'Fixar mensagens', 'Permite que membros fixem ou desafixem qualquer mensagem.'],
    ['ignore_slowmode', 'Ignorar modo lento', 'Permite que os membros enviem mensagens sem serem afetados pelo modo lento.'],
    ['manage_threads', 'Gerenciar tópicos e postagens', 'Permite que os membros renomeiem, excluam, fechem e ativem o modo lento em tópicos e postagens.'],
    ['view_message_history', 'Ver histórico de mensagens', 'Permite que os membros leiam mensagens anteriores enviadas nos canais.'],
    ['send_tts_messages', 'Enviar mensagens em Texto-para-voz', 'Permite que os membros enviem mensagens em Texto-para-voz.'],
    ['send_voice_messages', 'Enviar mensagens de voz', 'Permite que os membros enviem mensagens de voz.'],
    ['create_polls', 'Criar enquetes', 'Permite que os membros criem enquetes.'],
  ] },
  { group: 'Permissões de canal de voz', items: [
    ['connect', 'Conectar', 'Permite que os membros se juntem a canais de voz e ocupem outros.'],
    ['speak', 'Falar', 'Permite que os membros falem em canais de voz.'],
    ['video', 'Vídeo', 'Permite que os membros façam compartilhamento de tela, vídeo ou transmitam um jogo.'],
    ['use_soundboard', 'User efeitos sonoros', 'Permite que os membros mandem sons do painel de efeitos do servidor.'],
    ['use_external_sounds', 'User sons externos', 'Permite que os membros usem sons de outros servidores.'],
    ['use_voice_detection', 'User Detecção de voz', 'Permite que os membros falem em canais de voz sem precisar apertar para falar.'],
    ['priority_speaker', 'Voz prioritária', 'Permite que os membros sejam ouvidos com mais facilidade nos canais de voz.'],
    ['mute_members', 'Silenciar membros', 'Permite que os membros silenciem outros membros para todos em um canal de voz.'],
    ['deafen_members', 'Ensurdecer membros', 'Permite que os membros desativem o áudio de outros membros em canais de voz.'],
    ['move_members', 'Mover membros', 'Permite que os membros desconectem ou movam outros membros entre os canais de voz.'],
    ['set_voice_status', 'Definir status do canal de voz', 'Permite que os membros criem e editem o status do canal de voz.'],
  ] },
  { group: 'Permissões de eventos', items: [
    ['create_events', 'Criar eventos', 'Permite que os membros criem eventos.'],
    ['manage_events', 'Gerenciar eventos', 'Permite que os membros editem e cancelem eventos.'],
  ] },
  { group: 'Permissões avançadas', items: [
    ['administrator', 'Administrador', 'Membros com esta permissão terão todas as outras permissões e também poderão ignorar permissões ou restrições específicas de canais. Pense bem antes de conceder essa permissão.'],
  ] },
]

const COLORS = ['#99aab5', '#1abc9c', '#2ecc71', '#3498db', '#9b59b6', '#e91e63', '#f1c40f', '#e67e22', '#e74c3c', '#607d8b', '#5865f2', '#20d0a8']

function nameOf(person) { return person?.display_name || person?.username || 'Usuário' }

export default function Roles({ server, members = [], canManage, editor, onNotice, onRolesChanged }) {
  const isLeader = !!editor?.isLeader
  const editorPosition = isLeader ? Infinity : (editor?.position ?? -1)
  const canEdit = (row) => canManage && (isLeader || (row?.position ?? 0) < editorPosition)
  const canGrant = (key) => isLeader || hasPermission(editor?.permissions, key)
  const [roles, setRoles] = useState([])
  const [assignments, setAssignments] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [tab, setTab] = useState('display')
  const [query, setQuery] = useState('')
  const [permQuery, setPermQuery] = useState('')
  const [draft, setDraft] = useState(null)
  const [menuFor, setMenuFor] = useState(null)
  const [creating, setCreating] = useState(false)
  const creatingRef = useRef(false)

  async function load() {
    if (!supabase || !server?.id) return
    const [{ data: roleRows, error }, { data: assignmentsRows }] = await Promise.all([
      supabase.from('roles').select('*').eq('server_id', server.id).order('position', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('member_roles').select('role_id,user_id').eq('server_id', server.id),
    ])
    if (error) return onNotice(error.message)
    let rows = roleRows || []
    if (canManage && !rows.some((row) => row.is_everyone)) {
      const { data: everyone } = await supabase.from('roles').insert({ server_id: server.id, name: '@everyone', is_everyone: true, position: 0, permissions: EVERYONE_PERMISSIONS }).select().single()
      if (everyone) rows = [everyone, ...rows]
    }
    setRoles(rows)
    setAssignments(assignmentsRows || [])
    onRolesChanged?.()
  }
  useEffect(() => { void load() }, [server?.id, canManage])

  const selected = roles.find((row) => row.id === selectedId) || null
  const selectedEditable = canEdit(selected)
  useEffect(() => { if (selected) setDraft({ name: selected.name, color: selected.color, permissions: { ...(selected.permissions || {}) }, hoist: selected.hoist, mentionable: selected.mentionable }) }, [selectedId, roles])

  const filtered = roles.filter((row) => row.name.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')))
  const roleMemberCount = (id) => assignments.filter((item) => item.role_id === id).length
  const memberCountMap = useMemo(() => {
    const counts = {}
    for (const item of assignments) counts[item.role_id] = (counts[item.role_id] || 0) + 1
    return counts
  }, [assignments])

  async function createRole() {
    // Um clique por vez: cliques rápidos usavam a lista antiga e criava vários cargos na mesma posição.
    if (creatingRef.current || !canManage || !server?.id) return
    creatingRef.current = true
    setCreating(true)
    try {
      const position = Math.max(0, ...roles.map((row) => row.position)) + 1
      const used = new Set(roles.map((row) => row.name.toLocaleLowerCase('pt-BR')))
      let name = 'novo cargo'
      let suffix = 2
      while (used.has(name.toLocaleLowerCase('pt-BR'))) name = `novo cargo ${suffix++}`
      const { data, error } = await supabase.from('roles').insert({ server_id: server.id, name, position, permissions: {} }).select().single()
      if (error) { onNotice(error.message); return }
      onNotice('Cargo criado. Edite o nome e as permissões abaixo.')
      await load()
      if (data?.id) { setSelectedId(data.id); setTab('display') }
    } finally {
      creatingRef.current = false
      setCreating(false)
    }
  }

  async function saveRole() {
    if (!selected || !draft || !selectedEditable) return
    const { error } = await supabase.from('roles').update({ name: draft.name.trim() || selected.name, color: draft.color, permissions: draft.permissions, hoist: draft.hoist, mentionable: draft.mentionable }).eq('id', selected.id)
    if (error) return onNotice(error.message)
    onNotice('Cargo salvo')
    await load()
  }

  async function deleteRole(id) {
    const role = roles.find((row) => row.id === id)
    if (!role || role.is_everyone || !canEdit(role)) return
    const { error } = await supabase.from('roles').delete().eq('id', id)
    if (error) return onNotice(error.message)
    onNotice('Cargo excluído')
    setSelectedId(null)
    await load()
  }

  async function toggleAssignment(userId, roleId) {
    const active = assignments.some((item) => item.user_id === userId && item.role_id === roleId)
    const query = supabase.from('member_roles')
    const { error } = active
      ? await query.delete().eq('user_id', userId).eq('role_id', roleId)
      : await query.insert({ server_id: server.id, user_id: userId, role_id: roleId })
    if (error) return onNotice(error.message)
    await load()
  }

  async function moveRole(id, direction) {
    const sorted = [...roles].sort((a, b) => a.position - b.position)
    const index = sorted.findIndex((row) => row.id === id)
    const other = sorted[index + direction]
    if (!other || other.is_everyone) return
    const current = sorted[index]
    if (!canEdit(current) || !canEdit(other)) return
    const { error } = await supabase.from('roles').update({ position: other.position }).eq('id', current.id)
    if (error) return onNotice(error.message)
    await supabase.from('roles').update({ position: current.position }).eq('id', other.id)
    await load()
  }

  function PermissionRows() {
    const term = permQuery.trim().toLocaleLowerCase('pt-BR')
    return <>{PERMISSIONS.map((group) => {
      const items = group.items.filter(([key, label]) => !term || label.toLocaleLowerCase('pt-BR').includes(term) || key.includes(term) || group.group.toLocaleLowerCase('pt-BR').includes(term))
      if (!items.length) return null
      return <section className="ss-block" key={group.group}><h3>{group.group}</h3>{items.map(([key, label, description]) => <div className="ss-permission" key={key}><div><b>{label}</b><p>{description}</p></div><button type="button" className={`ss-switch ${draft?.permissions?.[key] ? 'on' : ''}`} role="switch" aria-checked={!!draft?.permissions?.[key]} disabled={!selectedEditable || !canGrant(key)} onClick={() => setDraft((current) => ({ ...current, permissions: { ...current.permissions, [key]: !current.permissions[key] } }))}><span /></button></div>)}</section>
    })}</>
  }

  if (!selected) return <>
    <h2>Cargos</h2>
    <p className="ss-lead">Use cargos para agrupar os membros do servidor e dar permissões.</p>
    <button type="button" className="ss-role-default" onClick={() => { const everyone = roles.find((row) => row.is_everyone); if (everyone) { setSelectedId(everyone.id); setTab('permissions') } }}><span className="ss-role-default-icon"><Users size={20} /></span><span><b>Permissões padrão</b><small>@everyone · vale para todos os membros do servidor</small></span><ChevronRight size={18} /></button>
    <div className="ss-role-tools"><label><Search size={16} /><SearchBar icon={false} value={query} onValueChange={setQuery} placeholder="Buscar cargos" /></label>{canManage && <button type="button" className="ss-btn primary" disabled={creating} onClick={() => void createRole()}>{creating ? 'Criando...' : 'Criar cargo'}</button>}</div>
    <p className="ss-lead">Os membros usam a cor do cargo mais alto que eles possuem nesta lista. Arraste os cargos para reordenar.</p>
    <div className="ss-role-table"><div className="ss-role-head"><span>Cargos — {roles.filter((row) => !row.is_everyone).length}</span><span>Membros</span></div>{filtered.filter((row) => !row.is_everyone).map((row) => <div className="ss-role-row" key={row.id}><span><i style={{ background: row.color }} />{row.name}</span><span>{memberCountMap[row.id] || 0} <Users size={14} /></span><span className="ss-role-actions"><button type="button" title="Editar cargo" disabled={!canEdit(row)} onClick={() => { setSelectedId(row.id); setTab('display') }}><Pencil size={15} /></button><button type="button" title="Mais opções" disabled={!canEdit(row)} onClick={() => setMenuFor(menuFor === row.id ? null : row.id)}><MoreHorizontal size={17} /></button>{menuFor === row.id && <div className="ss-role-menu"><button type="button" onClick={() => { void moveRole(row.id, 1); setMenuFor(null) }}><ChevronRight size={14} style={{ transform: 'rotate(-90deg)' }} /> Subir cargo</button><button type="button" onClick={() => { void moveRole(row.id, -1); setMenuFor(null) }}><ChevronRight size={14} style={{ transform: 'rotate(90deg)' }} /> Descer cargo</button><button type="button" className="danger" onClick={() => { void deleteRole(row.id); setMenuFor(null) }}><Trash2 size={14} /> Excluir cargo</button></div>}</span></div>)}</div>
  </>

  return <>
    <div className="ss-role-editor">
      <aside className="ss-role-side">
        <button type="button" className="ss-role-back" onClick={() => setSelectedId(null)}><ChevronLeft size={16} /> Voltar</button>
        {canManage && <button type="button" className="ss-role-add" title="Criar cargo" disabled={creating} onClick={() => void createRole()}><Plus size={16} /></button>}
        <div className="ss-role-side-list">{[...roles].sort((a, b) => b.position - a.position).map((row) => <button type="button" key={row.id} className={selectedId === row.id ? 'active' : ''} onClick={() => setSelectedId(row.id)}><i style={{ background: row.color }} />{row.name}</button>)}</div>
      </aside>
      <div className="ss-role-main">
        <div className="ss-role-editor-head"><h2>Editar cargo — {selected.name}</h2><button type="button" className="ss-icon-btn" aria-label="Mais opções" onClick={() => setMenuFor(menuFor === 'editor' ? null : 'editor')}><MoreHorizontal size={20} /></button>{menuFor === 'editor' && <div className="ss-role-menu editor-menu"><button type="button" className="danger" disabled={selected.is_everyone || !selectedEditable} onClick={() => { void deleteRole(selected.id); setMenuFor(null) }}><Trash2 size={14} /> Excluir cargo</button></div>}</div>
        <div className="ss-tabs">{['display', 'permissions', 'links', 'members'].map((id) => <button type="button" key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{{ display: 'Exibição', permissions: 'Permissões', links: 'Links', members: `Gerenciar membros (${memberCountMap[selected.id] || 0})` }[id]}</button>)}</div>
        {tab === 'display' && <>
          <section className="ss-block"><h3>Nome do cargo *</h3><input className="ss-input" value={draft?.name || ''} maxLength={100} disabled={!selectedEditable} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} /></section>
          <section className="ss-block"><h3>Estilo do cargo</h3><div className="ss-role-styles"><button type="button" className="active">Sólido</button><button type="button" disabled>Gradiente 🔒</button><button type="button" disabled>Holográfico 🔒</button></div><div className="ss-boost-inline"><span>Deixe alguns cargos mágicos</span><button type="button" className="ss-boost-btn" disabled>Desbloquear com impulso</button></div></section>
          <section className="ss-block"><h3>Cor do cargo *</h3><p>Os membros usam a cor do cargo mais alto que possuem na lista de membros.</p><div className="ss-colors ss-role-colors">{COLORS.map((color) => <button type="button" key={color} style={{ background: color }} className={draft?.color === color ? 'active' : ''} disabled={!selectedEditable} onClick={() => setDraft((current) => ({ ...current, color }))}>{draft?.color === color && <Check size={16} />}</button>)}</div></section>
          <section className="ss-block ss-inline"><div><h3>Exibir membros do cargo separadamente</h3><p>Mostra os membros deste cargo em um grupo separado na lista.</p></div><button type="button" className={`ss-switch ${draft?.hoist ? 'on' : ''}`} disabled={!selectedEditable} onClick={() => setDraft((current) => ({ ...current, hoist: !current.hoist }))}><span /></button></section>
          <section className="ss-block ss-inline"><div><h3>Permitir que qualquer um @mencione este cargo</h3><p>Membros com a permissão "Mencionar @everyone" também podem mencionar este cargo.</p></div><button type="button" className={`ss-switch ${draft?.mentionable ? 'on' : ''}`} disabled={!selectedEditable} onClick={() => setDraft((current) => ({ ...current, mentionable: !current.mentionable }))}><span /></button></section>
          <div className="ss-save"><button type="button" className="ss-btn primary" disabled={!selectedEditable} onClick={() => void saveRole()}>Salvar alterações</button></div>
        </>}
        {tab === 'permissions' && <><label className="ss-perm-search"><Search size={16} /><SearchBar icon={false} value={permQuery} onValueChange={setPermQuery} placeholder="Buscar permissões" /></label>{PermissionRows()}<div className="ss-save"><button type="button" className="ss-btn primary" disabled={!selectedEditable} onClick={() => void saveRole()}>Salvar alterações</button></div></>}
        {tab === 'links' && <><h3>Links</h3><p className="ss-lead">Integrações e links deste cargo estarão disponíveis em breve.</p></>}
        {tab === 'members' && <><h3>Membros com este cargo</h3><p className="ss-lead">Atribua este cargo aos membros do servidor.</p><div className="ss-list">{members.map((item) => { const active = assignments.some((a) => a.user_id === item.user_id && a.role_id === selected.id); return <div className="ss-list-row" key={item.user_id}><span className="ss-avatar">{(nameOf(item.profiles)[0] || '?').toUpperCase()}</span><span>{nameOf(item.profiles)}</span><button type="button" className="ss-btn" disabled={!selectedEditable || selected.is_everyone} onClick={() => void toggleAssignment(item.user_id, selected.id)}>{active ? 'Remover' : 'Adicionar'}</button></div> })}</div></>}
      </div>
    </div>
  </>
}
