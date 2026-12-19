import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProposalPage from './ProposalPage'
import { getProposalByToken, signContract } from '../lib/leadService'

vi.mock('../lib/firebase', () => ({ db: {}, functions: {} }))
vi.mock('firebase/functions', () => ({ httpsCallable: () => vi.fn() }))
vi.mock('../lib/leadService', async (importOriginal) => ({
  ...(await importOriginal()),
  getProposalByToken: vi.fn(),
  signContract: vi.fn(),
}))

function renderProposal() {
  return render(
    <MemoryRouter initialEntries={['/p/token-1']}>
      <Routes>
        <Route path="/p/:token" element={<ProposalPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProposalPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows the proposal and records a signature', async () => {
    const user = userEvent.setup()
    getProposalByToken.mockResolvedValue({
      studioName: 'סטודיו אור',
      eventLabel: 'חתונה',
      eventDate: '2027-06-12',
      packageName: 'חתונה מלאה',
      price: 4800,
      status: 'SENT',
    })
    signContract.mockResolvedValue({
      studioName: 'סטודיו אור',
      eventLabel: 'חתונה',
      price: 4800,
      status: 'SIGNED',
      signerName: 'Dana Levi',
    })
    renderProposal()

    expect(await screen.findByText('חתונה')).toBeInTheDocument()
    expect(screen.getByText('סטודיו אור')).toBeInTheDocument()
    expect(screen.getByText(/4,800/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('שם מלא לחתימה'), 'Dana Levi')
    await user.click(screen.getByRole('button', { name: 'חתימה על ההצעה' }))

    expect(signContract).toHaveBeenCalledWith('token-1', 'Dana Levi')
    expect(await screen.findByText('החוזה נחתם על ידי Dana Levi.')).toBeInTheDocument()
  })

  it('explains a superseded link', async () => {
    getProposalByToken.mockResolvedValue({
      eventLabel: 'ברית',
      price: 2000,
      status: 'SUPERSEDED',
    })
    renderProposal()
    expect(await screen.findByRole('status')).toHaveTextContent('נשלחה הצעה חדשה יותר')
    expect(screen.queryByRole('button', { name: 'חתימה על ההצעה' })).not.toBeInTheDocument()
  })
})
