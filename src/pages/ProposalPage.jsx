import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { getProposalByToken, pipelineErrorMessage, signContract } from '../lib/leadService'
import Button from '../components/ui/Button'
import Input from '../components/ui/Input'

function formatEventDate(isoDate) {
  if (!isoDate) return null
  const [year, month, day] = isoDate.split('-').map(Number)
  if (!year || !month || !day) return isoDate
  return new Intl.DateTimeFormat('he-IL', { dateStyle: 'long' }).format(new Date(year, month - 1, day))
}

function formatPrice(price) {
  if (price == null) return null
  return new Intl.NumberFormat('he-IL', {
    style: 'currency',
    currency: 'ILS',
    maximumFractionDigits: 0,
  }).format(price)
}

export default function ProposalPage() {
  const { token } = useParams()
  const [proposal, setProposal] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [signerName, setSignerName] = useState('')
  const [signing, setSigning] = useState(false)
  const [signError, setSignError] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      await Promise.resolve()
      if (!token || cancelled) return
      setLoading(true)
      setError('')
      try {
        const next = await getProposalByToken(token)
        if (!cancelled) setProposal(next)
      } catch (loadError) {
        if (!cancelled) {
          setError(pipelineErrorMessage(loadError, 'Could not open this proposal.'))
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [token])

  async function handleSign(event) {
    event.preventDefault()
    if (!signerName.trim() || signing) return
    setSigning(true)
    setSignError('')
    try {
      setProposal(await signContract(token, signerName.trim()))
    } catch (signFailure) {
      setSignError(pipelineErrorMessage(signFailure, 'Could not sign this proposal. Please try again.'))
    } finally {
      setSigning(false)
    }
  }

  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <div className="mx-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm font-semibold text-indigo-700">TakeOne</p>
        <h1 className="mt-2 text-2xl font-bold">הצעת מחיר</h1>

        {loading && <p className="mt-6 text-sm text-slate-500">טוען את ההצעה...</p>}
        {error && (
          <p role="alert" className="mt-6 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}

        {proposal && (
          <div className="mt-6 space-y-4">
            {proposal.studioName && <p className="text-sm text-slate-500">{proposal.studioName}</p>}
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">אירוע</dt>
                <dd className="font-medium">{proposal.eventLabel || proposal.eventType}</dd>
              </div>
              {proposal.eventDate && (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">תאריך</dt>
                  <dd className="font-medium">{formatEventDate(proposal.eventDate)}</dd>
                </div>
              )}
              {proposal.packageName && (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">חבילה</dt>
                  <dd className="font-medium">{proposal.packageName}</dd>
                </div>
              )}
              <div className="flex justify-between gap-4 border-t border-slate-100 pt-2 text-base">
                <dt className="text-slate-500">מחיר</dt>
                <dd className="font-semibold">{formatPrice(proposal.price)}</dd>
              </div>
            </dl>

            {proposal.status === 'SUPERSEDED' && (
              <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                נשלחה הצעה חדשה יותר. בקשו מהצלם את הקישור המעודכן.
              </p>
            )}

            {proposal.status === 'SIGNED' && (
              <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                {proposal.signerName
                  ? `החוזה נחתם על ידי ${proposal.signerName}.`
                  : 'החוזה נחתם.'}
              </p>
            )}

            {proposal.status === 'SENT' && (
              <form onSubmit={handleSign} className="space-y-3 border-t border-slate-100 pt-4">
                <Input
                  id="signer-name"
                  label="שם מלא לחתימה"
                  value={signerName}
                  onChange={(event) => setSignerName(event.target.value)}
                  required
                />
                {signError && (
                  <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{signError}</p>
                )}
                <Button type="submit" disabled={signing || !signerName.trim()}>
                  {signing ? 'חותם...' : 'חתימה על ההצעה'}
                </Button>
              </form>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
