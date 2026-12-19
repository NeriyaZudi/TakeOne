// Keep status ids aligned with functions/src/leads/pipeline.js.
export const PIPELINE_STAGES = [
  { status: 'NEW', label: 'New', hebrew: 'ליד חדש' },
  { status: 'DISCOVERY', label: 'Discovery', hebrew: 'בירור צרכים' },
  { status: 'PROPOSAL_SENT', label: 'Proposal', hebrew: 'הצעת מחיר נשלחה' },
  { status: 'NEGOTIATION', label: 'Negotiation', hebrew: 'משא ומתן' },
  { status: 'CONTRACT_SIGNED', label: 'Signed', hebrew: 'חוזה חתום' },
  { status: 'WON', label: 'Won', hebrew: 'עסקה פעילה' },
]

export const LOST_REASONS = [
  { id: 'UNAVAILABLE_DATE', label: 'תאריך תפוס' },
  { id: 'TOO_EXPENSIVE', label: 'יקר מדי' },
  { id: 'STYLE_MISMATCH', label: 'הסגנון לא מתאים' },
  { id: 'NO_RESPONSE', label: 'אין מענה' },
  { id: 'CHOSE_COMPETITOR', label: 'בחרו ספק אחר' },
  { id: 'OTHER', label: 'אחר' },
]

export const LOST_REASON_LABELS = Object.fromEntries(
  LOST_REASONS.map((reason) => [reason.id, reason.label]),
)

export const PACKAGE_EVENT_TO_LEAD = {
  Wedding: 'wedding',
  Brit: 'brit',
  'Bar Mitzvah': 'bar_mitzvah',
  'Bat Mitzvah': 'bat_mitzvah',
  Other: 'other',
}

const OPTIONAL = new Set(['DISCOVERY', 'NEGOTIATION'])

export function normalizeStatus(status) {
  if (status === 'CONTACTED') return 'DISCOVERY'
  if (status === 'LOST') return 'CLOSED_LOST'
  return status
}

export function attentionRank(status) {
  return normalizeStatus(status) === 'CONTRACT_SIGNED' ? 0 : 1
}

export function presentStages(lead) {
  const status = normalizeStatus(lead?.status)
  if (status === 'FILTERED') return []
  const history = Array.isArray(lead?.statusHistory) ? lead.statusHistory : []
  const visited = new Set(history.map((entry) => normalizeStatus(entry?.status)))
  const knownHistory = history.length > 0

  if (status === 'CLOSED_LOST') {
    const fromIndex = PIPELINE_STAGES.findIndex(
      (stage) => stage.status === normalizeStatus(lead?.closedFromStatus),
    )
    return PIPELINE_STAGES.map((stage, index) => ({
      ...stage,
      state: fromIndex < 0
        ? 'upcoming'
        : index < fromIndex
          ? 'done'
          : index === fromIndex
            ? 'lost'
            : 'upcoming',
    }))
  }

  const activeIndex = PIPELINE_STAGES.findIndex((stage) => stage.status === status)
  return PIPELINE_STAGES.map((stage, index) => {
    if (index === activeIndex) {
      return { ...stage, state: status === 'CONTRACT_SIGNED' ? 'attention' : 'active' }
    }
    if (activeIndex >= 0 && index < activeIndex) {
      if (knownHistory && OPTIONAL.has(stage.status) && !visited.has(stage.status)) {
        return { ...stage, state: 'skipped' }
      }
      return { ...stage, state: 'done' }
    }
    return { ...stage, state: 'upcoming' }
  })
}

export function nextAction(lead) {
  switch (normalizeStatus(lead?.status)) {
    case 'NEW':
      return {
        id: 'call',
        label: 'התקשר לבירור',
        href: lead?.phoneE164 ? `tel:${lead.phoneE164}` : undefined,
      }
    case 'DISCOVERY':
      return { id: 'openProposal', label: 'שלח הצעת מחיר' }
    case 'PROPOSAL_SENT':
      return { id: 'startNegotiation', label: 'העבר למשא ומתן' }
    case 'NEGOTIATION':
      return { id: 'shareSignLink', label: 'שתף קישור לחתימה' }
    case 'CONTRACT_SIGNED':
      return { id: 'confirmPayment', label: 'אשר עסקה / התקבל תשלום' }
    case 'WON':
      return { id: 'openProject', label: 'פתח פרויקט', to: '/projects' }
    case 'CLOSED_LOST':
      return lead?.survey?.sentAt ? null : { id: 'sendSurvey', label: 'שלח סקר קצר' }
    case 'FILTERED':
      return { id: 'restore', label: 'החזר לליד חדש' }
    default:
      return null
  }
}

export function isOpenLead(lead) {
  return ['NEW', 'DISCOVERY', 'PROPOSAL_SENT', 'NEGOTIATION', 'CONTRACT_SIGNED']
    .includes(normalizeStatus(lead?.status))
}

export function whatsAppLink(phoneE164, text) {
  const digits = String(phoneE164 || '').replace(/\D/g, '')
  if (digits.length < 8) return null
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}
