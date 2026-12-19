/**
 * WhatsApp sends `from` as international digits without a leading plus.
 * Reject values outside the E.164 digit range rather than guessing a region.
 */
export function normalizeWhatsAppPhone(value) {
  const digits = String(value || '').replace(/\D/g, '')
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null
  return `+${digits}`
}
