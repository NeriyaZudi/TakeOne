import { Link } from 'react-router-dom'
import { EVENT_TYPE_LABELS } from '../../lib/leadService'
import { formatProjectEventDate, projectStatusLabel } from '../../lib/projectService'

export default function ProjectCard({ project }) {
  const eventType = project.eventType
    ? EVENT_TYPE_LABELS[project.eventType] || project.eventType
    : 'Type TBD'

  return (
    <Link
      to={`/projects/${project.id}`}
      className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-shadow hover:border-indigo-200 hover:shadow-md"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="truncate font-semibold text-slate-900" dir="auto">
            {project.clientName || 'Unnamed client'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {formatProjectEventDate(project.eventDate)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
            {eventType}
          </span>
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
            {projectStatusLabel(project.status)}
          </span>
        </div>
      </div>
    </Link>
  )
}
