import { useEffect, useId, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { LOST_REASONS } from '../../lib/leadPipeline'
import Button from '../ui/Button'

export default function CloseLeadModal({ lead, saving, error, onClose, onSubmit }) {
  const titleId = useId()
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState('')
  const [sendSurvey, setSendSurvey] = useState(false)
  const [localError, setLocalError] = useState('')

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [saving, onClose])

  function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    if (!reason) {
      setLocalError('בחרו סיבה לסגירת העסקה.')
      return
    }
    if (reason === 'OTHER' && !notes.trim()) {
      setLocalError('הוסיפו הערה כשהסיבה היא אחר.')
      return
    }
    setLocalError('')
    onSubmit({ lostReason: reason, lostNotes: notes.trim(), sendSurvey })
  }

  const who = lead.name || lead.profileName || lead.phoneE164
  const message = localError || error

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        dir="rtl"
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
      >
        <h2 id={titleId} className="text-lg font-semibold text-slate-900">סגירת עסקה</h2>
        <p className="mt-1 text-sm text-slate-500">{who}</p>

        <label htmlFor="lost-reason" className="mt-4 block text-sm font-medium text-slate-700">
          סיבה
        </label>
        <select
          id="lost-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900"
        >
          <option value="">בחרו סיבה</option>
          {LOST_REASONS.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>

        <label htmlFor="lost-notes" className="mt-4 block text-sm font-medium text-slate-700">
          {reason === 'OTHER' ? 'הערה' : 'הערה (לא חובה)'}
        </label>
        <textarea
          id="lost-notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={3}
          className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900"
        />

        <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={sendSurvey}
            onChange={(event) => setSendSurvey(event.target.checked)}
          />
          שלח סקר קצר
        </label>

        {message && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{message}</p>
        )}

        <div className="mt-6 flex gap-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>ביטול</Button>
          <Button type="submit" variant="danger" disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {saving ? 'סוגר...' : 'סגור עסקה'}
          </Button>
        </div>
      </form>
    </div>
  )
}
