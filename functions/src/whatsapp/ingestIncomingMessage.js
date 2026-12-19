import { FieldValue } from 'firebase-admin/firestore'
import { pipelineSettings, silenceWindow } from '../leads/settings.js'
import { CLASSIFICATION, leadIdFor, messageDocIdFor } from './leadModel.js'
import { normalizeWhatsAppPhone } from './normalizePhone.js'

const SILENCE_STATUSES = new Set([
  'NEW',
  'DISCOVERY',
  'PROPOSAL_SENT',
  'NEGOTIATION',
  'CONTRACT_SIGNED',
  'CONTACTED',
])

function millis(value) {
  if (!value) return 0
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (value instanceof Date) return value.getTime()
  return 0
}

/**
 * Stores one inbound message and creates the sender's lead on first contact.
 * The lead exists with its phone number before any AI runs; classification
 * happens afterwards in a Firestore trigger on the message document.
 * The message document ID is derived from Meta's message ID, so webhook
 * retries are no-ops.
 */
export async function ingestIncomingMessage(db, event) {
  const phoneE164 = normalizeWhatsAppPhone(event.from)
  if (!phoneE164) {
    console.warn('Ignoring message with an invalid WhatsApp sender', event.messageId)
    return { ignored: true, reason: 'invalid_sender' }
  }

  const connectionRef = db.collection('whatsappConnections').doc(event.phoneNumberId)
  return db.runTransaction(async (transaction) => {
    const connectionSnapshot = await transaction.get(connectionRef)
    if (!connectionSnapshot.exists || connectionSnapshot.data().status !== 'ACTIVE') {
      console.warn('Ignoring message for unknown or inactive connection', event.phoneNumberId)
      return { ignored: true, reason: 'unknown_connection' }
    }

    const studioId = connectionSnapshot.data().studioId
    const studioRef = db.collection('studios').doc(studioId)
    const leadId = leadIdFor(studioId, phoneE164)
    const leadRef = studioRef.collection('leads').doc(leadId)
    const messageRef = leadRef.collection('messages').doc(messageDocIdFor(event.messageId))
    const contactRef = studioRef.collection('contacts').doc(phoneE164)
    const settingsRef = studioRef.collection('settings').doc('pipeline')

    const [contactSnapshot, leadSnapshot, messageSnapshot, settingsSnapshot] = await Promise.all([
      transaction.get(contactRef),
      transaction.get(leadRef),
      transaction.get(messageRef),
      transaction.get(settingsRef),
    ])
    const settings = pipelineSettings(settingsSnapshot.exists ? settingsSnapshot.data() : null)
    const silence = silenceWindow(event.receivedAt, settings)

    if (messageSnapshot.exists) return { duplicate: true, studioId, leadId }
    // Existing clients are not leads, and their chats are not stored.
    if (contactSnapshot.exists) return { ignored: true, reason: 'known_contact', studioId }

    const classifiable = event.messageType === 'text' && Boolean(event.text)
    const classificationStatus = classifiable ? CLASSIFICATION.PENDING : CLASSIFICATION.SKIPPED

    transaction.create(messageRef, {
      messageId: event.messageId,
      direction: 'INBOUND',
      type: event.messageType,
      body: event.messageBody,
      phoneNumberId: event.phoneNumberId,
      receivedAt: event.receivedAt,
      classification: { status: classificationStatus },
      createdAt: FieldValue.serverTimestamp(),
    })

    if (!leadSnapshot.exists) {
      transaction.create(leadRef, {
        phoneE164,
        profileName: event.profileName || null,
        name: null,
        eventDate: null,
        eventType: null,
        notes: null,
        firstMessageBody: event.messageBody,
        firstMessageAt: event.receivedAt,
        lastMessageAt: event.receivedAt,
        lastMessagePreview: event.messageBody,
        messageCount: 1,
        status: 'NEW',
        source: 'WHATSAPP',
        channel: { provider: 'META_CLOUD_API', phoneNumberId: event.phoneNumberId },
        classification: { status: classificationStatus, isLead: null },
        automation: {
          ...silence,
          checkInSentAt: null,
          checkInDraft: null,
        },
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      })
      return { created: true, studioId, leadId }
    }

    const update = {
      messageCount: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    }
    // Meta does not guarantee delivery order.
    if (millis(event.receivedAt) >= millis(leadSnapshot.data().lastMessageAt)) {
      update.lastMessageAt = event.receivedAt
      update.lastMessagePreview = event.messageBody
    }
    if (SILENCE_STATUSES.has(leadSnapshot.data().status)) {
      update['automation.noResponseDueAt'] = silence.noResponseDueAt
      update['automation.checkInMode'] = silence.checkInMode
      update['automation.checkInDueAt'] = silence.checkInDueAt || FieldValue.delete()
      update['automation.checkInSentAt'] = FieldValue.delete()
      update['automation.checkInDraft'] = FieldValue.delete()
    }
    transaction.update(leadRef, update)
    return { created: false, studioId, leadId }
  })
}
