import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LayoutTemplate, Plus } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { formatWhen } from '../lib/projectTemplates/money'
import {
  createEventSnapshot,
  createProjectTemplate,
  duplicateProjectTemplate,
  listProjectTemplates,
  setProjectTemplateStatus,
} from '../lib/projectTemplates/service'
import EmptyState from '../components/ui/EmptyState'
import {
  Field,
  GhostButton,
  ModuleFrame,
  PrimaryButton,
  StatusBadge,
  TextInput,
  Toggle,
} from '../components/projectTemplates/ui'

function serviceSummary(template) {
  const names = template.services.map((service) => service.name).filter(Boolean)
  return names.length ? names.join(' · ') : 'אין שירותים'
}

export default function ProjectTemplates() {
  const { activeStudioId, currentUser } = useAuth()
  const navigate = useNavigate()
  const [templates, setTemplates] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [eventTemplate, setEventTemplate] = useState(null)
  const [clientName, setClientName] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [selectedPackageIds, setSelectedPackageIds] = useState([])
  const [creating, setCreating] = useState(false)

  const load = useCallback(async () => {
    if (!activeStudioId) {
      setTemplates([])
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      setTemplates(await listProjectTemplates(activeStudioId))
    } catch (loadError) {
      console.error('Failed to load templates:', loadError)
      setError('לא ניתן לטעון את התבניות. נסו שוב.')
    } finally {
      setLoading(false)
    }
  }, [activeStudioId])

  useEffect(() => {
    let cancelled = false
    async function refresh() {
      await Promise.resolve()
      if (!cancelled) await load()
    }
    void refresh()
    return () => {
      cancelled = true
    }
  }, [load])

  async function createNew() {
    if (!activeStudioId || !currentUser?.uid || creating) return
    setCreating(true)
    setError('')
    try {
      const id = await createProjectTemplate(activeStudioId, currentUser.uid)
      navigate(`/project-templates/${id}`)
    } catch (createError) {
      console.error('Failed to create template:', createError)
      setError('לא ניתן ליצור תבנית. נסו שוב.')
    } finally {
      setCreating(false)
    }
  }

  async function duplicate(template) {
    if (!activeStudioId || !currentUser?.uid) return
    setBusyId(template.id)
    try {
      const id = await duplicateProjectTemplate(activeStudioId, template, currentUser.uid)
      navigate(`/project-templates/${id}`)
    } catch (duplicateError) {
      console.error('Failed to duplicate template:', duplicateError)
      setError('השכפול נכשל. נסו שוב.')
    } finally {
      setBusyId(null)
    }
  }

  async function toggleStatus(template) {
    if (!activeStudioId) return
    setBusyId(template.id)
    setError('')
    try {
      const nextStatus = template.status === 'active' ? 'disabled' : 'active'
      await setProjectTemplateStatus(activeStudioId, template, nextStatus)
      await load()
    } catch (statusError) {
      if (statusError.issues?.length) {
        navigate(`/project-templates/${template.id}`)
        return
      }
      console.error('Failed to change template status:', statusError)
      setError('לא ניתן לעדכן את הסטטוס. נסו שוב.')
    } finally {
      setBusyId(null)
    }
  }

  function openEvent(template) {
    setEventTemplate(template)
    setClientName('')
    setEventDate('')
    setSelectedPackageIds([])
  }

  async function createEvent() {
    if (!activeStudioId || !currentUser?.uid || !eventTemplate) return
    setBusyId(eventTemplate.id)
    try {
      const snapshotId = await createEventSnapshot(activeStudioId, eventTemplate, {
        createdByUid: currentUser.uid,
        clientName,
        eventDate,
        selectedPackageIds,
      })
      setEventTemplate(null)
      navigate(`/project-templates/snapshots/${snapshotId}`)
    } catch (createError) {
      console.error('Failed to create event snapshot:', createError)
      setError('לא ניתן ליצור אירוע מהתבנית. נסו שוב.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <ModuleFrame wide>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">סוגי הפרויקטים שלי</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            תבנית היא לא אירוע. הצעה או אירוע חדש מקבלים עותק נפרד, ועדכון התבנית לא משנה מסמכים שכבר נשלחו.
          </p>
        </div>
        <PrimaryButton onClick={createNew} disabled={creating || !activeStudioId}>
          <Plus className="h-4 w-4" />
          תבנית חדשה
        </PrimaryButton>
      </div>

      {!activeStudioId && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">אין סטודיו פעיל.</p>
      )}
      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {loading ? (
        <div className="grid gap-3">
          {[0, 1, 2].map((key) => (
            <div key={key} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : templates.length === 0 ? (
        <EmptyState
          icon={LayoutTemplate}
          title="עדיין אין תבניות"
          description="צרו את סוג הפרויקט הראשון, למשל חתונה או צילומי זוגיות."
        >
          <div className="mt-5">
            <PrimaryButton onClick={createNew} disabled={!activeStudioId}>תבנית חדשה</PrimaryButton>
          </div>
        </EmptyState>
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {templates.map((template) => (
              <article key={template.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-slate-900">{template.name || 'תבנית ללא שם'}</h2>
                    <p className="mt-1 text-sm text-slate-500">{serviceSummary(template)}</p>
                  </div>
                  <StatusBadge status={template.status} />
                </div>
                <p className="mt-2 text-xs text-slate-400">עודכן {formatWhen(template.updatedAtMs)}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link className="text-sm font-medium text-indigo-700" to={`/project-templates/${template.id}?mode=view`}>צפייה</Link>
                  <Link className="text-sm font-medium text-indigo-700" to={`/project-templates/${template.id}`}>עריכה</Link>
                  <button type="button" className="text-sm font-medium text-indigo-700" disabled={busyId === template.id} onClick={() => duplicate(template)}>שכפול</button>
                  <button type="button" className="text-sm font-medium text-indigo-700" disabled={busyId === template.id} onClick={() => toggleStatus(template)}>
                    {template.status === 'active' ? 'השבתה' : 'הפעלה'}
                  </button>
                  {template.status === 'active' && (
                    <button type="button" className="text-sm font-medium text-indigo-700" onClick={() => openEvent(template)}>יצירת אירוע</button>
                  )}
                </div>
              </article>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">שם</th>
                  <th className="px-4 py-3 text-start font-medium">שירותים</th>
                  <th className="px-4 py-3 text-start font-medium">סטטוס</th>
                  <th className="px-4 py-3 text-start font-medium">עודכן</th>
                  <th className="px-4 py-3 text-start font-medium">פעולות</th>
                </tr>
              </thead>
              <tbody>
                {templates.map((template) => (
                  <tr key={template.id} className="border-t border-slate-100">
                    <td className="px-4 py-3 font-medium text-slate-900">{template.name || 'תבנית ללא שם'}</td>
                    <td className="px-4 py-3 text-slate-600">{serviceSummary(template)}</td>
                    <td className="px-4 py-3"><StatusBadge status={template.status} /></td>
                    <td className="px-4 py-3 text-slate-500">{formatWhen(template.updatedAtMs)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <Link className="font-medium text-indigo-700" to={`/project-templates/${template.id}?mode=view`}>צפייה</Link>
                        <Link className="font-medium text-indigo-700" to={`/project-templates/${template.id}`}>עריכה</Link>
                        <button type="button" className="font-medium text-indigo-700" disabled={busyId === template.id} onClick={() => duplicate(template)}>שכפול</button>
                        <button type="button" className="font-medium text-indigo-700" disabled={busyId === template.id} onClick={() => toggleStatus(template)}>
                          {template.status === 'active' ? 'השבתה' : 'הפעלה'}
                        </button>
                        {template.status === 'active' && (
                          <button type="button" className="font-medium text-indigo-700" onClick={() => openEvent(template)}>יצירת אירוע</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {eventTemplate && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center">
          <div dir="rtl" lang="he" className="font-hebrew w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900">יצירת אירוע מ{eventTemplate.name}</h2>
            <p className="mt-1 text-sm text-slate-500">האירוע יקבל עותק עצמאי של התבנית. שינוי התבנית אחר כך לא ישנה אותו.</p>
            <div className="mt-4 space-y-3">
              <Field label="שם הלקוח">
                <TextInput value={clientName} onChange={(event) => setClientName(event.target.value)} />
              </Field>
              <Field label="תאריך האירוע">
                <TextInput dir="ltr" type="date" value={eventDate} onChange={(event) => setEventDate(event.target.value)} />
              </Field>
              <fieldset>
                <legend className="text-sm font-medium text-slate-700">חבילות</legend>
                <div className="mt-2 space-y-2">
                  {eventTemplate.services.flatMap((service) =>
                    service.packages.map((pkg) => (
                      <Toggle
                        key={pkg.id}
                        checked={selectedPackageIds.includes(pkg.id)}
                        label={pkg.name || 'חבילה ללא שם'}
                        onChange={(checked) =>
                          setSelectedPackageIds((current) =>
                            checked ? [...current, pkg.id] : current.filter((id) => id !== pkg.id),
                          )
                        }
                      />
                    )),
                  )}
                </div>
              </fieldset>
            </div>
            <div className="mt-5 flex gap-2">
              <GhostButton onClick={() => setEventTemplate(null)}>ביטול</GhostButton>
              <PrimaryButton onClick={createEvent} disabled={busyId === eventTemplate.id}>יצירת עותק</PrimaryButton>
            </div>
          </div>
        </div>
      )}
    </ModuleFrame>
  )
}
