import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Leads from './Leads'
import { closeLead, getLeads, markDiscovery, markLeadFiltered, reanalyzeLead, restoreLead, sendLeadProposal } from '../lib/leadService'
import { getPackages } from '../lib/packageService'
import { createOrOpenProjectFromLead } from '../lib/projectService'

vi.mock('../lib/firebase', () => ({ db: {}, functions: {} }))
vi.mock('firebase/functions', () => ({ httpsCallable: () => vi.fn() }))
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ activeStudioId: 'studio-1', currentUser: { uid: 'user-1' } }),
}))
vi.mock('../lib/packageService', () => ({
  getPackages: vi.fn(),
}))
vi.mock('../lib/projectService', async (importOriginal) => ({
  ...(await importOriginal()),
  createOrOpenProjectFromLead: vi.fn(),
}))
vi.mock('../lib/leadService', async (importOriginal) => ({
  ...(await importOriginal()),
  getLeads: vi.fn(),
  reanalyzeLead: vi.fn(),
  deleteLead: vi.fn(),
  markDiscovery: vi.fn(),
  sendLeadProposal: vi.fn(),
  advanceLeadToNegotiation: vi.fn(),
  confirmLeadPayment: vi.fn(),
  closeLead: vi.fn(),
  restoreLead: vi.fn(),
  markLeadFiltered: vi.fn(),
  sendLostSurvey: vi.fn(),
}))

function lead(overrides = {}) {
  return {
    id: 'lead-1',
    phoneE164: '+972523112891',
    profileName: 'Neriya',
    name: null,
    eventDate: null,
    eventType: null,
    notes: null,
    status: 'NEW',
    lastMessagePreview: 'מתחתנים בתאריך 1.12.2026',
    classification: { status: 'DONE', isLead: true },
    ...overrides,
  }
}

function renderLeads() {
  return render(
    <MemoryRouter>
      <Leads />
    </MemoryRouter>,
  )
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('Leads intent labels', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows why the AI filtered a conversation', async () => {
    getLeads.mockResolvedValue([
      lead({
        status: 'FILTERED',
        lastMessagePreview: 'קוד האימות שלך הוא 482913',
        classification: { status: 'DONE', isLead: false, intent: 'AUTOMATED' },
      }),
    ])
    renderLeads()
    expect(await screen.findByText('Filtered: Automated message')).toBeInTheDocument()
  })

  it('marks messages from existing clients without filtering them', async () => {
    getLeads.mockResolvedValue([
      lead({ classification: { status: 'DONE', isLead: true, intent: 'EXISTING_CLIENT' } }),
    ])
    renderLeads()
    expect(await screen.findByText('Existing client')).toBeInTheDocument()
    expect(screen.queryByText(/^Filtered:/)).not.toBeInTheDocument()
  })

  it('adds no chip for an ordinary new enquiry', async () => {
    getLeads.mockResolvedValue([
      lead({ classification: { status: 'DONE', isLead: true, intent: 'NEW_ENQUIRY' } }),
    ])
    renderLeads()
    await screen.findByRole('article')
    expect(screen.queryByText(/Existing client|^Filtered:/)).not.toBeInTheDocument()
  })
})

