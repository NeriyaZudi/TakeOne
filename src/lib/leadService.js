import {
  collection,
  deleteDoc,
  getDocs,
  orderBy,
  query,
  where,
  doc,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from './firebase'
import { attentionRank } from './leadPipeline'

const reanalyzeWhatsAppLead = httpsCallable(functions, 'reanalyzeWhatsAppLead')
const markDiscoveryCall = httpsCallable(functions, 'markDiscovery')
const sendLeadProposalCall = httpsCallable(functions, 'sendLeadProposal')
const advanceLeadToNegotiationCall = httpsCallable(functions, 'advanceLeadToNegotiation')
const confirmLeadPaymentCall = httpsCallable(functions, 'confirmLeadPayment')
const closeLeadCall = httpsCallable(functions, 'closeLead')
const restoreLeadCall = httpsCallable(functions, 'restoreLead')
const markLeadFilteredCall = httpsCallable(functions, 'markLeadFiltered')
const sendLostSurveyCall = httpsCallable(functions, 'sendLostSurvey')
const getProposalByTokenCall = httpsCallable(functions, 'getProposalByToken')
const signContractCall = httpsCallable(functions, 'signContract')
const getLostSurveyCall = httpsCallable(functions, 'getLostSurvey')
const submitLostSurveyCall = httpsCallable(functions, 'submitLostSurvey')

export const LEAD_VIEWS = {
  open: ['NEW', 'DISCOVERY', 'PROPOSAL_SENT', 'NEGOTIATION', 'CONTRACT_SIGNED', 'CONTACTED'],
  won: ['WON'],
  lost: ['CLOSED_LOST', 'LOST'],
  filtered: ['FILTERED'],
}

// NEW_ENQUIRY has no chip because it is the default for the New tab.
export const INTENT_LABELS = {
  EXISTING_CLIENT: 'Existing client',
  PERSONAL: 'Personal',
  DELIVERY: 'Delivery',
  AUTOMATED: 'Automated message',
  VENDOR: 'Vendor',
  JOB_SEEKER: 'Job seeker',
  SPAM: 'Spam',
  WRONG_NUMBER: 'Wrong number',
}

export const EVENT_TYPE_LABELS = {
  wedding: 'Wedding',
  engagement: 'Engagement',
  henna: 'Henna',
  bar_mitzvah: 'Bar mitzvah',
  bat_mitzvah: 'Bat mitzvah',
  brit: 'Brit',
  birthday: 'Birthday',
  family: 'Family',
  corporate: 'Corporate',
  other: 'Other event',
}

function toMillis(timestamp) {
  if (!timestamp) return 0
  if (typeof timestamp.toMillis === 'function') return timestamp.toMillis()
  return timestamp.seconds ? timestamp.seconds * 1000 : 0
}

export async function getLeads(studioId, view = 'open') {
  if (!studioId) return []
  const statuses = LEAD_VIEWS[view]
  if (!statuses) return []
  const leads = collection(db, 'studios', studioId, 'leads')
  const snapshot = await getDocs(query(
    leads,
    where('status', 'in', statuses),
    orderBy('updatedAt', 'desc'),
  ))
  return snapshot.docs
    .map((lead) => ({ id: lead.id, ...lead.data() }))
    .sort((a, b) => attentionRank(a.status) - attentionRank(b.status)
      || toMillis(b.updatedAt) - toMillis(a.updatedAt))
}

async function run(callable, data) {
  const { data: result } = await callable(data)
  return result
}

export function markDiscovery(studioId, leadId) {
  return run(markDiscoveryCall, { studioId, leadId })
}

export function sendLeadProposal(studioId, leadId, proposal) {
  return run(sendLeadProposalCall, { studioId, leadId, ...proposal })
}

export function advanceLeadToNegotiation(studioId, leadId) {
  return run(advanceLeadToNegotiationCall, { studioId, leadId })
}

export function confirmLeadPayment(studioId, leadId) {
  return run(confirmLeadPaymentCall, { studioId, leadId })
}

export function closeLead(studioId, leadId, details) {
  return run(closeLeadCall, { studioId, leadId, ...details })
}

export function restoreLead(studioId, leadId) {
  return run(restoreLeadCall, { studioId, leadId })
}

export function markLeadFiltered(studioId, leadId) {
  return run(markLeadFilteredCall, { studioId, leadId })
}

export function sendLostSurvey(studioId, leadId, appOrigin) {
  return run(sendLostSurveyCall, { studioId, leadId, appOrigin })
}

export function getProposalByToken(token) {
  return run(getProposalByTokenCall, { token })
}

export function signContract(token, signerName) {
  return run(signContractCall, { token, signerName })
}

export function getLostSurvey(token) {
  return run(getLostSurveyCall, { token })
}

export function submitLostSurvey(token, reason) {
  return run(submitLostSurveyCall, { token, reason })
}

export function pipelineErrorMessage(error, fallback) {
  if (
    error?.code === 'functions/invalid-argument'
    || error?.code === 'functions/failed-precondition'
    || error?.code === 'functions/not-found'
    || error?.code === 'functions/permission-denied'
  ) {
    return error.message
  }
  return fallback
}

// The lead's messages are removed by a Cloud Function trigger.
export async function deleteLead(studioId, leadId) {
  await deleteDoc(doc(db, 'studios', studioId, 'leads', leadId))
}

export async function reanalyzeLead(studioId, leadId) {
  const { data } = await reanalyzeWhatsAppLead({ studioId, leadId })
  return data
}

const FIELD_LABELS = {
  name: 'name',
  eventDate: 'event date',
  eventType: 'event type',
  notes: 'notes',
}

function listLabels(fields) {
  const labels = fields.map((field) => FIELD_LABELS[field] || field)
  if (labels.length < 2) return labels.join('')
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`
}

export function reanalysisMessage(result) {
  const count = result.analyzedMessages
  const scope = `${count} message${count === 1 ? '' : 's'}`
  if (!result.isLead) {
    return result.status === 'FILTERED'
      ? `Analyzed ${scope}. The AI judged this not to be an event enquiry and moved it to Filtered.`
      : `Analyzed ${scope}. The AI judged this not to be an event enquiry.`
  }
  if (!result.changedFields?.length) return `Analyzed ${scope}. No new details found.`
  const updated = listLabels(result.changedFields)
  return `Analyzed ${scope}. Updated ${updated}.`
}

export function reanalysisErrorMessage(error) {
  if (error?.code === 'functions/failed-precondition' || error?.code === 'functions/not-found') {
    return error.message
  }
  if (error?.code === 'functions/unavailable') {
    return 'The AI could not analyze this lead. Try again shortly.'
  }
  return 'Could not re-analyze this lead. Please try again.'
}
