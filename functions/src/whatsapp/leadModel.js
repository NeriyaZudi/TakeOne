import { createHash } from 'node:crypto'

export const EVENT_TYPES = [
  'wedding',
  'engagement',
  'henna',
  'bar_mitzvah',
  'bat_mitzvah',
  'brit',
  'birthday',
  'family',
  'corporate',
  'other',
]

export const CLASSIFICATION = {
  PENDING: 'PENDING',
  DONE: 'DONE',
  SKIPPED: 'SKIPPED',
  FAILED: 'FAILED',
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

/** One lead per studio and sender, so repeat messages never fork a lead. */
export function leadIdFor(studioId, phoneE164) {
  return sha256(`${studioId}:${phoneE164}`)
}

/** Meta message IDs are base64 and may contain `/`, which Firestore IDs forbid. */
export function messageDocIdFor(messageId) {
  return sha256(messageId)
}
