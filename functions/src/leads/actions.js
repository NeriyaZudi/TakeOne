import { randomBytes } from 'node:crypto'
import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { assertStudioMember } from '../whatsapp/connectionStatus.js'
import { EVENT_TYPES } from '../whatsapp/leadModel.js'
import {
  eventLabel,
  mailDocument,
  proposalText,
  publicOrigin,
  surveyText,
  whatsAppUrl,
} from './dispatch.js'
import { LOST_REASONS, PipelineError, transition } from './pipeline.js'
import { pipelineSettings, silenceWindow } from './settings.js'

const LEAD_ID = /^[0-9a-f]{64}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const EVENT_DATE = /^\d{4}-\d{2}-\d{2}$/

function fail(error) {
  if (error instanceof PipelineError) throw new HttpsError(error.code, error.message)
  throw error
}

function assertLeadId(leadId) {
  if (typeof leadId !== 'string' || !LEAD_ID.test(leadId)) {
    throw new HttpsError('invalid-argument', 'A lead is required.')
  }
}

function leadRef(db, studioId, leadId) {
  return db.collection('studios').doc(studioId).collection('leads').doc(leadId)
}

function settingsRef(db, studioId) {
  return db.collection('studios').doc(studioId).collection('settings').doc('pipeline')
}

async function readSettings(tx, db, studioId) {
  const snap = await tx.get(settingsRef(db, studioId))
  return pipelineSettings(snap.exists ? snap.data() : null)
}

function fieldsFromTransition(result, extra = {}) {
  const fields = {
    status: result.status,
    statusHistory: result.statusHistory,
    updatedAt: FieldValue.serverTimestamp(),
    ...result.patch,
    ...extra,
  }
  if (result.statusChanged) {
    fields.statusEnteredAt = FieldValue.serverTimestamp()
    fields.statusEnteredAtMs = result.enteredAtMs
  }
  for (const path of result.clear) fields[path] = FieldValue.delete()
  return fields
}

function historyView(history) {
  return (history || []).map((item) => ({ status: item.status, note: item.note ?? null }))
}

function proposalView(proposal) {
  if (!proposal) return null
  return {
    proposalId: proposal.proposalId,
    channel: proposal.channel,
    packageId: proposal.packageId ?? null,
    packageName: proposal.packageName ?? null,
    price: proposal.price,
    currency: proposal.currency || 'ILS',
    eventType: proposal.eventType,
    eventDate: proposal.eventDate ?? null,
    contactName: proposal.contactName ?? null,
    proposalUrl: proposal.proposalUrl,
    whatsappUrl: proposal.whatsappUrl ?? null,
    revision: proposal.revision,
    status: proposal.status,
  }
}

function responseFrom(result, extra = {}) {
  return {
    status: result.status,
    statusHistory: historyView(result.statusHistory),
    ...extra,
  }
}

async function withMemberLead({ db, uid, studioId, leadId, source = 'USER' }, mutate) {
  try {
    if (source === 'USER') await assertStudioMember(db, studioId, uid)
    else if (source !== 'AUTOMATION') {
      throw new HttpsError('permission-denied', 'You are not a member of this studio.')
    }
    assertLeadId(leadId)
    const ref = leadRef(db, studioId, leadId)
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref)
      if (!snap.exists) throw new HttpsError('not-found', 'This lead no longer exists.')
      return mutate(tx, ref, snap.data())
    })
  } catch (error) {
    fail(error)
  }
}

function parseEventDate(value) {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || !EVENT_DATE.test(value)) {
    throw new PipelineError('invalid-argument', 'Event date must be YYYY-MM-DD.')
  }
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new PipelineError('invalid-argument', 'Event date must be YYYY-MM-DD.')
  }
  return value
}

function parseName(value) {
  if (value == null || value === '') return null
  if (typeof value !== 'string') {
    throw new PipelineError('invalid-argument', 'Contact name is too long.')
  }
  const name = value.trim()
  if (!name) return null
  if (name.length > 100) throw new PipelineError('invalid-argument', 'Contact name is too long.')
  return name
}

function parseEmail(value, required) {
  if (value == null || value === '') {
    if (required) throw new PipelineError('invalid-argument', 'An email address is required for email delivery.')
    return null
  }
  if (typeof value !== 'string' || !EMAIL.test(value.trim()) || value.trim().length > 200) {
    throw new PipelineError('invalid-argument', 'Enter a valid email address.')
  }
  return value.trim()
}

function token() {
  return randomBytes(32).toString('base64url')
}

function newId() {
  return randomBytes(10).toString('hex')
}

