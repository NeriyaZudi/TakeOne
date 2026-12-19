import { Check } from 'lucide-react'
import { LOST_REASON_LABELS, normalizeStatus, presentStages } from '../../lib/leadPipeline'

const COLORS = {
  NEW: {
    active: 'border-transparent bg-blue-600 text-white',
    done: 'border-blue-200 bg-blue-50 text-blue-700',
  },
  DISCOVERY: {
    active: 'border-transparent bg-amber-500 text-white',
    done: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  PROPOSAL_SENT: {
    active: 'border-transparent bg-indigo-600 text-white',
    done: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  },
  NEGOTIATION: {
    active: 'border-transparent bg-violet-600 text-white',
    done: 'border-violet-200 bg-violet-50 text-violet-700',
  },
  CONTRACT_SIGNED: {
    active: 'border-transparent bg-red-600 text-white',
    done: 'border-red-200 bg-red-50 text-red-700',
  },
  WON: {
    active: 'border-transparent bg-emerald-600 text-white',
    done: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
}

const CHEVRON_FIRST = 'sm:[clip-path:polygon(0_0,calc(100%-12px)_0,100%_50%,calc(100%-12px)_100%,0_100%)]'
const CHEVRON_MIDDLE = 'sm:[clip-path:polygon(0_0,calc(100%-12px)_0,100%_50%,calc(100%-12px)_100%,0_100%,12px_50%)]'
const CHEVRON_LAST = 'sm:[clip-path:polygon(0_0,100%_0,100%_100%,0_100%,12px_50%)]'

function chevronShape(index, last) {
  if (index === 0) return `${CHEVRON_FIRST} sm:rounded-l-lg sm:pl-4`
  if (index === last) return `${CHEVRON_LAST} sm:-ml-2.5 sm:rounded-r-lg sm:pl-6`
  return `${CHEVRON_MIDDLE} sm:-ml-2.5 sm:pl-6`
}

function stageClass(stage) {
  const palette = COLORS[stage.status]
  if (stage.state === 'active' || stage.state === 'attention' || stage.state === 'lost') {
    return stage.state === 'lost'
      ? 'border-transparent bg-rose-600 text-white'
      : palette.active
  }
  if (stage.state === 'done') return palette.done
  if (stage.state === 'skipped') return 'border-dashed border-slate-300 bg-white text-slate-400'
  return 'border-slate-200 bg-slate-100 text-slate-500'
}

export function FilteredBadge({ reason }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700">
      {`Filtered: ${reason}`}
    </span>
  )
}

/**
 * Display-only sales path. Stage changes happen through the card's primary action.
 */
export default function LeadStagePath({ lead }) {
  const stages = presentStages(lead)
  if (!stages.length) return null
  const lost = normalizeStatus(lead.status) === 'CLOSED_LOST'
  const reason = LOST_REASON_LABELS[lead.lostReason]

  return (
    <div>
      {lost && (
        <p className="mb-2 text-sm font-semibold text-rose-700">
          {reason ? `אובדן עסקה · ${reason}` : 'אובדן עסקה'}
        </p>
      )}
      <ol
        aria-label="Lead stage"
        className="flex flex-wrap gap-1.5 sm:flex-nowrap sm:gap-0"
      >
        {stages.map((stage, index) => {
          const current = stage.state === 'active' || stage.state === 'attention' || stage.state === 'lost'
          return (
            <li
              key={stage.status}
              aria-current={current ? 'step' : undefined}
              title={stage.state === 'skipped' ? `${stage.hebrew} · skipped` : stage.hebrew}
              className={`relative inline-flex min-w-0 items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium sm:flex-1 sm:rounded-none sm:border-0 sm:pr-5 ${stageClass(stage)} ${chevronShape(index, stages.length - 1)}`}
            >
              {stage.state === 'done' && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              <span className="truncate">{stage.label}</span>
              <span className="hidden truncate text-xs opacity-75 lg:inline" dir="rtl">
                {stage.hebrew}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
