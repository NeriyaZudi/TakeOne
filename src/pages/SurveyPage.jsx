import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import Button from '../components/ui/Button'
import { LOST_REASONS } from '../lib/leadPipeline'
import { getLostSurvey, pipelineErrorMessage, submitLostSurvey } from '../lib/leadService'

export default function SurveyPage() {
  const { token } = useParams()
  const [survey, setSurvey] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function load() {
      await Promise.resolve()
      if (!token || cancelled) return
      try {
        const next = await getLostSurvey(token)
        if (!cancelled) setSurvey(next)
      } catch (loadError) {
        if (!cancelled) setError(pipelineErrorMessage(loadError, 'Could not open this survey.'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [token])

  async function handleSubmit(event) {
    event.preventDefault()
    if (!reason || saving) return
    setSaving(true)
    setError('')
    try {
      setSurvey(await submitLostSurvey(token, reason))
    } catch (submitError) {
      setError(pipelineErrorMessage(submitError, 'Could not send your answer. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <div className="mx-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm font-semibold text-indigo-700">TakeOne</p>
        <h1 className="mt-2 text-2xl font-bold">מה הכריע?</h1>
        <p className="mt-2 text-sm text-slate-500">תשובה קצרה עוזרת לנו להשתפר.</p>

        {loading && <p className="mt-6 text-sm text-slate-500">טוען...</p>}
        {error && (
          <p role="alert" className="mt-6 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}

        {survey?.answered && (
          <p role="status" className="mt-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            תודה, קיבלנו את התשובה.
          </p>
        )}

        {survey && !survey.answered && (
          <form onSubmit={handleSubmit} className="mt-6 space-y-3">
            {LOST_REASONS.map((item) => (
              <label key={item.id} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="reason"
                  value={item.id}
                  checked={reason === item.id}
                  onChange={() => setReason(item.id)}
                />
                {item.label}
              </label>
            ))}
            <Button type="submit" disabled={saving || !reason}>
              {saving ? 'שולח...' : 'שליחה'}
            </Button>
          </form>
        )}
      </div>
    </main>
  )
}