function toIso(value) {
  if (!value) return null
  if (value instanceof Date) return value.toISOString()
  if (typeof value.toDate === 'function') return value.toDate().toISOString()
  return null
}

export async function markDiscovery({ db, uid, input = {} }) {
  const { studioId, leadId } = input
  return withMemberLead({ db, uid, studioId, leadId }, async (tx, ref, lead) => {
    const now = new Date()
    const settings = await readSettings(tx, db, studioId)
    const result = transition(lead, { type: 'markDiscovery', byUid: uid }, now)
    const silence = silenceWindow(now, settings)
    tx.update(ref, fieldsFromTransition(result, {
      'automation.noResponseDueAt': silence.noResponseDueAt,
      'automation.checkInDueAt': silence.checkInDueAt || FieldValue.delete(),
      'automation.checkInMode': silence.checkInMode,
      'automation.checkInSentAt': FieldValue.delete(),
      'automation.checkInDraft': FieldValue.delete(),
    }))
    return responseFrom(result)
  })
}

export async function sendProposal({ db, uid, input = {}, fallbackOrigin = '' }) {
  const { studioId, leadId } = input
  const channel = input.channel
  let email
  let contactName
  let eventDate
  let origin
  try {
    email = parseEmail(input.email, channel === 'EMAIL' || channel === 'BOTH')
    contactName = parseName(input.contactName)
    eventDate = parseEventDate(input.eventDate)
    origin = publicOrigin(input.appOrigin, fallbackOrigin)
  } catch (error) {
    fail(error)
  }
  const emailAddress = email
  const parsedName = contactName
  const parsedDate = eventDate
  const appOrigin = origin
  const eventType = input.eventType
  if (!EVENT_TYPES.includes(eventType)) {
    throw new HttpsError('invalid-argument', 'Choose an event type before sending the proposal.')
  }
  const price = typeof input.price === 'number' ? input.price : Number(input.price)
  let packageName = null
  const packageId = typeof input.packageId === 'string' && input.packageId.trim()
    ? input.packageId.trim()
    : null
  if (packageId) {
    if (!/^[A-Za-z0-9]{1,128}$/.test(packageId)) {
      throw new HttpsError('invalid-argument', 'That package is not in your catalog.')
    }
    const pkg = await db.collection('packages').doc(packageId).get()
    if (!pkg.exists || pkg.data().freelancerUid !== uid) {
      throw new HttpsError('permission-denied', 'That package is not in your catalog.')
    }
    packageName = typeof pkg.data().packageName === 'string' ? pkg.data().packageName : null
  }

  return withMemberLead({ db, uid, studioId, leadId }, async (tx, ref, lead) => {
    const now = new Date()
    const [settings, studio] = await Promise.all([
      readSettings(tx, db, studioId),
      tx.get(db.collection('studios').doc(studioId)),
    ])
    const proposalToken = token()
    const proposalId = newId()
    const proposalUrl = `${appOrigin}/p/${proposalToken}`
    const text = proposalText({
      contactName: parsedName || lead.name || lead.profileName || null,
      eventType,
      price,
      url: proposalUrl,
    })
    const shareUrl = whatsAppUrl(lead.phoneE164, text)
    const result = transition(lead, {
      type: 'sendProposal',
      byUid: uid,
      eventType,
      price,
      channel,
      email: emailAddress,
      contactName: parsedName,
      eventDate: parsedDate,
      packageId,
      packageName,
      proposalId,
      token: proposalToken,
      proposalUrl,
      whatsappUrl: shareUrl,
    }, now)

    if (lead.proposal?.token) {
      tx.set(
        db.collection('proposalTokens').doc(lead.proposal.token),
        { status: 'SUPERSEDED' },
        { merge: true },
      )
      if (lead.proposal.proposalId) {
        tx.set(
          ref.collection('proposals').doc(lead.proposal.proposalId),
          { status: 'SUPERSEDED' },
          { merge: true },
        )
      }
    }

    const proposal = result.patch.proposal
    tx.set(ref.collection('proposals').doc(proposalId), proposal)
    tx.set(db.collection('proposalTokens').doc(proposalToken), {
      studioId,
      leadId,
      proposalId,
      status: 'SENT',
      createdAt: FieldValue.serverTimestamp(),
    })
    if (channel === 'EMAIL' || channel === 'BOTH') {
      const subject = `הצעת מחיר — ${eventLabel(eventType)}`
      tx.set(db.collection('mail').doc(newId()), mailDocument({
        to: emailAddress,
        subject: studio.exists && studio.data().name ? `${subject} · ${studio.data().name}` : subject,
        text,
      }))
    }

    const silence = silenceWindow(now, settings)
    tx.update(ref, fieldsFromTransition(result, {
      'automation.noResponseDueAt': silence.noResponseDueAt,
      'automation.checkInDueAt': silence.checkInDueAt || FieldValue.delete(),
      'automation.checkInMode': silence.checkInMode,
      'automation.checkInSentAt': FieldValue.delete(),
      'automation.checkInDraft': FieldValue.delete(),
    }))
    return responseFrom(result, {
      proposal: proposalView(proposal),
      email: emailAddress || lead.email || null,
      eventType,
      eventDate: parsedDate || lead.eventDate || null,
      name: parsedName || lead.name || null,
    })
  })
}

