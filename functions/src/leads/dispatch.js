import { PipelineError } from './pipeline.js'

export const EVENT_TYPE_HEBREW = {
  wedding: 'חתונה',
  engagement: 'אירוסין',
  henna: 'חינה',
  bar_mitzvah: 'בר מצווה',
  bat_mitzvah: 'בת מצווה',
  brit: 'ברית',
  birthday: 'יום הולדת',
  family: 'צילום משפחתי',
  corporate: 'אירוע עסקי',
  other: 'אירוע',
}

const ORIGIN = /^https?:\/\/(?:localhost|127\.0\.0\.1|[a-z0-9.-]+)(?::\d{2,5})?$/i

export function publicOrigin(preferred, fallback) {
  const raw = (typeof preferred === 'string' && preferred.trim())
    || (typeof fallback === 'string' && fallback.trim())
    || ''
  const origin = raw.replace(/\/$/, '')
  if (!ORIGIN.test(origin)) {
    throw new PipelineError('invalid-argument', 'A valid app address is required to build the proposal link.')
  }
  return origin
}

export function eventLabel(eventType) {
  return EVENT_TYPE_HEBREW[eventType] || 'אירוע'
}

function formatPrice(price) {
  return new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 }).format(price)
}

export function proposalText({ contactName, eventType, price, url }) {
  const greeting = contactName ? `שלום ${contactName},` : 'שלום,'
  return `${greeting}\nמצורפת הצעת המחיר עבור ${eventLabel(eventType)} בסך ${formatPrice(price)} ₪.\n${url}`
}

export function surveyText(url) {
  return `היי, נשמח להבין מה הכריע. זה לוקח רגע:\n${url}`
}

export function whatsAppUrl(phoneE164, text) {
  const digits = String(phoneE164 || '').replace(/\D/g, '')
  if (digits.length < 8) return null
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]))
}

export function mailDocument({ to, subject, text }) {
  const html = escapeHtml(text).split('\n').map((line) => `<p>${line || '&nbsp;'}</p>`).join('')
  return {
    to,
    message: { subject, text, html },
  }
}

export function negotiationReminder(lead, settings) {
  const name = lead?.name || lead?.profileName || 'הלקוח'
  const hours = settings?.negotiationFollowUpHours
  const when = hours === 48 ? 'יומיים' : `${hours} שעות`
  return `תזכורת: עברו ${when} בלי חתימה על ההצעה של ${name}.`
}
