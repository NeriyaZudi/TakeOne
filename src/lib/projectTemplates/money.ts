export function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}

export function toAgorot(value: number) {
  return Math.round(value * 100)
}

export function formatIls(value: number | null | undefined) {
  if (value == null || Number.isNaN(value)) return '—'
  return new Intl.NumberFormat('he-IL', {
    style: 'currency',
    currency: 'ILS',
    maximumFractionDigits: 2,
  }).format(value)
}

export function formatWhen(ms?: number) {
  if (!ms) return 'טרם נשמר'
  return new Intl.DateTimeFormat('he-IL', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(ms)
}
