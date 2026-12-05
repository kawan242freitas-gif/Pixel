// Rebinding a Supabase topic while its previous channel is unsubscribing can
// reuse that live channel and throw when .on('postgres_changes') is called.
export function openScopedSubscription(client, scope, id) {
  return client.channel(`${scope}:${id}:${crypto.randomUUID()}`)
}

export function textComposerAccess({ userId, channel, hasPermission }) {
  const writable = !!userId && channel?.type === 'text' &&
    hasPermission('view_channels') && hasPermission('send_messages')
  return {
    writable,
    attach: writable && hasPermission('attach_files'),
    poll: writable && hasPermission('create_polls'),
  }
}
