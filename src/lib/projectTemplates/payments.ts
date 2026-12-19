import { ID_REQUIRED_ABOVE_ILS } from './constants'
import type {
  CollectionModel,
  Installment,
  InstallmentState,
  InstallmentStatus,
  PaymentMilestone,
  PaymentPayer,
} from './types'
import { createId } from './ids'
import { toAgorot } from './money'

export function isValidIsraeliId(value: string) {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (!digits || digits.length > 9) return false
  const padded = digits.padStart(9, '0')
  if (/^0+$/.test(padded)) return false
  let sum = 0
  for (let index = 0; index < 9; index += 1) {
    let product = Number(padded[index]) * ((index % 2) + 1)
    if (product > 9) product -= 9
    sum += product
  }
  return sum % 10 === 0
}

export function blankInstallment(model: CollectionModel): Installment {
  return {
    id: createId('pay'),
    label: '',
    model: model === 'fixed' ? 'fixed' : 'percentage',
    percentage: null,
    amount: null,
    isBalance: false,
    milestone: 'on_contract_approval',
    daysBeforeEvent: null,
    payeeName: '',
    payeeRole: 'photographer',
    requireClientPaymentReport: true,
  }
}

function roundPercent(value: number) {
  return Math.round(value * 100) / 100
}

/**
 * The last installment is always the plug figure so the schedule cannot drift
 * off 100% of a future deal. Percentage rows before it keep what the user typed.
 */
export function balanceInstallments(
  installments: Installment[],
  collectionModel: CollectionModel,
): Installment[] {
  if (installments.length === 0) return []
  const next = installments.map((item) => ({ ...item, isBalance: false }))
  const last = next.length - 1
  next[last].isBalance = true

  if (collectionModel === 'fixed') {
    next[last].model = 'fixed'
    next[last].amount = null
    next[last].percentage = null
    return next
  }

  if (collectionModel === 'percentage') {
    const specified = next.slice(0, -1).reduce((sum, item) => sum + (Number(item.percentage) || 0), 0)
    next[last].model = 'percentage'
    next[last].percentage = roundPercent(100 - specified)
    next[last].amount = null
    return next
  }

  next[last].model = 'percentage'
  next[last].percentage = null
  next[last].amount = null
  return next
}

export function addInstallment(installments: Installment[], collectionModel: CollectionModel) {
  const row = blankInstallment(collectionModel)
  if (installments.length === 0) {
    row.label = 'תשלום'
    return balanceInstallments([row], collectionModel)
  }
  const next = [...installments.slice(0, -1), row, installments[installments.length - 1]]
  return balanceInstallments(next, collectionModel)
}

export function suggestedSchedule(collectionModel: CollectionModel): Installment[] {
  const deposit = blankInstallment(collectionModel)
  deposit.label = 'מקדמה'
  deposit.milestone = 'on_contract_approval'
  if (collectionModel === 'fixed') {
    deposit.amount = null
  } else {
    deposit.model = 'percentage'
    deposit.percentage = 30
  }
  const balance = blankInstallment(collectionModel)
  balance.label = 'יתרה'
  balance.milestone = 'days_before_event'
  balance.daysBeforeEvent = 7
  return balanceInstallments([deposit, balance], collectionModel)
}

export interface ResolvedInstallment {
  id: string
  amount: number
}

export function resolveInstallmentAmounts(
  installments: Installment[],
  dealTotal: number,
): { ok: true; rows: ResolvedInstallment[] } | { ok: false; error: string; rows: ResolvedInstallment[] } {
  if (!Number.isFinite(dealTotal) || dealTotal < 0) {
    return { ok: false, error: 'סכום העסקה אינו תקין', rows: [] }
  }
  if (installments.length === 0) {
    return { ok: false, error: 'אין תשלומים', rows: [] }
  }
  const total = toAgorot(dealTotal)
  const balanceIndex = installments.findIndex((item) => item.isBalance)
  const plug = balanceIndex === -1 ? installments.length - 1 : balanceIndex
  let allocated = 0
  const agorot = installments.map((item, index) => {
    if (index === plug) return 0
    const share =
      item.model === 'percentage'
        ? Math.round((total * (Number(item.percentage) || 0)) / 100)
        : toAgorot(Number(item.amount) || 0)
    allocated += share
    return share
  })
  agorot[plug] = total - allocated
  const rows = installments.map((item, index) => ({
    id: item.id,
    amount: agorot[index] / 100,
  }))
  if (agorot.some((value) => value < 0)) {
    return { ok: false, error: 'התשלומים עולים על סכום העסקה', rows }
  }
  return { ok: true, rows }
}