describe('Leads re-analysis', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each(['DONE', 'PENDING', 'SKIPPED'])(
    'offers re-analysis when classification is %s',
    async (classificationStatus) => {
      getLeads.mockResolvedValue([lead({ classification: { status: classificationStatus } })])
      renderLeads()
      expect(await screen.findByRole('button', { name: /re-analyze/i })).toBeEnabled()
    },
  )

  it('labels the button Retry AI when analysis failed', async () => {
    getLeads.mockResolvedValue([lead({ classification: { status: 'FAILED' } })])
    renderLeads()
    expect(await screen.findByRole('button', { name: /retry ai/i })).toBeEnabled()
  })

  it('disables the button while running, then shows the refreshed details', async () => {
    const user = userEvent.setup()
    getLeads.mockResolvedValue([lead({ notes: 'Old summary' })])
    const call = deferred()
    reanalyzeLead.mockReturnValue(call.promise)
    renderLeads()

    await user.click(await screen.findByRole('button', { name: /re-analyze/i }))
    const busy = screen.getByRole('button', { name: /analyzing/i })
    expect(busy).toBeDisabled()
    expect(busy).toHaveAttribute('aria-busy', 'true')
    expect(reanalyzeLead).toHaveBeenCalledWith('studio-1', 'lead-1')

    call.resolve({
      analyzedMessages: 3,
      isLead: true,
      status: 'NEW',
      changedFields: ['eventDate', 'eventType', 'notes'],
      lead: {
        name: null,
        eventDate: '2026-12-01',
        eventType: 'wedding',
        notes: 'חתונה באולם הרמוניה בגן',
        status: 'NEW',
        classification: { status: 'DONE', isLead: true, confidence: 1 },
      },
    })

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Analyzed 3 messages. Updated event date, event type and notes.',
    )
    const card = screen.getByRole('article')
    expect(within(card).getByText('Wedding')).toBeInTheDocument()
    expect(within(card).getByText(/Dec 1, 2026/)).toBeInTheDocument()
    expect(within(card).getByText('חתונה באולם הרמוניה בגן')).toBeInTheDocument()
    expect(within(card).queryByText('Old summary')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /re-analyze/i })).toBeEnabled()
  })

  it('shows an inline error and keeps the lead unchanged when analysis fails', async () => {
    const user = userEvent.setup()
    getLeads.mockResolvedValue([lead({ eventType: 'wedding' })])
    reanalyzeLead.mockRejectedValue(
      Object.assign(new Error('internal'), { code: 'functions/unavailable' }),
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderLeads()

    await user.click(await screen.findByRole('button', { name: /re-analyze/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The AI could not analyze this lead. Try again shortly.',
    )
    expect(screen.getByText('Wedding')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /re-analyze/i })).toBeEnabled()
  })
})

