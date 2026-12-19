import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import ProtectedRoute from './components/auth/ProtectedRoute'
import PublicOnlyRoute from './components/auth/PublicOnlyRoute'
import DashboardLayout from './components/layouts/DashboardLayout'
import PlaceholderPage from './components/ui/PlaceholderPage'
import Login from './pages/Login'
import Register from './pages/Register'
import Dashboard from './pages/Dashboard'
import Packages from './pages/Packages'
import Leads from './pages/Leads'
import Settings from './pages/Settings'
import ProposalPage from './pages/ProposalPage'
import SurveyPage from './pages/SurveyPage'
import ProjectTemplates from './pages/ProjectTemplates'
import ProjectTemplateWizard from './pages/ProjectTemplateWizard'
import EventSnapshotPage from './pages/EventSnapshotPage'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <Login />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/register"
            element={
              <PublicOnlyRoute>
                <Register />
              </PublicOnlyRoute>
            }
          />
          <Route path="/auth" element={<Navigate to="/login" replace />} />
          <Route path="/p/:token" element={<ProposalPage />} />
          <Route path="/s/:token" element={<SurveyPage />} />

          <Route
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/" element={<Dashboard />} />
            <Route
              path="/packages"
              element={
                <ProtectedRoute roles={['FREELANCER']}>
                  <Packages />
                </ProtectedRoute>
              }
            />
            <Route
              path="/project-templates"
              element={
                <ProtectedRoute roles={['STUDIO_ADMIN', 'FREELANCER']}>
                  <ProjectTemplates />
                </ProtectedRoute>
              }
            />
            <Route
              path="/project-templates/snapshots/:snapshotId"
              element={
                <ProtectedRoute roles={['STUDIO_ADMIN', 'FREELANCER']}>
                  <EventSnapshotPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/project-templates/:templateId"
              element={
                <ProtectedRoute roles={['STUDIO_ADMIN', 'FREELANCER']}>
                  <ProjectTemplateWizard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/leads"
              element={
                <ProtectedRoute roles={['STUDIO_ADMIN', 'FREELANCER']}>
                  <Leads />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects"
              element={<PlaceholderPage title="Projects" />}
            />
            <Route path="/team" element={<PlaceholderPage title="Team" />} />
            <Route path="/settings" element={<Settings />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
