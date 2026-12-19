const controlClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-50'

export function ModuleFrame({ children, wide = false }) {
  return (
    <div dir="rtl" lang="he" className={`font-hebrew mx-auto space-y-5 ${wide ? 'max-w-6xl' : 'max-w-5xl'}`}>
      {children}
    </div>
  )
}

export function Section({ title, hint, action, children }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {hint && <p className="mt-1 text-sm text-slate-500">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

export function Field({ label, hint, error, children }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      {label && <span className="font-medium text-slate-700">{label}</span>}
      {children}
      {hint && !error && <span className="text-xs text-slate-500">{hint}</span>}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </label>
  )
}

export function TextInput({ dir, className = '', ...props }) {
  return <input dir={dir} className={`${controlClass} ${className}`} {...props} />
}

export function TextArea({ className = '', ...props }) {
  return <textarea className={`${controlClass} min-h-24 ${className}`} {...props} />
}

export function SelectInput({ children, className = '', ...props }) {
  return (
    <select className={`${controlClass} ${className}`} {...props}>
      {children}
    </select>
  )
}

export function Toggle({ checked, onChange, label, disabled }) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input
        type="checkbox"
        className="h-4 w-4 rounded border-slate-300 text-indigo-600"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  )
}

export function GhostButton({ children, className = '', ...props }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

export function PrimaryButton({ children, className = '', ...props }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

export function StatusBadge({ status }) {
  const styles = {
    draft: 'bg-amber-50 text-amber-800',
    active: 'bg-emerald-50 text-emerald-800',
    disabled: 'bg-slate-100 text-slate-600',
  }
  const labels = { draft: 'טיוטה', active: 'פעיל', disabled: 'מושבת' }
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${styles[status] || styles.draft}`}>
      {labels[status] || status}
    </span>
  )
}

export function EmptyHint({ children }) {
  return <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">{children}</p>
}