describe('Leads stage path', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getPackages.mockResolvedValue([])
  })

  it('shows six display-only stages and treats contacted as discovery', async () => {
    getLeads.mockResolvedValue([lead({ status: 'CONTACTED' })])
    renderLeads()

    const path = await screen.findByRole('list', { name: 'Lead stage' })
    expect(within(path).getAllByRole('listitem')).toHaveLength(6)
    expect(within(path).getByRole('listitem', { current: 'step' })).toHaveTextContent('Discovery')
    expect(within(path).queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('calls the new lead without writing a status', async () => {
    getLeads.mockResolvedValue([lead()])
    renderLeads()

    expect(await screen.findByRole('link', { name: 'התקשר לבירור' })).toHaveAttribute(
      'href',
      'tel:+972523112891',
    )
    expect(markDiscovery).not.toHaveBeenCalled()
  })

  it('marks discovery from the secondary action', async () => {
    const user = userEvent.setup()
    getLeads.mockResolvedValue([lead()])
    markDiscovery.mockResolvedValue({ status: 'DISCOVERY', statusHistory: [{ status: 'DISCOVERY' }] })
    renderLeads()

    await user.click(await screen.findByRole('button', { name: 'סמן כבירור צרכים' }))
    expect(markDiscovery).toHaveBeenCalledWith('studio-1', 'lead-1')
    expect(await screen.findByText('טרם נשלחה הצעת מחיר')).toBeInTheDocument()
  })

  it('highlights a signed contract that is waiting for payment', async () => {
    getLeads.mockResolvedValue([lead({ status: 'CONTRACT_SIGNED' })])
    renderLeads()
    expect(await screen.findByRole('alert')).toHaveTextContent('חוזה חתום — ממתין לאישור תשלום')
    expect(screen.getByRole('button', { name: 'אשר עסקה / התקבל תשלום' })).toBeEnabled()
  })

  it('requires an event type and a price before sending a proposal', async () => {
    const user = userEvent.setup()
    getPackages.mockResolvedValue([
      { id: 'pkg-1', packageName: 'Full wedding', price: 4500, eventType: 'Wedding' },
    ])
    getLeads.mockResolvedValue([lead({ status: 'DISCOVERY' })])
    sendLeadProposal.mockResolvedValue({
      status: 'PROPOSAL_SENT',
      proposal: { price: 4500, packageName: 'Full wedding', proposalUrl: 'http://localhost/p/abc' },
    })
    renderLeads()

    await user.click(await screen.findByRole('button', { name: 'שלח הצעת מחיר' }))
    await user.click(screen.getByRole('button', { name: 'שלח הצעה' }))
    expect(await screen.findByText('בחרו סוג אירוע לפני השליחה.')).toBeInTheDocument()
    expect(sendLeadProposal).not.toHaveBeenCalled()

    await user.selectOptions(screen.getByLabelText('חבילה'), 'pkg-1')
    await user.click(screen.getByRole('button', { name: 'שלח הצעה' }))
    expect(sendLeadProposal).toHaveBeenCalledWith('studio-1', 'lead-1', expect.objectContaining({
      eventType: 'wedding',
      price: 4500,
      packageId: 'pkg-1',
      channel: 'WHATSAPP',
    }))
  })

  it('requires a lost reason, and notes when the reason is other', async () => {
    const user = userEvent.setup()
    getLeads.mockResolvedValue([lead({ status: 'DISCOVERY' })])
    closeLead.mockResolvedValue({ status: 'CLOSED_LOST', lostReason: 'TOO_EXPENSIVE', closedFromStatus: 'DISCOVERY' })
    renderLeads()

    await user.click(await screen.findByRole('button', { name: 'סמן כאובדן' }))
    await user.click(screen.getByRole('button', { name: 'סגור עסקה' }))
    expect(await screen.findByText('בחרו סיבה לסגירת העסקה.')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('סיבה'), 'OTHER')
    await user.click(screen.getByRole('button', { name: 'סגור עסקה' }))
    expect(screen.getByText('הוסיפו הערה כשהסיבה היא אחר.')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('סיבה'), 'TOO_EXPENSIVE')
    await user.click(screen.getByRole('button', { name: 'סגור עסקה' }))
    expect(closeLead).toHaveBeenCalledWith('studio-1', 'lead-1', {
      lostReason: 'TOO_EXPENSIVE',
      lostNotes: '',
    })
  })

  it('keeps filtered leads outside the path and restores them', async () => {
    const user = userEvent.setup()
    getLeads.mockResolvedValue([
      lead({ status: 'FILTERED', classification: { status: 'DONE', isLead: false, intent: 'DELIVERY' } }),
    ])
    restoreLead.mockResolvedValue({ status: 'NEW' })
    renderLeads()

    expect(await screen.findByText('Filtered: Delivery')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Lead stage' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'החזר לליד חדש' }))
    expect(restoreLead).toHaveBeenCalledWith('studio-1', 'lead-1')
  })

  it('moves a pipeline lead to Filtered from the separate toggle', async () => {
    const user = userEvent.setup()
    getLeads.mockResolvedValue([lead()])
    markLeadFiltered.mockResolvedValue({ status: 'FILTERED' })
    renderLeads()

    await user.click(await screen.findByRole('button', { name: 'Move to Filtered' }))
    expect(markLeadFiltered).toHaveBeenCalledWith('studio-1', 'lead-1')
    expect(await screen.findByText('Filtered: Moved manually')).toBeInTheDocument()
  })

  it('creates or opens a project from a won lead and navigates to it', async () => {
    const user = userEvent.setup()
    getLeads.mockResolvedValue([lead({ status: 'WON', name: 'Dana Levi', eventDate: '2026-06-12' })])
    createOrOpenProjectFromLead.mockResolvedValue({
      project: { id: 'proj-1', eventDate: '2026-06-12' },
      created: true,
      dateConflict: false,
    })
    render(
      <MemoryRouter initialEntries={['/leads']}>
        <Routes>
          <Route path="/leads" element={<Leads />} />
          <Route path="/projects/:projectId" element={<div>Opened project proj-1</div>} />
        </Routes>
      </MemoryRouter>,
    )

    await user.click(await screen.findByRole('button', { name: 'פתח פרויקט' }))
    expect(createOrOpenProjectFromLead).toHaveBeenCalledWith(
      'studio-1',
      expect.objectContaining({ id: 'lead-1', status: 'WON' }),
    )
    expect(await screen.findByText('Opened project proj-1')).toBeInTheDocument()
  })
})
