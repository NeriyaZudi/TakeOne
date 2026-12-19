import { EVENT_TYPES } from '../whatsapp/leadModel.js'

export const PIPELINE_STATUSES = [
  'NEW',
  'DISCOVERY',
  'PROPOSAL_SENT',
  'NEGOTIATION',
  'CONTRACT_SIGNED',
  'WON',
]

export const OPEN_STATUSES = [
  'NEW',
  'DISCOVERY',
  'PROPOSAL_SENT',
  'NEGOTIATION',
  'CONTRACT_SIGNED',
]

export const LOST_REASONS = [
  'UNAVAILABLE_DATE',
  'TOO_EXPENSIVE',
  'STYLE_MISMATCH',
  'NO_RESPONSE',
  'CHOSE_COMPETITOR',
  'OTHER',
]

export const PROPOSAL_CHANNELS = ['WHATSAPP', 'EMAIL', 'BOTH']

const HISTORY_LIMIT = 50
const OPTIONAL_STAGES = new Set(['DISCOVERY', 'NEGOTIATION'])

export class PipelineError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'PipelineError'
    this.code = code
  }
}

export function normalizeStatus(status) {
  if (status === 'CONTACTED') return 'DISCOVERY'
  if (status === 'LOST') return 'CLOSED_LOST'
  return status
}

/** The model may only move a lead between NEW and FILTERED. */
export function isAiOwnedStatus(status) {
  const normalized = normalizeStatus(status)
  return normalized === 'NEW' || normalized === 'FILTERED'
}

export function timestampMillis(value) {
  if (!value) return 0
  if (value instanceof Date) return value.getTime()
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (typeof value === 'number') return value
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? 0 : parsed
  }
  return 0
}

function assertFrom(status, allowed) {
  if (!allowed.includes(status)) {
    throw new PipelineError(
      'failed-precondition',
      'This lead cannot be moved there from its current stage.',
    )
  }
}

function appendHistory(lead, entry) {
  const history = Array.isArray(lead.statusHistory) ? lead.statusHistory : []
  return [...history, entry].slice(-HISTORY_LIMIT)
}

function commit(lead, nextStatus, entry, patch = {}, { clear = [] } = {}) {
  const current = normalizeStatus(lead.status)
  const statusChanged = current !== nextStatus
  return {
    status: nextStatus,
    statusChanged,
    enteredAtMs: statusChanged ? entry.at : lead.statusEnteredAtMs ?? entry.at,
    statusHistory: appendHistory(lead, {
      status: nextStatus,
      at: entry.at,
      source: entry.source,
      byUid: entry.byUid ?? null,
      note: entry.note ?? null,
    }),
    patch,
    clear,
  }
}

function entry(command, now, note) {
  return {
    at: now.getTime(),
    source: command.source || 'USER',
    byUid: command.byUid ?? null,
    note: note ?? null,
  }
}

function assertEventType(eventType) {
  if (!EVENT_TYPES.includes(eventType)) {
    throw new PipelineError('invalid-argument', 'Choose an event type before sending the proposal.')
  }
}

function assertPrice(price) {
  if (!Number.isFinite(price) || price <= 0 || price > 1_000_000) {
    throw new PipelineError('invalid-argument', 'Enter a price greater than zero.')
  }
}

/**
 * Pure sales transition. `command.type` is one of markDiscovery, sendProposal,
 * advance, sign, confirmPayment, close, restore, filter.
 * Returns the next status, the history to store, a field patch, and dotted
 * paths to delete. Callers add server timestamps.
 */
