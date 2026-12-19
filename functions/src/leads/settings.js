export const DEFAULT_CHECK_IN = 'היי, רק בודק אם הסתדרתם...'

export const DEFAULT_PIPELINE_SETTINGS = {
  negotiationFollowUpHours: 48,
  noResponseCheckInDays: 3,
  noResponseCloseDays: 7,
  checkInMode: 'draft',
  checkInTemplate: DEFAULT_CHECK_IN,
}

function clampInt(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isInteger(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

export function pipelineSettings(data) {
  const source = data && typeof data === 'object' ? data : {}
  const checkInDays = clampInt(source.noResponseCheckInDays, 1, 90, DEFAULT_PIPELINE_SETTINGS.noResponseCheckInDays)
  let closeDays = clampInt(source.noResponseCloseDays, 2, 180, DEFAULT_PIPELINE_SETTINGS.noResponseCloseDays)
  if (closeDays <= checkInDays) closeDays = checkInDays + 1
  const mode = ['off', 'draft', 'send'].includes(source.checkInMode)
    ? source.checkInMode
    : DEFAULT_PIPELINE_SETTINGS.checkInMode
  const template = typeof source.checkInTemplate === 'string' && source.checkInTemplate.trim()
    ? source.checkInTemplate.trim().slice(0, 500)
    : DEFAULT_CHECK_IN
  return {
    negotiationFollowUpHours: clampInt(
      source.negotiationFollowUpHours,
      1,
      24 * 30,
      DEFAULT_PIPELINE_SETTINGS.negotiationFollowUpHours,
    ),
    noResponseCheckInDays: checkInDays,
    noResponseCloseDays: closeDays,
    checkInMode: mode,
    checkInTemplate: template,
  }
}

export function silenceWindow(fromDate, settings) {
  const start = fromDate instanceof Date ? fromDate.getTime() : Date.now()
  const window = {
    noResponseDueAt: new Date(start + settings.noResponseCloseDays * 86_400_000),
    checkInMode: settings.checkInMode,
  }
  if (settings.checkInMode !== 'off') {
    window.checkInDueAt = new Date(start + settings.noResponseCheckInDays * 86_400_000)
  }
  return window
}
