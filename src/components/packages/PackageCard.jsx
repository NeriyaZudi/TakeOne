import {
  Camera,
  Clock,
  Film,
  Loader2,
  Pencil,
  Plane,
  Trash2,
  Video,
} from 'lucide-react'

function formatPrice(price) {
  const amount = Number(price) || 0
  return new Intl.NumberFormat('he-IL', {
    style: 'currency',
    currency: 'ILS',
    maximumFractionDigits: 0,
  }).format(amount)
}

export default function PackageCard({ pkg, onEdit, onDelete, deleting }) {
  const deliverables = Array.isArray(pkg.videoDeliverables)
    ? pkg.videoDeliverables
    : []

  return (
    <article className="group relative flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold text-slate-900">
            {pkg.packageName}
          </h3>
          <p className="mt-1 text-2xl font-bold tracking-tight text-indigo-600">
            {formatPrice(pkg.price)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onEdit(pkg)}
            disabled={deleting}
            aria-label={`Edit ${pkg.packageName}`}
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-50"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(pkg)}
            disabled={deleting}
            aria-label={`Delete ${pkg.packageName}`}
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
          >
            {deleting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">
          {pkg.eventType}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
          <Clock className="h-3 w-3" />
          {pkg.timeOfDay}
        </span>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-3">
        <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5">
          <Camera className="h-4 w-4 text-slate-500" />
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
              Stills
            </dt>
            <dd className="text-sm font-semibold text-slate-800">
              {pkg.stillsCount ?? 0}
            </dd>
          </div>
        </div>
        <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5">
          <Video className="h-4 w-4 text-slate-500" />
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
              Videos
            </dt>
            <dd className="text-sm font-semibold text-slate-800">
              {pkg.videoCount ?? 0}
            </dd>
          </div>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ${
            pkg.hasDrone
              ? 'bg-sky-50 text-sky-700'
              : 'bg-slate-50 text-slate-400'
          }`}
        >
          <Plane className="h-3.5 w-3.5" />
          {pkg.hasDrone ? 'Drone included' : 'No drone'}
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ${
            pkg.hasAlbum
              ? 'bg-amber-50 text-amber-700'
              : 'bg-slate-50 text-slate-400'
          }`}
        >
          <Film className="h-3.5 w-3.5" />
          {pkg.hasAlbum ? 'Album included' : 'No album'}
        </span>
      </div>

      {deliverables.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-4">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">
            Video deliverables
          </p>
          <div className="flex flex-wrap gap-1.5">
            {deliverables.map((item) => (
              <span
                key={item}
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600"
              >
                {item}
              </span>
            ))}
          </div>
        </div>
      )}
    </article>
  )
}
