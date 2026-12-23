import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Projects from './Projects'
import { getProjects } from '../lib/projectService'

vi.mock('../lib/firebase', () => ({ db: {}, functions: {} }))
vi.mock('firebase/functions', () => ({ httpsCallable: () => vi.fn() }))
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ activeStudioId: 'studio-1', currentUser: { uid: 'user-1' } }),
}))
vi.mock('../lib/projectService', async (importOriginal) => ({
  ...(await importOriginal()),
  getProjects: vi.fn(),
}))

function renderProjects() {
  return render(
    <MemoryRouter>
      <Projects />
    </MemoryRouter>,
  )
}

describe('Projects page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows an empty state when the studio has no projects', async () => {
    getProjects.mockResolvedValue([])
    renderProjects()
    expect(await screen.findByText('No projects yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Leads' })).toHaveAttribute('href', '/leads')
  })

  it('lists client, date, type, and status in the given order', async () => {
    getProjects.mockResolvedValue([
      {
        id: 'p1',
        clientName: 'Dana Levi',
        eventDate: '2026-06-12',
        eventType: 'wedding',
        status: 'booked',
      },
      {
        id: 'p2',
        clientName: 'Noa Cohen',
        eventDate: '2026-09-03',
        eventType: 'brit',
        status: 'booked',
      },
    ])
    renderProjects()

    const dana = await screen.findByRole('link', { name: /Dana Levi/ })
    const noa = screen.getByRole('link', { name: /Noa Cohen/ })
    expect(dana).toHaveAttribute('href', '/projects/p1')
    expect(dana).toHaveTextContent('Wedding')
    expect(dana).toHaveTextContent('Booked')
    expect(dana).toHaveTextContent(/Jun 12, 2026|12 Jun 2026/)
    expect(noa).toHaveTextContent('Brit')
    expect(dana.compareDocumentPosition(noa) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
