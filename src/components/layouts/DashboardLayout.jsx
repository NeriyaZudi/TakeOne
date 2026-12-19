import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Clapperboard,
  LayoutDashboard,
  FolderKanban,
  Users,
  Settings,
  Menu,
  X,
  LogOut,
  Package,
  MessageCircle,
  LayoutTemplate,
} from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { ROLE_LABELS } from '../../lib/roles'

const navItems = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/packages', label: 'Packages', icon: Package, roles: ['FREELANCER'] },
  {
    to: '/project-templates',
    label: 'סוגי פרויקטים',
    icon: LayoutTemplate,
    roles: ['STUDIO_ADMIN', 'FREELANCER'],
  },
  {
    to: '/leads',
    label: 'Leads',
    icon: MessageCircle,
    roles: ['STUDIO_ADMIN', 'FREELANCER'],
  },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/team', label: 'Team', icon: Users },
  { to: '/settings', label: 'Settings', icon: Settings },
]

function getInitials(nameOrEmail) {
  if (!nameOrEmail) return '?'
  const parts = nameOrEmail.trim().split(/\s+/)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return nameOrEmail.slice(0, 2).toUpperCase()
}

function SidebarContent({ onNavigate, roles = [] }) {
  const visibleNavItems = navItems.filter(
    (item) => !item.roles || item.roles.some((role) => roles.includes(role)),
  )

  return (
    <>
      <div className="flex items-center gap-3 px-2 py-1">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600">
          <Clapperboard className="h-5 w-5 text-white" />
        </div>
        <span className="text-lg font-bold text-slate-900">TakeOne</span>
      </div>

      <nav className="mt-8 flex flex-col gap-1">
        {visibleNavItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>
    </>
  )
}

export default function DashboardLayout() {
  const { currentUser, logout } = useAuth()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const displayName = currentUser?.fullName || currentUser?.email || null
  const roles = currentUser?.roles ?? []
  const roleLabel = roles.length
    ? roles.map((role) => ROLE_LABELS[role] || role).join(' · ')
    : null
  const initials = getInitials(displayName)

  async function handleLogout() {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      await logout()
      navigate('/login', { replace: true })
    } catch (error) {
      console.error('Logout failed:', error)
      setLoggingOut(false)
    }
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white p-6 lg:block">
        <SidebarContent roles={roles} />
      </aside>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-50 flex h-full w-64 flex-col bg-white p-6 shadow-xl">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent
              roles={roles}
              onNavigate={() => setSidebarOpen(false)}
            />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top header */}
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="hidden lg:block" />

          <div className="flex items-center gap-3">
            {currentUser && (
              <>
                <div className="hidden text-right sm:block">
                  <p className="text-sm font-medium text-slate-900">
                    {displayName}
                  </p>
                  {roleLabel && (
                    <p className="text-xs text-slate-500">{roleLabel}</p>
                  )}
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700 ring-2 ring-white">
                  {initials}
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">
                    {loggingOut ? 'Loading...' : 'Logout'}
                  </span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* Main content */}
        <main className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
