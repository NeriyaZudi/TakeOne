import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { INSTALLMENT_STATUS_LABELS, QUESTIONNAIRE_STATUS_LABELS } from '../lib/projectTemplates/constants'
import { renderSnapshotContract } from '../lib/projectTemplates/contract'
import { formatIls, formatWhen } from '../lib/projectTemplates/money'
import { describeSchedule } from '../lib/projectTemplates/payments'
import { applyTemplateRevision, getEventSnapshot, getProjectTemplate } from '../lib/projectTemplates/service'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import { ModuleFrame, PrimaryButton, Section } from '../components/projectTemplates/ui'

export default function EventSnapshotPage() {
  const { snapshotId } = useParams()
  const { activeStudioId, currentUser } = useAuth()
  const [snapshot, setSnapshot] = useState(null)
  const [template, setTemplate] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [applying, setApplying] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!activeStudioId || !snapshotId) {
        setLoading(false)
        return
      }
      setLoading(true)
      setError('')
      try {
        const loaded = await getEventSnapshot(activeStudioId, snapshotId)
        if (cancelled) return
        if (!loaded) {
          setError('האירוע לא נמצא')
          setSnapshot(null)
          return
        }
        setSnapshot(loaded)
        const source = await getProjectTemplate(activeStudioId, loaded.sourceTemplateId)
        if (!cancelled) setTemplate(source)
      } catch (loadError) {
        console.error('Failed to load snapshot:', loadError)
        if (!cancelled) setError('לא ניתן לטעון את האירוע.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [activeStudioId, snapshotId])

  async function applyLatest() {
    if (!activeStudioId || !snapshot || !template || !currentUser?.uid) return
    setApplying(true)
    setError('')
    try {
      const next = await applyTemplateRevision(activeStudioId, snapshot, template, currentUser.uid)
      setSnapshot({ ...snapshot, ...next })
      setConfirmOpen(false)
    } catch (applyError) {
      console.error('Failed to apply template revision:', applyError)
      setError(applyError.message || 'לא ניתן להחיל את התבנית.')
    } finally {
      setApplying(false)
    }
  }

  if (loading) {
    return (
      <ModuleFrame>
        <div className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </ModuleFrame>
    )
  }

  if (error && !snapshot) {
    return (
      <ModuleFrame>
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
        <Link to="/project-templates" className="text-sm font-medium text-indigo-700">חזרה לתבניות</Link>
      </ModuleFrame>
    )
  }

  const frozen = snapshot.templateSnapshot
  const newer = template && template.revision > snapshot.sourceRevision
  const contract = renderSnapshotContract(snapshot, {
    client_name: snapshot.clientName,
    event_date: snapshot.eventDate,
    package_name: frozen.services.flatMap((service) => service.packages).find((pkg) => snapshot.selectedPackageIds.includes(pkg.id))?.name,
    package_price: formatIls(
      frozen.services.flatMap((service) => service.packages).find((pkg) => snapshot.selectedPackageIds.includes(pkg.id))?.price,
    ),
    payment_schedule: describeSchedule(frozen.installments),
    studio_name: 'הסטודיו',
  })

  return (
    <ModuleFrame>
      <Link to="/project-templates" className="text-sm font-medium text-indigo-700">סוגי הפרויקטים שלי</Link>
      <h1 className="text-2xl font-bold text-slate-900">{snapshot.clientName || 'אירוע'}</h1>
      <p className="text-sm text-slate-500">
        עותק עצמאי של {frozen.name || 'התבנית'}, גרסה {snapshot.sourceRevision}. עודכן {formatWhen(snapshot.updatedAtMs)}.
      </p>
      <p className="rounded-xl bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
        העותק הזה נפרד מהתבנית. עריכה של התבנית לא משנה את האירוע, אלא אם מחילים גרסה חדשה במפורש.
      </p>
      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {newer && (
        <Section title="יש גרסה חדשה לתבנית">
          <p className="text-sm text-slate-600">
            התבנית עודכנה לגרסה {template.revision}. האירוע עדיין על גרסה {snapshot.sourceRevision}.
          </p>
          <div className="mt-3">
            <PrimaryButton onClick={() => setConfirmOpen(true)}>החלת הגרסה העדכנית</PrimaryButton>
          </div>
        </Section>
      )}

      <Section title="פרטי האירוע">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">תאריך</dt>
            <dd className="font-medium">{snapshot.eventDate || 'לא נקבע'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">שאלון</dt>
            <dd className="font-medium">{QUESTIONNAIRE_STATUS_LABELS[snapshot.questionnaireStatus]}</dd>
          </div>
        </dl>
      </Section>

      <Section title="חבילות בעותק">
        <ul className="space-y-2 text-sm text-slate-700">
          {frozen.services.flatMap((service) =>
            service.packages.map((pkg) => (
              <li key={pkg.id} className="flex justify-between gap-3">
                <span>
                  {service.name} · {pkg.name}
                  {snapshot.selectedPackageIds.includes(pkg.id) ? ' · נבחרה' : ''}
                </span>
                <span dir="ltr">{formatIls(pkg.price)}</span>
              </li>
            )),
          )}
        </ul>
      </Section>

      <Section title="תשלומים">
        <ul className="space-y-2 text-sm text-slate-700">
          {snapshot.paymentStates.map((state) => {
            const installment = frozen.installments.find((item) => item.id === state.installmentId)
            return (
              <li key={state.installmentId} className="flex justify-between gap-3">
                <span>{installment?.label || 'תשלום'}</span>
                <span>{INSTALLMENT_STATUS_LABELS[state.status]}</span>
              </li>
            )
          })}
        </ul>
      </Section>

      <Section title="חוזה של האירוע">
        <div className="space-y-2 text-sm text-slate-700">
          {contract.intro && <p>{contract.intro}</p>}
          {contract.wrapper.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          {contract.blocks.map((block) => (
            <div key={block.id}>
              <p className="font-medium">{block.title}</p>
              <p>{block.body}</p>
            </div>
          ))}
        </div>
      </Section>

      <ConfirmDialog
        open={confirmOpen}
        dir="rtl"
        title="להחיל את התבנית על האירוע?"
        description="הפעולה מחליפה את העותק הקפוא בגרסה העדכנית. תשובות, תשלומים ועריכות חוזה של האירוע נשארים."
        confirmLabel="החלה"
        cancelLabel="ביטול"
        busy={applying}
        onConfirm={applyLatest}
        onCancel={() => !applying && setConfirmOpen(false)}
      />
    </ModuleFrame>
  )
}
