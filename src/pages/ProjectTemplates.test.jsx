import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProjectTemplates from './ProjectTemplates'
import ProjectTemplateWizard from './ProjectTemplateWizard'
import { blankTemplate } from '../lib/projectTemplates/defaults'
import { getProjectTemplate, listProjectTemplates, saveProjectTemplate } from '../lib/projectTemplates/service'

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ activeStudioId: 'studio-1', currentUser: { uid: 'user-1' } }),
}))

vi.mock('../lib/projectTemplates/service', () => ({
  listProjectTemplates: vi.fn(),
  createProjectTemplate: vi.fn(),
  duplicateProjectTemplate: vi.fn(),
  setProjectTemplateStatus: vi.fn(),
  createEventSnapshot: vi.fn(),
  getProjectTemplate: vi.fn(),
  saveProjectTemplate: vi.fn(),
}))

describe('ProjectTemplates', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows the Hebrew empty state in RTL', async () => {
    listProjectTemplates.mockResolvedValue([])
    const { container } = render(
      <MemoryRouter>
        <ProjectTemplates />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('heading', { name: 'סוגי הפרויקטים שלי' })).toBeInTheDocument()
    expect(screen.getByText('עדיין אין תבניות')).toBeInTheDocument()
    expect(container.querySelector('[dir="rtl"]')).toBeTruthy()
  })
})

describe('ProjectTemplateWizard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    saveProjectTemplate.mockResolvedValue({})
  })

  it('resumes a draft and surfaces missing items on the review step', async () => {
    const template = {
      ...blankTemplate({ studioId: 'studio-1', createdByUid: 'user-1' }),
      id: 'tpl-1',
      name: 'חתונה',
    }
    getProjectTemplate.mockResolvedValue(template)
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/project-templates/tpl-1']}>
        <Routes>
          <Route path="/project-templates/:templateId" element={<ProjectTemplateWizard />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByDisplayValue('חתונה')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'הוספת שירות' }))
    expect(screen.getByPlaceholderText('סטילס')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'סיכום' }))
    expect(await screen.findByText('לשירות "ללא שם" חסרה חבילה')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'הפעלת התבנית' })).toBeDisabled()
  })
})
