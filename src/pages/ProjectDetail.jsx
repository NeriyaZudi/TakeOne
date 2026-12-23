import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowLeft, FolderKanban } from 'lucide-react'
import EmptyState from '../components/ui/EmptyState'
import { useAuth } from '../context/AuthContext'
import { EVENT_TYPE_LABELS } from '../lib/leadService'
import {
  dateConflictMessage,
  formatProjectEventDate,
  getProject,
  projectStatusLabel,
} from '../lib/projectService'

export default function ProjectDetail() {
  const { projectId } = useParams()
  const location = useLocation()
  const { activeStudioId } = useAuth()
  const [project, setProject] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const conflictFromCreate = Boolean(location.state?.dateConflict)

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!activeStudioId || !projectId) {
        setProject(null)
        setLoading(false)
        return
      }
      setLoading(true)
      setError('')
      try {
        const next = await getProject(activeStudioId, projectId)
        if (!cancelled) setProject(next)
      } catch (loadError) {
        console.error('Failed to load project:', loadError)
        if (!cancelled) setError('Could not load this project. Please try again.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [activeStudioId, projectId])

  const eventType = project?.eventType
    ? EVENT_TYPE_LABELS[project.eventType] || project.eventType
    : 'Type TBD'

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        to="/projects"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        All projects
      </Link>

      {conflictFromCreate && (
        <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {dateConflictMessage(location.state?.eventDate || project?.eventDate)}
          {' '}
          You can still keep this booking.
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />
      ) : !project ? (
        <EmptyState
          icon={FolderKanban}
          title="Project not found"
          description="This project may have been removed, or it belongs to a different studio."
        />
      ) : (
        <article className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Client</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900" dir="auto">
                {project.clientName || 'Unnamed client'}
              </h1>
              {project.phoneE164 && (
                <p className="mt-1 text-sm text-slate-500" dir="ltr">{project.phoneE164}</p>
              )}
            </div>
            <span className="w-fit rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700">
              {projectStatusLabel(project.status)}
            </span>
          </div>

          <dl className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 px-4 py-3">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Event date</dt>
              <dd className="mt-1 text-sm font-semibold text-slate-800">
                {formatProjectEventDate(project.eventDate)}
              </dd>
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-3">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Event type</dt>
              <dd className="mt-1 text-sm font-semibold text-slate-800">{eventType}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-3 sm:col-span-2">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Package</dt>
              <dd className="mt-1 text-sm font-semibold text-slate-800">
                {project.packageName || 'No package selected'}
              </dd>
            </div>
          </dl>
        </article>
      )}
    </div>
  )
}
