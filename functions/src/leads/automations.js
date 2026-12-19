import { randomBytes } from 'node:crypto'
import { FieldValue } from 'firebase-admin/firestore'
import { closeLead } from './actions.js'
import { mailDocument, negotiationReminder } from './dispatch.js'
import { OPEN_STATUSES, normalizeStatus, timestampMillis } from './pipeline.js'
import { pipelineSettings } from './settings.js'

export function planLeadAutomation(lead, settings, nowMs) {
  const status = normalizeStatus(lead?.status)
  const automation = lead?.automation || {}
  const actions = []
  const followUpDue = timestampMillis(automation.negotiationFollowUpDueAt)
  if (
    status === 'NEGOTIATION'
    && followUpDue
    && followUpDue <= nowMs
    && !automation.negotiationFollowUpSentAt
  ) {
    actions.push({
      type: 'negotiation-draft',
      draft: negotiationReminder(lead, settings),
    })
  }

  if (!OPEN_STATUSES.includes(status)) return actions

  const checkInDue = timestampMillis(automation.checkInDueAt)
  const closeDue = timestampMillis(automation.noResponseDueAt)
  const checkInPending = settings.checkInMode !== 'off'
    && checkInDue
    && checkInDue <= nowMs
    && !automation.checkInSentAt
  if (checkInPending) {
    actions.push({
      type: 'check-in',
      draft: settings.checkInTemplate,
      email: settings.checkInMode === 'send' ? lead.email || null : null,
    })
    return actions
  }
  if (closeDue && closeDue <= nowMs) actions.push({ type: 'no-response' })
  return actions
}

function leadPath(studioId, leadId) {
  return { studioId, leadId }
}

export async function listDueLeads(db, now) {
  const studios = await db.collection('studios').get()
  const seen = new Set()
  const due = []
  for (const studio of studios.docs) {
    const silence = await studio.ref.collection('leads')
      .where('automation.noResponseDueAt', '<=', now)
      .get()
    const followUps = await studio.ref.collection('leads')
      .where('automation.negotiationFollowUpDueAt', '<=', now)
      .get()
    for (const lead of [...silence.docs, ...followUps.docs]) {
      if (seen.has(lead.ref.path)) continue
      seen.add(lead.ref.path)
      const parts = lead.ref.path.split('/')
      due.push(leadPath(parts[1], parts[3]))
    }
  }
  return due
}

export async function applyDueLead({ db, studioId, leadId, settings, now }) {
  const ref = db.collection('studios').doc(studioId).collection('leads').doc(leadId)
  let email = null
  let shouldClose = false
  await db.runTransaction(async (tx) => {
    email = null
    shouldClose = false
    const snap = await tx.get(ref)
    if (!snap.exists) return
    const lead = snap.data()
    const plan = planLeadAutomation(lead, settings, now.getTime())
    const update = {}
    for (const action of plan) {
      if (action.type === 'negotiation-draft') {
        update['automation.negotiationFollowUpDraft'] = action.draft
        update['automation.negotiationFollowUpSentAt'] = now
      } else if (action.type === 'check-in') {
        update['automation.checkInDraft'] = action.draft
        update['automation.checkInSentAt'] = now
        if (action.email) email = { to: action.email, text: action.draft }
      } else if (action.type === 'no-response') {
        shouldClose = true
      }
    }
    if (Object.keys(update).length) {
      update.updatedAt = FieldValue.serverTimestamp()
      tx.update(ref, update)
    }
  })

  if (email) {
    await db.collection('mail').doc(randomBytes(10).toString('hex')).set(mailDocument({
      to: email.to,
      subject: 'בדיקה קצרה',
      text: email.text,
    }))
  }
  if (shouldClose) {
    await closeLead({
      db,
      uid: null,
      input: { studioId, leadId, lostReason: 'NO_RESPONSE' },
      source: 'AUTOMATION',
    })
  }
}

async function settingsFor(db, studioId, cache) {
  if (!cache.has(studioId)) {
    const snap = await db.collection('studios').doc(studioId).collection('settings').doc('pipeline').get()
    cache.set(studioId, pipelineSettings(snap.exists ? snap.data() : null))
  }
  return cache.get(studioId)
}

export async function sweepDueLeads({ db, now = new Date(), listCandidates = listDueLeads }) {
  const candidates = await listCandidates(db, now)
  const cache = new Map()
  for (const candidate of candidates) {
    const settings = await settingsFor(db, candidate.studioId, cache)
    await applyDueLead({ db, ...candidate, settings, now })
  }
  return { scanned: candidates.length }
}

export async function applyNegotiationFollowUp({ db, studioId, leadId, enteredAtMs }) {
  const settingsSnap = await db.collection('studios').doc(studioId).collection('settings').doc('pipeline').get()
  const settings = pipelineSettings(settingsSnap.exists ? settingsSnap.data() : null)
  const ref = db.collection('studios').doc(studioId).collection('leads').doc(leadId)
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) return
    const lead = snap.data()
    if (normalizeStatus(lead.status) !== 'NEGOTIATION') return
    if (lead.statusEnteredAtMs !== enteredAtMs) return
    if (lead.automation?.negotiationFollowUpSentAt) return
    tx.update(ref, {
      'automation.negotiationFollowUpDraft': negotiationReminder(lead, settings),
      'automation.negotiationFollowUpSentAt': new Date(),
      updatedAt: FieldValue.serverTimestamp(),
    })
  })
}