export function scheduleIssues(installments: Installment[], collectionModel: CollectionModel) {
  const issues: string[] = []
  if (installments.length === 0) {
    issues.push('יש להגדיר לפחות תשלום אחד בלוח הגבייה')
    return issues
  }
  const balanced = balanceInstallments(installments, collectionModel)
  const specified = balanced.slice(0, -1)
  if (specified.some((item) => item.model === 'fixed' && item.amount != null && item.amount < 0)) {
    issues.push('סכום תשלום לא יכול להיות שלילי')
  }
  if (specified.some((item) => item.model === 'percentage' && item.percentage != null && item.percentage < 0)) {
    issues.push('אחוז תשלום לא יכול להיות שלילי')
  }
  const percentSum = specified
    .filter((item) => item.model === 'percentage')
    .reduce((sum, item) => sum + (Number(item.percentage) || 0), 0)
  if (collectionModel !== 'fixed' && percentSum > 100) {
    issues.push('אחוזי התשלום עולים על 100%')
  }
  const balance = balanced[balanced.length - 1]
  if (collectionModel === 'percentage' && (balance.percentage ?? 0) < 0) {
    issues.push('אחוזי התשלום עולים על 100%')
  }
  balanced.forEach((item) => {
    if (item.milestone === 'days_before_event' && !(Number(item.daysBeforeEvent) > 0)) {
      issues.push(`לתשלום "${item.label || 'ללא שם'}" חסר מספר ימים לפני האירוע`)
    }
  })
  return [...new Set(issues)]
}

export function validatePaymentReport(payers: PaymentPayer[], expectedAmount: number) {
  const errors: string[] = []
  if (!payers.length) errors.push('יש להוסיף לפחות משלם אחד')
  let sum = 0
  payers.forEach((payer) => {
    if (!payer.name?.trim()) errors.push('חסר שם המשלם')
    if (!payer.date) errors.push('חסר תאריך תשלום')
    if (!payer.method?.trim()) errors.push('חסר אמצעי תשלום')
    if (!Number.isFinite(payer.amount) || payer.amount <= 0) {
      errors.push('סכום התשלום חייב להיות גדול מאפס')
    } else {
      sum += payer.amount
    }
    if (Number(payer.amount) > ID_REQUIRED_ABOVE_ILS && !isValidIsraeliId(payer.idNumber || '')) {
      errors.push('בתשלום מעל 5,000 ₪ חובה מספר זהות תקין')
    }
  })
  if (payers.length && toAgorot(sum) !== toAgorot(expectedAmount)) {
    errors.push('סכום המשלמים חייב להשתוות לסכום התשלום')
  }
  return [...new Set(errors)]
}

export function nextInstallmentStatus(
  status: InstallmentStatus,
  action: 'submit_report' | 'confirm_receipt' | 'issue_invoice',
  requireClientPaymentReport: boolean,
): InstallmentStatus | null {
  if (action === 'submit_report' && status === 'pending') return 'submitted_awaiting_approval'
  if (action === 'confirm_receipt') {
    if (status === 'submitted_awaiting_approval') return 'approved_no_invoice'
    if (status === 'pending' && !requireClientPaymentReport) return 'approved_no_invoice'
  }
  if (action === 'issue_invoice' && status === 'approved_no_invoice') return 'approved_invoiced'
  return null
}

export function milestoneLabel(milestone: PaymentMilestone, days: number | null) {
  if (milestone === 'on_contract_approval') return 'באישור החוזה'
  if (milestone === 'on_event_day') return 'ביום האירוע'
  if (milestone === 'on_deliverable_approval') return 'באישור מסירת התוצרים'
  return `${days || 0} ימים לפני האירוע`
}

export function describeSchedule(installments: Installment[]) {
  if (!installments.length) return ''
  return installments
    .map((item) => {
      const when = milestoneLabel(item.milestone, item.daysBeforeEvent)
      if (item.isBalance) return `${item.label || 'יתרה'}: יתרת העסקה, ${when}`
      if (item.model === 'percentage') return `${item.label || 'תשלום'}: ${item.percentage ?? 0}% , ${when}`
      return `${item.label || 'תשלום'}: ${item.amount ?? 0} ₪, ${when}`
    })
    .join(' | ')
}

export function initialPaymentStates(installments: Installment[]): InstallmentState[] {
  return installments.map((item) => ({
    installmentId: item.id,
    status: 'pending',
    report: null,
  }))
}
