import { FolderKanban, Inbox } from 'lucide-react'
import MetricCard from '../components/ui/MetricCard'
import EmptyState from '../components/ui/EmptyState'

export default function Dashboard() {
  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Welcome to TakeOne
        </h1>
        <p className="mt-1 text-slate-500">
          Here&apos;s an overview of your production workspace.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard
          title="Active Projects"
          value="0"
          icon={FolderKanban}
          trend="No projects yet — create your first one"
        />
      </div>

      <div>
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          Recent Activity
        </h2>
        <EmptyState
          icon={Inbox}
          title="No recent activity"
          description="When you create projects, invite team members, or receive updates, they'll appear here."
        />
      </div>
    </div>
  )
}
