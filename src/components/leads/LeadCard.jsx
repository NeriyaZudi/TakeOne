import { EyeOff, Loader2, Sparkles, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  EVENT_TYPE_LABELS,
  INTENT_LABELS,
} from '../../lib/leadService'
import {
  isOpenLead,
  nextAction,
  normalizeStatus,
  whatsAppLink,
} from '../../lib/leadPipeline'
import Button from '../ui/Button'
import LeadStagePath, { FilteredBadge } from './LeadStagePath'

function formatDate(timestamp) {
  if (!timestamp?.toDate) return 'Just now'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(timestamp.toDate())
}

function formatEventDate(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(year, month - 1, day),
  )
}

function formatPrice(price) {
  return new Intl.NumberFormat('he-IL', {
    style: 'currency',
    currency: 'ILS',
    maximumFractionDigits: 0,
  }).format(price)
}

function LeadDetails({ lead }) {
  const details = [
    lead.eventType && EVENT_TYPE_LABELS[lead.eventType],
    lead.eventDate && formatEventDate(lead.eventDate),
  ].filter(Boolean)
  const pending = lead.classification?.status === 'PENDING'
  const failed = lead.classification?.status === 'FAILED'
  const filteredByAi = lead.classification?.isLead === false
  const intent = lead.status === 'FILTERED' ? null : INTENT_LABELS[lead.classification?.intent]
  if (!details.length && !lead.notes && !pending && !failed && !intent) return null

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {intent && (
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
            filteredByAi ? 'bg-violet-50 text-violet-700' : 'bg-emerald-50 text-emerald-700'
          }`}
        >
          {filteredByAi ? `AI flagged: ${intent}` : intent}
        </span>
      )}
      {details.map((detail) => (
        <span
          key={detail}
          className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700"
        >
          {detail}
        </span>
      ))}
      {pending && <span className="text-xs text-slate-400">Analyzing message...</span>}
      {failed && <span className="text-xs text-amber-700">AI analysis failed</span>}
      {lead.notes && <p className="w-full text-sm text-slate-500">{lead.notes}</p>}
    </div>
  )
}

function PrimaryAction({ lead, pending, onAction }) {
  const action = nextAction(lead)
  if (!action) return null
  if (action.href) {
    return (
      <a
        href={action.href}
        className="inline-flex w-fit items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
      >
        {action.label}
      </a>
    )
  }
  if (action.to) {
    return (
      <Link
        to={action.to}
        className="inline-flex w-fit items-center justify-center rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
      >
        {action.label}
      </Link>
    )
  }
  const danger = action.id === 'confirmPayment'
  return (
    <Button
      variant={danger ? 'danger' : 'primary'}
      className="w-auto"
      disabled={pending}
      onClick={() => onAction(lead, action.id)}
    >
      {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {action.label}
    </Button>
  )
}

export default function LeadCard({
  lead,
  pending,
  reanalyzing,
  feedback,
  onReanalyze,
  onDelete,
  onAction,
}) {
  const status = normalizeStatus(lead.status)
  const attention = status === 'CONTRACT_SIGNED'
  const draft = status === 'NEGOTIATION'
    ? lead.automation?.negotiationFollowUpDraft
    : lead.automation?.checkInDraft
  const draftLink = draft ? whatsAppLink(lead.phoneE164, draft) : null

  return (
    <article
      className={`rounded-xl border bg-white p-4 shadow-sm ${
        attention ? 'border-amber-500 ring-1 ring-red-400' : 'border-slate-200'
      }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="font-semibold text-slate-900">
            {lead.name || lead.profileName || lead.phoneE164}
          </h2>
          <p className="text-sm text-slate-500" dir="ltr">{lead.phoneE164}</p>
          <LeadDetails lead={lead} />
          {lead.proposal?.price != null && (
            <p className="mt-2 text-sm text-slate-600">
              {lead.proposal.packageName ? `${lead.proposal.packageName} · ` : ''}
              {formatPrice(lead.proposal.price)}
            </p>
          )}
          <p className="mt-2 text-sm text-slate-700" dir="auto">
            {lead.lastMessagePreview || lead.firstMessageBody}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Last message {formatDate(lead.lastMessageAt)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onReanalyze(lead)}
            disabled={reanalyzing}
            aria-busy={reanalyzing}
            title="Re-read the whole conversation and refresh the extracted details"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {reanalyzing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            {reanalyzing
              ? 'Analyzing...'
              : lead.classification?.status === 'FAILED'
                ? 'Retry AI'
                : 'Re-analyze'}
          </button>
          <button
            type="button"
            onClick={() => onDelete(lead)}
            aria-label="Delete lead"
            title="Delete lead"
            className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {status === 'DISCOVERY' && !lead.proposal && (
        <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
          טרם נשלחה הצעת מחיר
        </p>
      )}
      {attention && (
        <p role="alert" className="mt-3 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white">
          חוזה חתום — ממתין לאישור תשלום
        </p>
      )}
      {draft && (
        <p role="status" className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
          {draft}
          {draftLink && (
            <a href={draftLink} target="_blank" rel="noreferrer" className="ms-2 font-semibold text-indigo-700">
              שלח בוואטסאפ
            </a>
          )}
        </p>
      )}
      {status === 'NEGOTIATION' && lead.automation?.negotiationFollowUpDueAt && !draft && (
        <p className="mt-3 text-xs text-slate-500">תזכורת לחתימה מתוזמנת</p>
      )}

      <div className="mt-4 border-t border-slate-100 pt-3">
        {status === 'FILTERED' ? (
          <FilteredBadge reason={filteredReason(lead)} />
        ) : (
          <LeadStagePath lead={lead} />
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <PrimaryAction lead={lead} pending={pending} onAction={onAction} />
          {status === 'NEW' && (
            <Button
              variant="secondary"
              className="w-auto"
              disabled={pending}
              onClick={() => onAction(lead, 'markDiscovery')}
            >
              סמן כבירור צרכים
            </Button>
          )}
          {(status === 'PROPOSAL_SENT' || status === 'NEGOTIATION') && (
            <Button
              variant="secondary"
              className="w-auto"
              disabled={pending}
              onClick={() => onAction(lead, 'openProposal')}
            >
              שלח הצעה מחדש
            </Button>
          )}
          {lead.proposal?.whatsappUrl && isOpenLead(lead) && (
            <a
              href={lead.proposal.whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex w-fit items-center rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              פתח בוואטסאפ
            </a>
          )}
          {isOpenLead(lead) && (
            <button
              type="button"
              onClick={() => onAction(lead, 'close')}
              disabled={pending}
              className="inline-flex w-fit items-center rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60"
            >
              סמן כאובדן
            </button>
          )}
          {status !== 'FILTERED' && status !== 'WON' && status !== 'CLOSED_LOST' && (
            <button
              type="button"
              onClick={() => onAction(lead, 'filter')}
              disabled={pending}
              title="Not an event enquiry. Move it out of the pipeline."
              className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-violet-50 hover:text-violet-700 disabled:opacity-60"
            >
              {pending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Move to Filtered
            </button>
          )}
          {status === 'CLOSED_LOST' && lead.survey?.sentAt && (
            <span className="text-xs text-slate-500">
              {lead.survey.response ? 'הסקר נענה' : 'הסקר נשלח'}
            </span>
          )}
        </div>
        {feedback && (
          <p
            role={feedback.type === 'success' ? 'status' : 'alert'}
            className={`mt-3 rounded-lg px-3 py-2 text-sm ${
              feedback.type === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </div>
    </article>
  )
}

function filteredReason(lead) {
  const intent = INTENT_LABELS[lead.classification?.intent]
  if (intent) return intent
  return lead.classification?.isLead === false ? 'Not an event enquiry' : 'Moved manually'
}
