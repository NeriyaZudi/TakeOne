import { useEffect, useId, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { EVENT_TYPE_LABELS } from '../../lib/leadService'
import { PACKAGE_EVENT_TO_LEAD } from '../../lib/leadPipeline'
import { getPackages } from '../../lib/packageService'
import Button from '../ui/Button'
import Input from '../ui/Input'

const EVENT_OPTIONS = Object.entries(EVENT_TYPE_LABELS)

function initialForm(lead) {
  return {
    eventType: lead.eventType || '',
    contactName: lead.name || lead.profileName || '',
    eventDate: lead.eventDate || '',
    packageId: lead.proposal?.packageId || '',
    price: lead.proposal?.price ?? '',
    channel: lead.proposal?.channel || 'WHATSAPP',
    email: lead.email || '',
  }
}

export default function SendProposalModal({ lead, saving, error, onClose, onSubmit }) {
  const titleId = useId()
  const { currentUser } = useAuth()
  const [form, setForm] = useState(() => initialForm(lead))
  const [packages, setPackages] = useState([])
  const [packagesError, setPackagesError] = useState('')
  const [localError, setLocalError] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      await Promise.resolve()
      if (!currentUser?.uid || cancelled) return
      try {
        const list = await getPackages(currentUser.uid)
        if (!cancelled) setPackages(list)
      } catch (loadError) {
        console.error('Failed to load packages:', loadError)
        if (!cancelled) setPackagesError('Could not load packages. You can still enter a price.')
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [currentUser?.uid])

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [saving, onClose])

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function selectPackage(packageId) {
    const selected = packages.find((item) => item.id === packageId)
    setForm((current) => ({
      ...current,
      packageId,
      price: selected ? selected.price : current.price,
      eventType: current.eventType || PACKAGE_EVENT_TO_LEAD[selected?.eventType] || '',
    }))
  }

  function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    if (!form.eventType) {
      setLocalError('בחרו סוג אירוע לפני השליחה.')
      return
    }
    const price = Number(form.price)
    if (!Number.isFinite(price) || price <= 0) {
      setLocalError('הזינו מחיר גדול מאפס.')
      return
    }
    if ((form.channel === 'EMAIL' || form.channel === 'BOTH') && !form.email.trim()) {
      setLocalError('נדרשת כתובת אימייל לשליחה במייל.')
      return
    }
    setLocalError('')
    onSubmit({
      eventType: form.eventType,
      contactName: form.contactName.trim(),
      eventDate: form.eventDate,
      packageId: form.packageId || null,
      price,
      channel: form.channel,
      email: form.email.trim(),
      appOrigin: window.location.origin,
    })
  }

  const message = localError || error

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        dir="rtl"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-lg font-semibold text-slate-900">שליחת הצעת מחיר</h2>
            <p className="mt-1 text-sm text-slate-500">בדקו את הפרטים שחולצו לפני השליחה.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="proposal-event-type" className="text-sm font-medium text-slate-700">
              סוג אירוע
            </label>
            <select
              id="proposal-event-type"
              value={form.eventType}
              onChange={(event) => update('eventType', event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900"
            >
              <option value="">בחרו סוג אירוע</option>
              {EVENT_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>

          <Input
            id="proposal-contact"
            label="שם איש קשר"
            value={form.contactName}
            onChange={(event) => update('contactName', event.target.value)}
          />
          <Input
            id="proposal-date"
            label="תאריך האירוע"
            type="date"
            value={form.eventDate}
            onChange={(event) => update('eventDate', event.target.value)}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="proposal-package" className="text-sm font-medium text-slate-700">חבילה</label>
            <select
              id="proposal-package"
              value={form.packageId}
              onChange={(event) => selectPackage(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900"
            >
              <option value="">מחיר חופשי</option>
              {packages.map((item) => (
                <option key={item.id} value={item.id}>
                  {`${item.packageName} · ${item.price} ₪`}
                </option>
              ))}
            </select>
            {packagesError && <p className="text-xs text-amber-700">{packagesError}</p>}
          </div>

          <Input
            id="proposal-price"
            label="מחיר (₪)"
            type="number"
            min="1"
            step="1"
            value={form.price}
            onChange={(event) => update('price', event.target.value)}
          />

          <fieldset>
            <legend className="text-sm font-medium text-slate-700">ערוץ שליחה</legend>
            <div className="mt-2 flex flex-wrap gap-3 text-sm">
              {[
                ['WHATSAPP', 'וואטסאפ'],
                ['EMAIL', 'אימייל'],
                ['BOTH', 'שניהם'],
              ].map(([value, label]) => (
                <label key={value} className="inline-flex items-center gap-2">
                  <input
                    type="radio"
                    name="channel"
                    value={value}
                    checked={form.channel === value}
                    onChange={() => update('channel', value)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          {(form.channel === 'EMAIL' || form.channel === 'BOTH') && (
            <Input
              id="proposal-email"
              label="אימייל"
              type="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
            />
          )}

          {message && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{message}</p>
          )}

          <div className="flex gap-3">
            <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>ביטול</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {saving ? 'שולח...' : 'שלח הצעה'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