export async function advanceToNegotiation({ db, uid, input = {}, enqueueFollowUp }) {
  const { studioId, leadId } = input
  const scheduled = await withMemberLead({ db, uid, studioId, leadId }, async (tx, ref, lead) => {
    const now = new Date()
    const settings = await readSettings(tx, db, studioId)
    const result = transition(lead, { type: 'advance', byUid: uid }, now)
    const due = new Date(now.getTime() + settings.negotiationFollowUpHours * 3_600_000)
    tx.update(ref, fieldsFromTransition(result, {
      'automation.negotiationFollowUpDueAt': due,
      'automation.negotiationFollowUpSentAt': FieldValue.delete(),
      'automation.negotiationFollowUpDraft': FieldValue.delete(),
    }))
    return {
      response: responseFrom(result, {
        automation: {
          negotiationFollowUpDueAt: due.toISOString(),
          negotiationFollowUpDraft: null,
          checkInDraft: lead.automation?.checkInDraft ?? null,
        },
      }),
      due,
      enteredAtMs: result.enteredAtMs,
    }
  })

  let followUpScheduled = false
  if (enqueueFollowUp) {
    try {
      await enqueueFollowUp(
        { studioId, leadId, enteredAtMs: scheduled.enteredAtMs },
        scheduled.due,
      )
      followUpScheduled = true
    } catch (error) {
      const code = error?.code
      if (code === 'functions/task-already-exists' || code === 'already-exists' || code === 6) {
        followUpScheduled = true
      } else {
        console.error('Negotiation follow-up task was not enqueued', { studioId, leadId, error: error?.message })
      }
    }
  }
  return { ...scheduled.response, followUpScheduled }
}

