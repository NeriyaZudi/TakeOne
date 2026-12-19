function toDate(timestamp) {
  const milliseconds = Number(timestamp) * 1000
  return Number.isFinite(milliseconds) ? new Date(milliseconds) : new Date()
}

function messagePreview(message) {
  if (message.type === 'text') return message.text?.body?.trim() || '[Empty message]'
  return `[${message.type || 'unsupported'} message]`
}

/**
 * Converts Meta's nested webhook format to a small list of inbound messages.
 * Status callbacks and malformed/unsupported events are intentionally ignored.
 */
export function parseWebhookPayload(payload) {
  if (payload?.object !== 'whatsapp_business_account') return []

  return (payload.entry || []).flatMap((entry) =>
    (entry.changes || []).flatMap((change) => {
      if (change.field !== 'messages') return []

      const value = change.value || {}
      const phoneNumberId = value.metadata?.phone_number_id
      if (!phoneNumberId) return []

      const profiles = new Map(
        (value.contacts || []).map((contact) => [
          contact.wa_id,
          contact.profile?.name?.trim() || null,
        ]),
      )

      return (value.messages || [])
        .filter((message) => message.from && message.id)
        .map((message) => ({
          phoneNumberId,
          messageId: message.id,
          from: message.from,
          profileName: profiles.get(message.from) || null,
          messageBody: messagePreview(message),
          text: message.type === 'text' ? message.text?.body?.trim() || null : null,
          receivedAt: toDate(message.timestamp),
          messageType: message.type || 'unknown',
        }))
    }),
  )
}
