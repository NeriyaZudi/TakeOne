import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FolderKanban } from 'lucide-react'
import ProjectCard from '../components/projects/ProjectCard'
import EmptyState from '../components/ui/EmptyState'
import { useAuth } from '../context/AuthContext'
import { getProjects } from '../lib/projectService'

export default function Projects() {
  const { activeStudioId } = useAuth()
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadProjects = useCallback(async () => {
    if (!activeStudioId) {
      setProjects([])
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')
    try {
      setProjects(await getProjects(activeStudioId))
    } catch (loadError) {
      console.error('Failed to load projects:', loadError)
      setError('Could not load projects. Please try again.')
    } finally {
      setLoading(false)
    }
  }, [activeStudioId])

  useEffect(() => {
    let cancelled = false
    async function refresh() {
      await Promise.resolve()
      if (!cancelled) await loadProjects()
    }
    void refresh()
    return () => {
      cancelled = true
    }
  }, [loadProjects])

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Projects
        </h1>
        <p className="mt-1 text-slate-500">
          Booked events for this studio, sorted by event date.
        </p>
      </div>

      {!activeStudioId && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Your account is not assigned to a studio yet. Ask a studio admin to add
          you before viewing projects.
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((key) => (
            <div key={key} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects yet"
          description="When a lead is marked won, open it as a project from the Leads page."
        >
          <Link to="/leads" className="mt-4 text-sm font-semibold text-indigo-600 hover:text-indigo-500">
            Go to Leads
          </Link>
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      )}
    </div>
  )
}
