import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Inbox, RefreshCw } from 'lucide-react'
import CloseLeadModal from '../components/leads/CloseLeadModal'
import LeadCard from '../components/leads/LeadCard'
import SendProposalModal from '../components/leads/SendProposalModal'
import Button from '../components/ui/Button'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import EmptyState from '../components/ui/EmptyState'
import { useAuth } from '../context/AuthContext'
import {
  advanceLeadToNegotiation,
  closeLead,
  confirmLeadPayment,
  deleteLead,
  getLeads,
  markDiscovery,
  markLeadFiltered,
  pipelineErrorMessage,
  reanalysisErrorMessage,
  reanalysisMessage,
  reanalyzeLead,
  restoreLead,
  sendLeadProposal,
  sendLostSurvey,
} from '../lib/leadService'
import { createOrOpenProjectFromLead, dateConflictMessage } from '../lib/projectService'

const FEEDBACK_MS = 8000
const VIEWS = [
  ['open', 'Open'],
  ['won', 'Won'],
  ['lost', 'Lost'],
  ['filtered', 'Filtered'],
]

function omit(record, key) {
  const next = { ...record }
  delete next[key]
  return next
}

export default function Leads() {
  const { activeStudioId } = useAuth()
  const navigate = useNavigate()
  const [view, setView] = useState('open')
  const [leads, setLeads] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [pendingId, setPendingId] = useState(null)
  const [reanalyzingIds, setReanalyzingIds] = useState(() => new Set())
  const [feedback, setFeedback] = useState({})
  const feedbackTimers = useRef({})
  const [pendingDelete, setPendingDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [proposalLead, setProposalLead] = useState(null)
  const [sendingProposal, setSendingProposal] = useState(false)
  const [proposalError, setProposalError] = useState('')
  const [closeTarget, setCloseTarget] = useState(null)
  const [closing, setClosing] = useState(false)
  const [closeError, setCloseError] = useState('')
  const [paymentLead, setPaymentLead] = useState(null)
  const [confirmingPayment, setConfirmingPayment] = useState(false)

  const loadLeads = useCallback(async () => {
    if (!activeStudioId) {
      setLeads([])
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')
    try {
      setLeads(await getLeads(activeStudioId, view))
    } catch (loadError) {
      console.error('Failed to load leads:', loadError)
      setError('Could not load leads. Please try again.')
    } finally {
      setLoading(false)
    }
  }, [activeStudioId, view])

  useEffect(() => {
    let cancelled = false
    async function refresh() {
      await Promise.resolve()
      if (!cancelled) await loadLeads()
    }
    void refresh()
    return () => {
      cancelled = true
    }
  }, [loadLeads])

  useEffect(() => {
    const timers = feedbackTimers.current
    return () => Object.values(timers).forEach(clearTimeout)
  }, [])

  function mergeLead(leadId, patch) {
    if (!patch) return
    setLeads((current) => current.map((item) => (
      item.id === leadId ? { ...item, ...patch } : item
    )))
  }

  function showFeedback(leadId, next) {
    clearTimeout(feedbackTimers.current[leadId])
    setFeedback((current) => ({ ...current, [leadId]: next }))
    if (next.type === 'success') {
      feedbackTimers.current[leadId] = setTimeout(() => {
        setFeedback((current) => omit(current, leadId))
      }, FEEDBACK_MS)
    }
  }

  async function runAction(lead, work, failure) {
    if (!activeStudioId || pendingId) return null
    setPendingId(lead.id)
    setError('')
    try {
      const result = await work()
      mergeLead(lead.id, result)
      return result
    } catch (actionError) {
      console.error('Failed to update lead:', actionError)
      showFeedback(lead.id, {
        type: 'error',
        text: pipelineErrorMessage(actionError, failure),
      })
      return null
    } finally {
      setPendingId(null)
    }
  }

  async function handleAction(lead, actionId) {
    if (actionId === 'openProposal') {
      setProposalError('')
      setProposalLead(lead)
      return
    }
    if (actionId === 'close') {
      setCloseError('')
      setCloseTarget(lead)
      return
    }
    if (actionId === 'confirmPayment') {
      setPaymentLead(lead)
      return
    }
    if (actionId === 'openProject') {
      await handleOpenProject(lead)
      return
    }
    if (actionId === 'shareSignLink') {
      const url = lead.proposal?.proposalUrl
      if (!url) {
        showFeedback(lead.id, { type: 'error', text: 'Send a proposal before sharing the signing link.' })
        return
      }
      try {
        await navigator.clipboard.writeText(url)
        showFeedback(lead.id, { type: 'success', text: 'הקישור הועתק' })
      } catch {
        showFeedback(lead.id, { type: 'success', text: url })
      }
      return
    }

    const actions = {
      markDiscovery: () => markDiscovery(activeStudioId, lead.id),
      startNegotiation: () => advanceLeadToNegotiation(activeStudioId, lead.id),
      restore: () => restoreLead(activeStudioId, lead.id),
      filter: () => markLeadFiltered(activeStudioId, lead.id),
      sendSurvey: () => sendLostSurvey(activeStudioId, lead.id, window.location.origin),
    }
    const work = actions[actionId]
    if (!work) return
    const result = await runAction(lead, work, 'Could not update this lead. Please try again.')
    if (result && actionId === 'sendSurvey' && result.whatsappUrl) {
      showFeedback(lead.id, { type: 'success', text: 'הסקר מוכן לשליחה בוואטסאפ.' })
    }
  }

  async function handleReanalyze(lead) {
    if (!activeStudioId || reanalyzingIds.has(lead.id)) return
    setReanalyzingIds((current) => new Set(current).add(lead.id))
    setFeedback((current) => omit(current, lead.id))
    try {
      const result = await reanalyzeLead(activeStudioId, lead.id)
      mergeLead(lead.id, result.lead)
      showFeedback(lead.id, { type: 'success', text: reanalysisMessage(result) })
    } catch (reanalyzeError) {
      console.error('Failed to re-analyze lead:', reanalyzeError)
      showFeedback(lead.id, { type: 'error', text: reanalysisErrorMessage(reanalyzeError) })
    } finally {
      setReanalyzingIds((current) => {
        const next = new Set(current)
        next.delete(lead.id)
        return next
      })
    }
  }

  async function handleSendProposal(proposal) {
    if (!proposalLead || !activeStudioId) return
    setSendingProposal(true)
    setProposalError('')
    try {
      const result = await sendLeadProposal(activeStudioId, proposalLead.id, proposal)
      mergeLead(proposalLead.id, result)
      const link = result.proposal?.whatsappUrl
      showFeedback(proposalLead.id, {
        type: 'success',
        text: link ? 'ההצעה נשמרה. אפשר לפתוח אותה בוואטסאפ.' : 'ההצעה נשמרה.',
      })
      setProposalLead(null)
    } catch (sendError) {
      console.error('Failed to send proposal:', sendError)
      setProposalError(pipelineErrorMessage(sendError, 'Could not send this proposal. Please try again.'))
    } finally {
      setSendingProposal(false)
    }
  }

  async function handleClose(details) {
    if (!closeTarget || !activeStudioId) return
    setClosing(true)
    setCloseError('')
    try {
      const result = await closeLead(activeStudioId, closeTarget.id, {
        lostReason: details.lostReason,
        lostNotes: details.lostNotes,
      })
      mergeLead(closeTarget.id, result)
      if (details.sendSurvey) {
        const survey = await sendLostSurvey(activeStudioId, closeTarget.id, window.location.origin)
        mergeLead(closeTarget.id, survey)
      }
      setCloseTarget(null)
    } catch (closeFailure) {
      console.error('Failed to close lead:', closeFailure)
      setCloseError(pipelineErrorMessage(closeFailure, 'Could not close this lead. Please try again.'))
    } finally {
      setClosing(false)
    }
  }

  async function handleOpenProject(lead) {
    if (!activeStudioId || pendingId) return
    setPendingId(lead.id)
    setError('')
    try {
      const result = await createOrOpenProjectFromLead(activeStudioId, lead)
      navigate(`/projects/${result.project.id}`, {
        state: {
          dateConflict: result.dateConflict,
          eventDate: result.project.eventDate,
          created: result.created,
          warning: result.dateConflict ? dateConflictMessage(result.project.eventDate) : '',
        },
      })
    } catch (openError) {
      console.error('Failed to open project:', openError)
      showFeedback(lead.id, {
        type: 'error',
        text: 'Could not open this project. Please try again.',
      })
    } finally {
      setPendingId(null)
    }
  }

  async function handleConfirmPayment() {
    if (!paymentLead || !activeStudioId) return
    setConfirmingPayment(true)
    setError('')
    try {
      const result = await confirmLeadPayment(activeStudioId, paymentLead.id)
      mergeLead(paymentLead.id, result)
      setPaymentLead(null)
    } catch (paymentError) {
      console.error('Failed to confirm payment:', paymentError)
      setError(pipelineErrorMessage(paymentError, 'Could not confirm this payment. Please try again.'))
      setPaymentLead(null)
    } finally {
      setConfirmingPayment(false)
    }
  }

  const cancelDelete = useCallback(() => setPendingDelete(null), [])

  async function confirmDelete() {
    if (!activeStudioId || !pendingDelete) return
    setDeleting(true)
    setError('')
    try {
      await deleteLead(activeStudioId, pendingDelete.id)
      setLeads((current) => current.filter((item) => item.id !== pendingDelete.id))
      setPendingDelete(null)
    } catch (deleteError) {
      console.error('Failed to delete lead:', deleteError)
      setError('Could not delete this lead. Please try again.')
      setPendingDelete(null)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Leads
          </h1>
          <p className="mt-1 text-slate-500">
            Enquiries received on your studio&apos;s WhatsApp number.
          </p>
        </div>
        <div className="w-fit">
          <Button variant="secondary" onClick={loadLeads} disabled={loading} className="w-auto">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {!activeStudioId && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Your account is not assigned to a studio yet. Ask a studio admin to add
          you before viewing leads.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {VIEWS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setView(id)}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${
              view === id
                ? 'bg-indigo-600 text-white'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((key) => (
            <div key={key} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : leads.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title={`No ${view} leads`}
          description={
            view === 'filtered'
              ? 'Messages the AI judged not to be event enquiries appear here.'
              : 'Incoming WhatsApp messages will appear here once a business number is connected.'
          }
        >
          <Link to="/settings" className="mt-4 text-sm font-semibold text-indigo-600 hover:text-indigo-500">
            WhatsApp settings
          </Link>
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {leads.map((lead) => (
            <LeadCard
              key={lead.id}
              lead={lead}
              pending={pendingId === lead.id}
              reanalyzing={reanalyzingIds.has(lead.id)}
              feedback={feedback[lead.id]}
              onReanalyze={handleReanalyze}
              onDelete={setPendingDelete}
              onAction={handleAction}
            />
          ))}
        </div>
      )}

      {proposalLead && (
        <SendProposalModal
          key={proposalLead.id}
          lead={proposalLead}
          saving={sendingProposal}
          error={proposalError}
          onClose={() => !sendingProposal && setProposalLead(null)}
          onSubmit={handleSendProposal}
        />
      )}

      {closeTarget && (
        <CloseLeadModal
          key={closeTarget.id}
          lead={closeTarget}
          saving={closing}
          error={closeError}
          onClose={() => !closing && setCloseTarget(null)}
          onSubmit={handleClose}
        />
      )}

      <ConfirmDialog
        open={Boolean(paymentLead)}
        dir="rtl"
        title="לאשר שהתשלום התקבל?"
        description="הליד יהפוך לעסקה פעילה."
        confirmLabel={confirmingPayment ? 'מאשר...' : 'אשר עסקה / התקבל תשלום'}
        cancelLabel="ביטול"
        busy={confirmingPayment}
        onConfirm={handleConfirmPayment}
        onCancel={() => !confirmingPayment && setPaymentLead(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        dir="rtl"
        title="האם אתה בטוח שברצונך למחוק ליד זה?"
        description={
          pendingDelete
            ? `${pendingDelete.name || pendingDelete.profileName || pendingDelete.phoneE164} · הפעולה אינה ניתנת לביטול.`
            : ''
        }
        confirmLabel={deleting ? 'מוחק...' : 'מחק'}
        cancelLabel="ביטול"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
      />
    </div>
  )
}
