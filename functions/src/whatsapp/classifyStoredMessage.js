import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { isAiOwnedStatus } from '../leads/pipeline.js'
import { pipelineSettings, silenceWindow } from '../leads/settings.js'
import { CLASSIFICATION } from './leadModel.js'

const EXTRACTED_FIELDS = ['name', 'eventDate', 'eventType', 'notes']

function extractedUpdates(lead, result, { fillOnly }) {
  const update = {}
  const changedFields = []
  if (!result.isLead) return { update, changedFields }
  for (const field of EXTRACTED_FIELDS) {
    if (field === 'eventType' && lead.proposal?.sentAt) continue
    const value = result.extractedData[field]
    if (value == null) continue
    if (fillOnly ? lead[field] == null : value !== lead[field]) {
      update[field] = value
      changedFields.push(field)
    }
  }
  return { update, changedFields }
}

/**
 * Merges one message's classification into its lead. Pure so the rules are
 * testable: details only fill empty fields, a positive verdict is sticky, and
 * only untouched leads (NEW or FILTERED) move between those two statuses.
 * Leads a person has moved to DISCOVERY or beyond are left unchanged, and a
 * sent proposal's event type is never overwritten.
 * Returns null when the lead document should not be written.
 */
export function leadUpdateFor(lead, result, { model, messageDocId }) {
  if (!isAiOwnedStatus(lead.status)) return null
  const previous = lead.classification || {}
  const isLead = previous.isLead === true || result.isLead
  const update = {
    classification: {
      status: CLASSIFICATION.DONE,
      isLead,
      intent: result.isLead === isLead ? result.intent ?? null : previous.intent ?? null,
      confidence: result.isLead === isLead ? result.confidence : previous.confidence ?? null,
      model,
      messageDocId,
    },
  }

  Object.assign(update, extractedUpdates(lead, result, { fillOnly: true }).update)

  if (isLead && lead.status === 'FILTERED') update.status = 'NEW'
  if (!isLead && lead.status === 'NEW') update.status = 'FILTERED'
  return update
}

/**
 * Runs from a Firestore trigger, which may deliver the same event more than
 * once. The message's PENDING status is re-checked inside the transaction so a
 * duplicate delivery cannot apply a result twice.
 */
export async function classifyStoredMessage({
  db,
  studioId,
  leadId,
  messageDocId,
  classify,
  model,
}) {
  const leadRef = db.collection('studios').doc(studioId).collection('leads').doc(leadId)
  const messageRef = leadRef.collection('messages').doc(messageDocId)
  const message = await messageRef.get()
  if (!message.exists || message.data().classification?.status !== CLASSIFICATION.PENDING) {
    return { skipped: true }
  }

  let result
  let failure
  try {
    result = await classify({ messages: [classifierMessage(message.data())] })
  } catch (error) {
    console.error('Lead classification failed', { studioId, leadId, messageDocId, error: error.message })
    failure = {
      code: typeof error.code === 'string' ? error.code : error.cause?.code || 'unknown',
      message: String(error.message || '').slice(0, 300),
    }
  }

  return db.runTransaction(async (transaction) => {
    const [messageSnapshot, leadSnapshot] = await Promise.all([
      transaction.get(messageRef),
      transaction.get(leadRef),
    ])
    if (messageSnapshot.data()?.classification?.status !== CLASSIFICATION.PENDING) {
      return { skipped: true }
    }

    if (failure) {
      // Fail open: the lead stays NEW so a person still sees it.
      transaction.update(messageRef, {
        classification: {
          status: CLASSIFICATION.FAILED,
          error: failure.code,
          errorMessage: failure.message,
          model,
        },
      })
      if (leadSnapshot.data()?.classification?.status === CLASSIFICATION.PENDING
        && isAiOwnedStatus(leadSnapshot.data()?.status)) {
        transaction.update(leadRef, {
          'classification.status': CLASSIFICATION.FAILED,
          updatedAt: FieldValue.serverTimestamp(),
        })
      }
      return { failed: true }
    }

    transaction.update(messageRef, {
      classification: {
        status: CLASSIFICATION.DONE,
        isLead: result.isLead,
        intent: result.intent ?? null,
        confidence: result.confidence,
        extractedData: result.extractedData,
        model,
        classifiedAt: FieldValue.serverTimestamp(),
      },
    })
    if (leadSnapshot.exists) {
      const update = leadUpdateFor(leadSnapshot.data(), result, { model, messageDocId })
      if (update) {
        if (update.status === 'FILTERED') {
          update['automation.noResponseDueAt'] = FieldValue.delete()
          update['automation.checkInDueAt'] = FieldValue.delete()
          update['automation.negotiationFollowUpDueAt'] = FieldValue.delete()
        }
        if (update.status === 'NEW') {
          const silence = silenceWindow(new Date(), pipelineSettings(null))
          update['automation.noResponseDueAt'] = silence.noResponseDueAt
          update['automation.checkInDueAt'] = silence.checkInDueAt
          update['automation.checkInMode'] = silence.checkInMode
        }
        update.classification.classifiedAt = FieldValue.serverTimestamp()
        update.updatedAt = FieldValue.serverTimestamp()
        transaction.update(leadRef, update)
      }
    }
    return { classified: true, isLead: result.isLead }
  })
}

