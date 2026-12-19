import { useState } from 'react'
import { Field, GhostButton, TextInput } from './ui'
import { numberOrNull } from './formValues'

export default function LocationInput({ value, onChange, disabled }) {
  const location = value && typeof value === 'object' ? value : { address: '', lat: null, lng: null }
  const [query, setQuery] = useState(location.address || '')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')

  function update(patch) {
    onChange({ ...location, ...patch })
  }

  async function search() {
    const text = query.trim()
    if (!text) {
      setError('הזינו כתובת לחיפוש')
      return
    }
    setSearching(true)
    setError('')
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=il&q=${encodeURIComponent(text)}`,
        { headers: { Accept: 'application/json' } },
      )
      if (!response.ok) throw new Error('search failed')
      const data = await response.json()
      setResults(Array.isArray(data) ? data : [])
      if (!data?.length) setError('לא נמצאה כתובת. אפשר להזין כתובת ונקודה ידנית.')
    } catch {
      setError('החיפוש לא זמין כרגע. אפשר להזין כתובת ונקודה ידנית.')
    } finally {
      setSearching(false)
    }
  }

  const hasPin = location.lat != null && location.lng != null
  const bbox = hasPin
    ? `${location.lng - 0.01},${location.lat - 0.01},${location.lng + 0.01},${location.lat + 0.01}`
    : ''

  return (
    <div className="space-y-3">
      <Field label="כתובת">
        <div className="flex gap-2">
          <TextInput
            value={query}
            disabled={disabled}
            onChange={(event) => {
              setQuery(event.target.value)
              update({ address: event.target.value })
            }}
            placeholder="רחוב, מספר, עיר"
          />
          <GhostButton onClick={search} disabled={disabled || searching}>
            {searching ? 'מחפש...' : 'חיפוש'}
          </GhostButton>
        </div>
      </Field>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {results.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {results.map((item) => (
            <li key={item.place_id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-start text-sm text-slate-700 hover:bg-slate-50"
                disabled={disabled}
                onClick={() => {
                  const next = {
                    address: item.display_name,
                    lat: Number(item.lat),
                    lng: Number(item.lon),
                  }
                  setQuery(next.address)
                  setResults([])
                  onChange(next)
                }}
              >
                {item.display_name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="קו רוחב">
          <TextInput
            dir="ltr"
            inputMode="decimal"
            disabled={disabled}
            value={location.lat ?? ''}
            onChange={(event) => update({ lat: numberOrNull(event.target.value) })}
          />
        </Field>
        <Field label="קו אורך">
          <TextInput
            dir="ltr"
            inputMode="decimal"
            disabled={disabled}
            value={location.lng ?? ''}
            onChange={(event) => update({ lng: numberOrNull(event.target.value) })}
          />
        </Field>
      </div>
      {hasPin && (
        <iframe
          title="מפת המיקום"
          className="h-48 w-full rounded-lg border border-slate-200"
          src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${location.lat},${location.lng}`}
        />
      )}
      {hasPin && (
        <a
          className="text-sm font-medium text-indigo-700"
          href={`https://www.openstreetmap.org/?mlat=${location.lat}&mlon=${location.lng}#map=16/${location.lat}/${location.lng}`}
          target="_blank"
          rel="noreferrer"
        >
          פתיחה לניווט
        </a>
      )}
    </div>
  )
}