export function transition(lead, command, now = new Date()) {
  const status = normalizeStatus(lead?.status)
  const sourceEntry = entry(command, now, command.note)

  switch (command.type) {
    case 'markDiscovery':
      assertFrom(status, ['NEW', 'FILTERED'])
      return commit(lead, 'DISCOVERY', sourceEntry)
    case 'sendProposal': {
      assertFrom(status, ['NEW', 'DISCOVERY', 'PROPOSAL_SENT', 'NEGOTIATION'])
      assertEventType(command.eventType)
      assertPrice(command.price)
      if (!PROPOSAL_CHANNELS.includes(command.channel)) {
        throw new PipelineError('invalid-argument', 'Choose WhatsApp, email, or both.')
      }
      const nextStatus = status === 'NEGOTIATION' || status === 'PROPOSAL_SENT'
        ? status
        : 'PROPOSAL_SENT'
      const revision = (lead.proposal?.revision || 0) + 1
      return commit(
        lead,
        nextStatus,
        { ...sourceEntry, note: revision > 1 && lead.proposal ? 'proposal_resent' : 'proposal_sent' },
        {
          eventType: command.eventType,
          ...(command.contactName ? { name: command.contactName } : {}),
          ...(command.eventDate ? { eventDate: command.eventDate } : {}),
          ...(command.email ? { email: command.email } : {}),
          proposal: {
            proposalId: command.proposalId,
            token: command.token,
            sentAt: now,
            sentByUid: command.byUid ?? null,
            channel: command.channel,
            packageId: command.packageId ?? null,
            packageName: command.packageName ?? null,
            price: command.price,
            currency: 'ILS',
            eventType: command.eventType,
            eventDate: command.eventDate ?? null,
            contactName: command.contactName ?? null,
            proposalUrl: command.proposalUrl,
            whatsappUrl: command.whatsappUrl ?? null,
            revision,
            status: 'SENT',
          },
        },
      )
    }
    case 'advance':
      assertFrom(status, ['PROPOSAL_SENT'])
      if (!lead.proposal?.proposalUrl) {
        throw new PipelineError('failed-precondition', 'Send a proposal before moving into negotiation.')
      }
      return commit(lead, 'NEGOTIATION', sourceEntry)
    case 'sign':
      assertFrom(status, ['PROPOSAL_SENT', 'NEGOTIATION'])
      if (!command.signerName) {
        throw new PipelineError('invalid-argument', 'A signer name is required.')
      }
      return commit(lead, 'CONTRACT_SIGNED', { ...sourceEntry, source: 'CLIENT', note: 'contract_signed' }, {
        contract: {
          signedAt: now,
          signerName: command.signerName,
          paymentStatus: 'PENDING',
          verifiedByUid: null,
          verifiedAt: null,
          proposalId: lead.proposal?.proposalId ?? null,
        },
      })
    case 'confirmPayment':
      assertFrom(status, ['CONTRACT_SIGNED'])
      return commit(lead, 'WON', { ...sourceEntry, note: 'payment_confirmed' }, {
        projectId: command.projectId,
        contract: {
          ...(lead.contract || {}),
          paymentStatus: 'RECEIVED',
          verifiedByUid: command.byUid ?? null,
          verifiedAt: now,
        },
      }, { clear: silenceClears() })
    case 'close': {
      assertFrom(status, OPEN_STATUSES)
      if (!LOST_REASONS.includes(command.reason)) {
        throw new PipelineError('invalid-argument', 'Choose why the lead was lost.')
      }
      const notes = typeof command.notes === 'string' ? command.notes.trim() : ''
      if (command.reason === 'OTHER' && !notes) {
        throw new PipelineError('invalid-argument', 'Add a note when the reason is Other.')
      }
      if (notes.length > 2000) {
        throw new PipelineError('invalid-argument', 'Keep the note under 2000 characters.')
      }
      return commit(lead, 'CLOSED_LOST', { ...sourceEntry, note: command.reason }, {
        lostReason: command.reason,
        lostNotes: notes || null,
        lostAt: now,
        lostByUid: command.byUid ?? null,
        closedFromStatus: status,
      }, { clear: silenceClears() })
    }
    case 'restore':
      assertFrom(status, ['FILTERED', 'CLOSED_LOST'])
      return commit(lead, 'NEW', { ...sourceEntry, note: 'restored' }, {}, {
        clear: ['lostReason', 'lostNotes', 'lostAt', 'lostByUid', 'closedFromStatus', 'survey'],
      })
    case 'filter':
      assertFrom(status, OPEN_STATUSES)
      return commit(lead, 'FILTERED', { ...sourceEntry, note: 'filtered' }, {}, {
        clear: silenceClears(),
      })
    default:
      throw new PipelineError('invalid-argument', 'Unknown lead transition.')
  }
}

function silenceClears() {
  return [
    'automation.noResponseDueAt',
    'automation.checkInDueAt',
    'automation.negotiationFollowUpDueAt',
  ]
}

export function migrationUpdate(lead) {
  if (lead?.status === 'CONTACTED') return { status: 'DISCOVERY' }
  if (lead?.status === 'LOST') {
    return {
      status: 'CLOSED_LOST',
      lostReason: lead.lostReason || 'OTHER',
      closedFromStatus: lead.closedFromStatus ?? null,
    }
  }
  return null
}

const OPTIONAL_FOR_DISPLAY = OPTIONAL_STAGES

export function visitedStatuses(history) {
  return new Set((Array.isArray(history) ? history : []).map((item) => normalizeStatus(item?.status)))
}

/** Chevron states for a lead. FILTERED returns an empty list (the path is hidden). */
export function stageStates(lead) {
  const status = normalizeStatus(lead?.status)
  if (status === 'FILTERED') return []
  const history = Array.isArray(lead?.statusHistory) ? lead.statusHistory : []
  const visited = visitedStatuses(history)
  const knownHistory = history.length > 0

  if (status === 'CLOSED_LOST') {
    const fromIndex = PIPELINE_STATUSES.indexOf(normalizeStatus(lead?.closedFromStatus))
    return PIPELINE_STATUSES.map((stage, index) => ({
      status: stage,
      state: fromIndex < 0
        ? 'upcoming'
        : index < fromIndex
          ? 'done'
          : index === fromIndex
            ? 'lost'
            : 'upcoming',
    }))
  }

  const activeIndex = PIPELINE_STATUSES.indexOf(status)
  return PIPELINE_STATUSES.map((stage, index) => {
    if (index === activeIndex) {
      return { status: stage, state: status === 'CONTRACT_SIGNED' ? 'attention' : 'active' }
    }
    if (activeIndex >= 0 && index < activeIndex) {
      if (knownHistory && OPTIONAL_FOR_DISPLAY.has(stage) && !visited.has(stage)) {
        return { status: stage, state: 'skipped' }
      }
      return { status: stage, state: 'done' }
    }
    return { status: stage, state: 'upcoming' }
  })
}
