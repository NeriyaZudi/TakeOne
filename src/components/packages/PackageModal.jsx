import { useEffect, useId, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import Button from '../ui/Button'
import Input from '../ui/Input'
import {
  EVENT_TYPES,
  TIMES_OF_DAY,
  VIDEO_DELIVERABLE_OPTIONS,
} from '../../lib/packageService'

const EMPTY_FORM = {
  packageName: '',
  price: '',
  eventType: 'Wedding',
  timeOfDay: 'Evening',
  stillsCount: 0,
  videoCount: 0,
  hasDrone: false,
  hasAlbum: false,
  videoDeliverables: [],
}

function NumberStepper({ id, label, value, onChange, min = 0 }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          className="px-3 py-2.5 text-lg font-semibold text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800"
          aria-label={`Decrease ${label}`}
        >
          −
        </button>
        <input
          id={id}
          type="number"
          min={min}
          value={value}
          onChange={(e) => {
            const next = Number(e.target.value)
            onChange(Number.isFinite(next) ? Math.max(min, next) : min)
          }}
          className="w-full border-x border-slate-200 py-2.5 text-center text-sm font-semibold text-slate-900 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          className="px-3 py-2.5 text-lg font-semibold text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800"
          aria-label={`Increase ${label}`}
        >
          +
        </button>
      </div>
    </div>
  )
}

function ToggleSwitch({ id, label, description, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
      <div>
        <label htmlFor={id} className="text-sm font-medium text-slate-800">
          {label}
        </label>
        {description && (
          <p className="text-xs text-slate-500">{description}</p>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-indigo-600' : 'bg-slate-300'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  )
}

function toFormState(pkg) {
  if (!pkg) return EMPTY_FORM
  return {
    packageName: pkg.packageName ?? '',
    price: pkg.price ?? '',
    eventType: pkg.eventType || 'Wedding',
    timeOfDay: pkg.timeOfDay || 'Evening',
    stillsCount: pkg.stillsCount ?? 0,
    videoCount: pkg.videoCount ?? 0,
    hasDrone: Boolean(pkg.hasDrone),
    hasAlbum: Boolean(pkg.hasAlbum),
    videoDeliverables: Array.isArray(pkg.videoDeliverables)
      ? pkg.videoDeliverables
      : [],
  }
}

export default function PackageModal({
  open,
  packageToEdit,
  saving,
  error,
  onClose,
  onSubmit,
}) {
  const titleId = useId()
  const [form, setForm] = useState(() => toFormState(packageToEdit))
  const isEditing = Boolean(packageToEdit)

  useEffect(() => {
    if (!open) return undefined

    function onKeyDown(event) {
      if (event.key === 'Escape' && !saving) onClose()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, saving, onClose])

  if (!open) return null

  function updateField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function toggleDeliverable(option) {
    setForm((prev) => {
      const selected = prev.videoDeliverables.includes(option)
      return {
        ...prev,
        videoDeliverables: selected
          ? prev.videoDeliverables.filter((item) => item !== option)
          : [...prev.videoDeliverables, option],
      }
    })
  }

  function handleSubmit(event) {
    event.preventDefault()
    if (saving) return

    const price = Number(form.price)
    onSubmit({
      packageName: form.packageName.trim(),
      price: Number.isFinite(price) ? price : 0,
      eventType: form.eventType,
      timeOfDay: form.timeOfDay,
      stillsCount: Number(form.stillsCount) || 0,
      videoCount: Number(form.videoCount) || 0,
      hasDrone: form.hasDrone,
      hasAlbum: form.hasAlbum,
      videoDeliverables: form.videoDeliverables,
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close package form"
        className="absolute inset-0 bg-slate-900/40"
        onClick={() => !saving && onClose()}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id={titleId} className="text-lg font-semibold text-slate-900">
              {isEditing ? 'Edit package' : 'Create new package'}
            </h2>
            <p className="text-sm text-slate-500">
              Set pricing and deliverables for this service.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            <Input
              id="packageName"
              label="Package name"
              placeholder="Premium Wedding Combo"
              value={form.packageName}
              onChange={(e) => updateField('packageName', e.target.value)}
              required
            />

            <Input
              id="price"
              label="Price (₪)"
              type="number"
              min="0"
              step="1"
              placeholder="4500"
              value={form.price}
              onChange={(e) => updateField('price', e.target.value)}
              required
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="eventType"
                  className="text-sm font-medium text-slate-700"
                >
                  Event type
                </label>
                <select
                  id="eventType"
                  value={form.eventType}
                  onChange={(e) => updateField('eventType', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {EVENT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="timeOfDay"
                  className="text-sm font-medium text-slate-700"
                >
                  Time of day
                </label>
                <select
                  id="timeOfDay"
                  value={form.timeOfDay}
                  onChange={(e) => updateField('timeOfDay', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {TIMES_OF_DAY.map((time) => (
                    <option key={time} value={time}>
                      {time}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <NumberStepper
                id="stillsCount"
                label="Stills count"
                value={form.stillsCount}
                onChange={(value) => updateField('stillsCount', value)}
              />
              <NumberStepper
                id="videoCount"
                label="Video count"
                value={form.videoCount}
                onChange={(value) => updateField('videoCount', value)}
              />
            </div>

            <div className="space-y-3">
              <ToggleSwitch
                id="hasDrone"
                label="Drone coverage"
                description="Aerial stills and video"
                checked={form.hasDrone}
                onChange={(value) => updateField('hasDrone', value)}
              />
              <ToggleSwitch
                id="hasAlbum"
                label="Photo album"
                description="Printed album included"
                checked={form.hasAlbum}
                onChange={(value) => updateField('hasAlbum', value)}
              />
            </div>

            <fieldset>
              <legend className="mb-2 text-sm font-medium text-slate-700">
                Video deliverables
              </legend>
              <div className="space-y-2">
                {VIDEO_DELIVERABLE_OPTIONS.map((option) => {
                  const checked = form.videoDeliverables.includes(option)
                  return (
                    <label
                      key={option}
                      className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDeliverable(option)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      {option}
                    </label>
                  )
                })}
              </div>
            </fieldset>

            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            )}
          </div>

          <footer className="flex gap-3 border-t border-slate-200 px-6 py-4">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" className="flex-1" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {saving
                ? 'Saving...'
                : isEditing
                  ? 'Save changes'
                  : 'Create package'}
            </Button>
          </footer>
        </form>
      </aside>
    </div>
  )
}