function millis(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis()
  if (value instanceof Date) return value.getTime()
  return 0
}

function classifierMessage({ body, receivedAt }) {
  return {
    text: body,
    receivedAt: millis(receivedAt) ? new Date(millis(receivedAt)) : new Date(),
  }
}

const MAX_CONVERSATION_MESSAGES = 50

/**
 * Applies a whole-conversation verdict. Unlike per-message merging, newer
 * non-empty values replace older ones, because the model has already seen
 * every message and resolved changes. Empty values never erase saved details.
 * Leads already in DISCOVERY or beyond are not modified, and a sent proposal
 * is never overwritten.
 */
export function conversationLeadUpdate(lead, result, { model, messageCount }) {
  if (!isAiOwnedStatus(lead.status)) return { skipped: true }
  const update = {
    classification: {
      status: CLASSIFICATION.DONE,
      scope: 'CONVERSATION',
      isLead: result.isLead,
      intent: result.intent ?? null,
      confidence: result.confidence,
      model,
      messageCount,
    },
  }
  const { update: details, changedFields } = extractedUpdates(lead, result, { fillOnly: false })
  Object.assign(update, details)
  if (result.isLead && lead.status === 'FILTERED') update.status = 'NEW'
  if (!result.isLead && lead.status === 'NEW') update.status = 'FILTERED'
  return { update, changedFields }
}

/**
 * Re-reads the lead's full message history and asks the model for one
 * consolidated summary. Studio members can run it on any lead at any time.
 */
export async function reanalyzeLead({ db, studioId, leadId, classify, model }) {
  const leadRef = db.collection('studios').doc(studioId).collection('leads').doc(leadId)
  if (!(await leadRef.get()).exists) {
    throw new HttpsError('not-found', 'This lead no longer exists.')
  }

  const messages = (await leadRef.collection('messages').get()).docs
    .map((message) => message.data())
    .filter((message) => message.type === 'text' && message.body)
    .sort((a, b) => millis(a.receivedAt) - millis(b.receivedAt))
    .slice(-MAX_CONVERSATION_MESSAGES)
    .map(classifierMessage)
  if (!messages.length) {
    throw new HttpsError('failed-precondition', 'This lead has no text messages to analyze.')
  }

  let result
  try {
    result = await classify({ messages })
  } catch (error) {
    console.error('Lead re-analysis failed', { studioId, leadId, error: error.message })
    throw new HttpsError('unavailable', 'The AI could not analyze this lead. Try again shortly.')
  }

  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(leadRef)
    if (!snapshot.exists) throw new HttpsError('not-found', 'This lead no longer exists.')
    const lead = snapshot.data()
    const planned = conversationLeadUpdate(lead, result, {
      model,
      messageCount: messages.length,
    })
    if (planned.skipped) {
      return {
        analyzedMessages: messages.length,
        isLead: result.isLead,
        status: lead.status,
        changedFields: [],
        lead: {
          name: lead.name ?? null,
          eventDate: lead.eventDate ?? null,
          eventType: lead.eventType ?? null,
          notes: lead.notes ?? null,
          status: lead.status,
          classification: lead.classification,
        },
      }
    }
    const { update, changedFields } = planned
    if (update.status === 'FILTERED') {
      update['automation.noResponseDueAt'] = FieldValue.delete()
      update['automation.checkInDueAt'] = FieldValue.delete()
      update['automation.negotiationFollowUpDueAt'] = FieldValue.delete()
    }
    update.classification.classifiedAt = FieldValue.serverTimestamp()
    update.updatedAt = FieldValue.serverTimestamp()
    transaction.update(leadRef, update)
    const next = { ...lead, ...update }
    return {
      analyzedMessages: messages.length,
      isLead: result.isLead,
      status: next.status,
      changedFields,
      lead: {
        name: next.name ?? null,
        eventDate: next.eventDate ?? null,
        eventType: next.eventType ?? null,
        notes: next.notes ?? null,
        status: next.status,
        classification: {
          status: CLASSIFICATION.DONE,
          isLead: result.isLead,
          intent: result.intent ?? null,
          confidence: result.confidence,
        },
      },
    }
  })
}

/**
 * Deletes the messages of a deleted lead. Messages created after the deletion
 * belong to a new lead for the same sender (lead IDs are deterministic), so
 * they are kept.
 */
export async function deleteLeadMessages({ db, studioId, leadId, deletedAt }) {
  const messages = db.collection('studios').doc(studioId)
    .collection('leads').doc(leadId).collection('messages')
  const cutoff = deletedAt.getTime()
  const stale = (await messages.get()).docs.filter(
    (message) => millis(message.data().createdAt) <= cutoff,
  )
  for (let start = 0; start < stale.length; start += 400) {
    const batch = db.batch()
    stale.slice(start, start + 400).forEach((message) => batch.delete(message.ref))
    await batch.commit()
  }
  return { deleted: stale.length }
}
