import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProjectDetail from './ProjectDetail'
import { getProject } from '../lib/projectService'

vi.mock('../lib/firebase', () => ({ db: {}, functions: {} }))
vi.mock('firebase/functions', () => ({ httpsCallable: () => vi.fn() }))
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ activeStudioId: 'studio-1', currentUser: { uid: 'user-1' } }),
}))
vi.mock('../lib/projectService', async (importOriginal) => ({
  ...(await importOriginal()),
  getProject: vi.fn(),
}))

function renderDetail(state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/projects/proj-1', state }]}>
      <Routes>
        <Route path="/projects/:projectId" element={<ProjectDetail />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('Project detail', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows client, date, type, and status', async () => {
    getProject.mockResolvedValue({
      id: 'proj-1',
      clientName: 'Dana Levi',
      eventDate: '2026-06-12',
      eventType: 'wedding',
      packageName: 'Full wedding',
      status: 'booked',
    })
    renderDetail()
    expect(await screen.findByRole('heading', { name: 'Dana Levi' })).toBeInTheDocument()
    expect(screen.getByText('Booked')).toBeInTheDocument()
    expect(screen.getByText('Wedding')).toBeInTheDocument()
    expect(screen.getByText('Full wedding')).toBeInTheDocument()
  })

  it('warns about a same-date booking without blocking the project', async () => {
    getProject.mockResolvedValue({
      id: 'proj-1',
      clientName: 'Dana Levi',
      eventDate: '2026-06-12',
      eventType: 'wedding',
      status: 'booked',
    })
    renderDetail({ dateConflict: true, eventDate: '2026-06-12' })
    expect(await screen.findByRole('status')).toHaveTextContent(/already booked/)
    expect(screen.getByRole('heading', { name: 'Dana Levi' })).toBeInTheDocument()
  })
})