export async function confirmPayment({ db, uid, input = {} }) {
  const { studioId, leadId } = input
  return withMemberLead({ db, uid, studioId, leadId }, async (tx, ref, lead) => {
    const now = new Date()
    const projectRef = db.collection('studios').doc(studioId).collection('projects').doc(newId())
    const result = transition(lead, {
      type: 'confirmPayment',
      byUid: uid,
      projectId: projectRef.id,
    }, now)
    const proposal = lead.proposal || {}
    tx.set(projectRef, {
      leadId,
      name: lead.name || lead.profileName || lead.phoneE164 || null,
      phoneE164: lead.phoneE164 || null,
      eventType: proposal.eventType || lead.eventType || null,
      eventDate: proposal.eventDate || lead.eventDate || null,
      packageName: proposal.packageName || null,
      price: proposal.price ?? null,
      currency: 'ILS',
      status: 'ACTIVE',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
    tx.update(ref, fieldsFromTransition(result))
    return responseFrom(result, {
      projectId: projectRef.id,
      contract: {
        paymentStatus: 'RECEIVED',
        signerName: lead.contract?.signerName ?? null,
      },
    })
  })
}

export async function closeLead({ db, uid, input = {}, source = 'USER' }) {
  const { studioId, leadId } = input
  return withMemberLead({ db, uid, studioId, leadId, source }, async (tx, ref, lead) => {
    const now = new Date()
    const result = transition(lead, {
      type: 'close',
      byUid: uid,
      source,
      reason: input.lostReason,
      notes: input.lostNotes,
    }, now)
    tx.update(ref, fieldsFromTransition(result))
    return responseFrom(result, {
      lostReason: result.patch.lostReason,
      lostNotes: result.patch.lostNotes,
      closedFromStatus: result.patch.closedFromStatus,
    })
  })
}

export async function restoreLead({ db, uid, input = {} }) {
  const { studioId, leadId } = input
  return withMemberLead({ db, uid, studioId, leadId }, async (tx, ref, lead) => {
    const now = new Date()
    const settings = await readSettings(tx, db, studioId)
    const result = transition(lead, { type: 'restore', byUid: uid }, now)
    const silence = silenceWindow(now, settings)
    tx.update(ref, fieldsFromTransition(result, {
      'automation.noResponseDueAt': silence.noResponseDueAt,
      'automation.checkInDueAt': silence.checkInDueAt || FieldValue.delete(),
      'automation.checkInMode': silence.checkInMode,
      'automation.checkInSentAt': FieldValue.delete(),
      'automation.checkInDraft': FieldValue.delete(),
    }))
    return responseFrom(result, {
      lostReason: null,
      lostNotes: null,
      closedFromStatus: null,
      survey: null,
    })
  })
}

export async function markFiltered({ db, uid, input = {} }) {
  const { studioId, leadId } = input
  return withMemberLead({ db, uid, studioId, leadId }, async (tx, ref, lead) => {
    const result = transition(lead, { type: 'filter', byUid: uid }, new Date())
    tx.update(ref, fieldsFromTransition(result))
    return responseFrom(result)
  })
}

export async function sendLostSurvey({ db, uid, input = {}, fallbackOrigin = '' }) {
  const { studioId, leadId } = input
  return withMemberLead({ db, uid, studioId, leadId }, async (tx, ref, lead) => {
    if (lead.status !== 'CLOSED_LOST' && lead.status !== 'LOST') {
      throw new PipelineError('failed-precondition', 'Send the survey after the lead is closed.')
    }
    if (lead.survey?.sentAt) {
      throw new PipelineError('failed-precondition', 'A survey was already sent for this lead.')
    }
    const origin = publicOrigin(input.appOrigin, fallbackOrigin)
    const surveyToken = token()
    const surveyUrl = `${origin}/s/${surveyToken}`
    const text = surveyText(surveyUrl)
    const shareUrl = whatsAppUrl(lead.phoneE164, text)
    const now = new Date()
    tx.set(db.collection('surveyTokens').doc(surveyToken), {
      studioId,
      leadId,
      createdAt: FieldValue.serverTimestamp(),
    })
    if (lead.email) {
      tx.set(db.collection('mail').doc(newId()), mailDocument({
        to: lead.email,
        subject: 'נשמח להבין מה הכריע',
        text,
      }))
    }
    tx.update(ref, {
      survey: {
        sentAt: now,
        token: surveyToken,
        response: null,
        respondedAt: null,
        sentByUid: uid,
      },
      updatedAt: FieldValue.serverTimestamp(),
    })
    return {
      status: lead.status,
      survey: { sentAt: now.toISOString(), response: null },
      surveyUrl,
      whatsappUrl: shareUrl,
    }
  })
}

function proposalDto(proposal, studioName, tokenStatus) {
  let status = tokenStatus || proposal.status || 'SENT'
  if (status !== 'SUPERSEDED' && proposal.status === 'SIGNED') status = 'SIGNED'
  return {
    studioName: studioName || null,
    contactName: proposal.contactName || null,
    eventType: proposal.eventType || null,
    eventLabel: eventLabel(proposal.eventType),
    eventDate: proposal.eventDate || null,
    packageName: proposal.packageName || null,
    price: proposal.price ?? null,
    currency: proposal.currency || 'ILS',
    revision: proposal.revision || 1,
    status,
    signerName: null,
    signedAt: null,
  }
}

async function readProposal(db, proposalToken) {
  if (typeof proposalToken !== 'string' || !/^[A-Za-z0-9_-]{20,128}$/.test(proposalToken)) {
    throw new HttpsError('invalid-argument', 'A proposal link is required.')
  }
  const tokenSnap = await db.collection('proposalTokens').doc(proposalToken).get()
  if (!tokenSnap.exists) throw new HttpsError('not-found', 'This proposal link is not valid.')
  const tokenData = tokenSnap.data()
  const ref = leadRef(db, tokenData.studioId, tokenData.leadId)
  const [leadSnap, proposalSnap, studioSnap] = await Promise.all([
    ref.get(),
    ref.collection('proposals').doc(tokenData.proposalId).get(),
    db.collection('studios').doc(tokenData.studioId).get(),
  ])
  if (!leadSnap.exists || !proposalSnap.exists) {
    throw new HttpsError('not-found', 'This proposal link is not valid.')
  }
  return {
    tokenData,
    ref,
    lead: leadSnap.data(),
    proposal: proposalSnap.data(),
    studioName: studioSnap.exists ? studioSnap.data().name || null : null,
  }
}

export async function getProposal({ db, input = {} }) {
  try {
    const { proposal, studioName, tokenData, lead } = await readProposal(db, input.token)
    const dto = proposalDto(proposal, studioName, tokenData.status)
    if (lead.contract?.signedAt && tokenData.status !== 'SUPERSEDED') {
      dto.status = 'SIGNED'
      dto.signerName = lead.contract.signerName || null
      dto.signedAt = toIso(lead.contract.signedAt)
    }
    return dto
  } catch (error) {
    fail(error)
  }
}

export async function signContract({ db, input = {} }) {
  try {
    const signerName = parseName(input.signerName)
    if (!signerName) throw new PipelineError('invalid-argument', 'A signer name is required.')
    const loaded = await readProposal(db, input.token)
    return await db.runTransaction(async (tx) => {
      const tokenRef = db.collection('proposalTokens').doc(input.token)
      const proposalRef = loaded.ref.collection('proposals').doc(loaded.tokenData.proposalId)
      const [tokenSnap, leadSnap, proposalSnap] = await Promise.all([
        tx.get(tokenRef),
        tx.get(loaded.ref),
        tx.get(proposalRef),
      ])
      if (!tokenSnap.exists || !leadSnap.exists || !proposalSnap.exists) {
        throw new HttpsError('not-found', 'This proposal link is not valid.')
      }
      const tokenData = tokenSnap.data()
      const lead = leadSnap.data()
      if (tokenData.status === 'SUPERSEDED' || proposalSnap.data().status === 'SUPERSEDED') {
        throw new PipelineError('failed-precondition', 'A newer proposal was sent.')
      }
      if (lead.contract?.signedAt || lead.status === 'CONTRACT_SIGNED' || lead.status === 'WON') {
        const dto = proposalDto(
          { ...proposalSnap.data(), status: 'SIGNED' },
          loaded.studioName,
          'SIGNED',
        )
        dto.signerName = lead.contract?.signerName || null
        dto.signedAt = toIso(lead.contract?.signedAt)
        return dto
      }
      const now = new Date()
      const result = transition(lead, { type: 'sign', signerName, source: 'CLIENT' }, now)
      tx.update(loaded.ref, fieldsFromTransition(result))
      tx.set(proposalRef, { status: 'SIGNED', signedAt: now, signerName }, { merge: true })
      tx.set(tokenRef, { status: 'SIGNED' }, { merge: true })
      const dto = proposalDto({ ...proposalSnap.data(), status: 'SIGNED' }, loaded.studioName, 'SIGNED')
      dto.signerName = signerName
      dto.signedAt = now.toISOString()
      return dto
    })
  } catch (error) {
    fail(error)
  }
}

export async function getSurvey({ db, input = {} }) {
  try {
    const surveyToken = input.token
    if (typeof surveyToken !== 'string' || !/^[A-Za-z0-9_-]{20,128}$/.test(surveyToken)) {
      throw new HttpsError('invalid-argument', 'A survey link is required.')
    }
    const tokenSnap = await db.collection('surveyTokens').doc(surveyToken).get()
    if (!tokenSnap.exists) throw new HttpsError('not-found', 'This survey link is not valid.')
    const { studioId, leadId } = tokenSnap.data()
    const leadSnap = await leadRef(db, studioId, leadId).get()
    if (!leadSnap.exists) throw new HttpsError('not-found', 'This survey link is not valid.')
    const survey = leadSnap.data().survey || {}
    return {
      answered: Boolean(survey.response),
      response: survey.response || null,
    }
  } catch (error) {
    fail(error)
  }
}

export async function submitSurvey({ db, input = {} }) {
  try {
    const surveyToken = input.token
    if (typeof surveyToken !== 'string' || !/^[A-Za-z0-9_-]{20,128}$/.test(surveyToken)) {
      throw new HttpsError('invalid-argument', 'A survey link is required.')
    }
    return await db.runTransaction(async (tx) => {
      const tokenRef = db.collection('surveyTokens').doc(surveyToken)
      const tokenSnap = await tx.get(tokenRef)
      if (!tokenSnap.exists) throw new HttpsError('not-found', 'This survey link is not valid.')
      const { studioId, leadId } = tokenSnap.data()
      const ref = leadRef(db, studioId, leadId)
      const leadSnap = await tx.get(ref)
      if (!leadSnap.exists) throw new HttpsError('not-found', 'This survey link is not valid.')
      const survey = leadSnap.data().survey || {}
      if (survey.token !== surveyToken) {
        throw new HttpsError('not-found', 'This survey link is not valid.')
      }
      if (survey.response) return { answered: true, response: survey.response }
      const reason = input.reason
      if (!LOST_REASONS.includes(reason)) {
        throw new PipelineError('invalid-argument', 'Choose why the lead was lost.')
      }
      tx.update(ref, {
        'survey.response': reason,
        'survey.respondedAt': new Date(),
        updatedAt: FieldValue.serverTimestamp(),
      })
      return { answered: true, response: reason }
    })
  } catch (error) {
    fail(error)
  }
}
