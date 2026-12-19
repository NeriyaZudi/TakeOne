import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import WhatsAppConnectionCard from './WhatsAppConnectionCard'
import { getDoc } from 'firebase/firestore'
import { launchEmbeddedSignup } from '../../lib/metaEmbeddedSignup'
import {
  assignPlatformNumber,
  completeEmbeddedSignup,
  disconnectWhatsApp,
  getWhatsAppConnections,
  getWhatsAppOnboarding,
} from '../../lib/whatsappService'

vi.mock('../../lib/firebase', () => ({ db: {}, functions: {} }))
vi.mock('firebase/firestore', () => ({ doc: vi.fn(), getDoc: vi.fn() }))
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'admin' }, activeStudioId: 'studio-1' }),
}))
vi.mock('../../lib/metaEmbeddedSignup', async (importOriginal) => ({
  ...(await importOriginal()),
  launchEmbeddedSignup: vi.fn(),
}))
vi.mock('../../lib/whatsappService', async (importOriginal) => ({
  ...(await importOriginal()),
  getWhatsAppConnections: vi.fn(),
  getWhatsAppOnboarding: vi.fn(),
  assignPlatformNumber: vi.fn(),
  completeEmbeddedSignup: vi.fn(),
  disconnectWhatsApp: vi.fn(),
  setWhatsAppConnectionActive: vi.fn(),
}))

const embeddedSignup = { appId: '1', configId: '2', graphVersion: 'v23.0' }
const connected = {
  phoneNumberId: '1399761186553416',
  displayPhoneNumber: '+972 52-000-0000',
  verifiedName: 'Studio',
  status: 'ACTIVE',
}

function asRole(roles) {
  getDoc.mockResolvedValue({ data: () => ({ roles }) })
}

describe('WhatsAppConnectionCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    asRole(['STUDIO_ADMIN'])
    getWhatsAppConnections.mockResolvedValue([])
    getWhatsAppOnboarding.mockResolvedValue({ embeddedSignup: null, platformNumbers: null })
  })

  it('tells non-admins to ask an admin and loads nothing else', async () => {
    asRole(['FREELANCER'])
    render(<WhatsAppConnectionCard />)
    expect(await screen.findByText(/Ask a studio admin/)).toBeInTheDocument()
    expect(getWhatsAppOnboarding).not.toHaveBeenCalled()
  })

  it('shows a not-connected state without actions while self-serve is off', async () => {
    render(<WhatsAppConnectionCard />)
    expect(await screen.findByText('Not connected')).toBeInTheDocument()
    expect(screen.getByText(/not available for your studio yet/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Connect with Facebook' })).not.toBeInTheDocument()
  })

  it('connects through Embedded Signup and shows the connected number', async () => {
    getWhatsAppOnboarding.mockResolvedValue({ embeddedSignup, platformNumbers: null })
    launchEmbeddedSignup.mockResolvedValue({ code: 'c', wabaId: 'w', phoneNumberId: 'p', coexistence: true })
    completeEmbeddedSignup.mockResolvedValue({ warning: null })
    render(<WhatsAppConnectionCard />)

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Connect with Facebook' }))
    getWhatsAppConnections.mockResolvedValue([connected])

    expect(await screen.findByText(/WhatsApp is connected/)).toBeInTheDocument()
    expect(launchEmbeddedSignup).toHaveBeenCalledWith({ ...embeddedSignup, coexistence: true })
    expect(completeEmbeddedSignup).toHaveBeenCalledWith({
      studioId: 'studio-1', code: 'c', wabaId: 'w', phoneNumberId: 'p', coexistence: true,
    })
  })

  it('shows the server error when connecting fails', async () => {
    getWhatsAppOnboarding.mockResolvedValue({ embeddedSignup, platformNumbers: null })
    launchEmbeddedSignup.mockResolvedValue({ code: 'c', wabaId: 'w', phoneNumberId: 'p' })
    completeEmbeddedSignup.mockRejectedValue({
      code: 'functions/already-exists',
      message: 'This WhatsApp number is already connected to another studio.',
    })
    render(<WhatsAppConnectionCard />)

    await userEvent.click(await screen.findByRole('button', { name: 'Connect with Facebook' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('already connected to another studio')
  })

  it('lets operators assign an available platform number', async () => {
    getWhatsAppOnboarding.mockResolvedValue({
      embeddedSignup: null,
      platformNumbers: [
        { phoneNumberId: '111', displayPhoneNumber: '+972 1', assignment: 'OTHER_STUDIO' },
        { phoneNumberId: '222', displayPhoneNumber: '+972 2', assignment: 'AVAILABLE' },
      ],
    })
    assignPlatformNumber.mockResolvedValue({})
    render(<WhatsAppConnectionCard />)

    await userEvent.click(await screen.findByRole('button', { name: 'Assign number' }))
    expect(assignPlatformNumber).toHaveBeenCalledWith({ studioId: 'studio-1', phoneNumberId: '222' })
    expect(screen.getByRole('option', { name: /used by another studio/ })).toBeDisabled()
  })

  it('disconnects after confirmation', async () => {
    getWhatsAppConnections.mockResolvedValue([connected])
    disconnectWhatsApp.mockResolvedValue({})
    render(<WhatsAppConnectionCard />)

    const user = userEvent.setup()
    expect(await screen.findByText('Active')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Disconnect' }))
    const dialog = screen.getByRole('alertdialog')
    getWhatsAppConnections.mockResolvedValue([])
    await user.click(within(dialog).getByRole('button', { name: 'Disconnect' }))

    expect(disconnectWhatsApp).toHaveBeenCalledWith({ studioId: 'studio-1', phoneNumberId: connected.phoneNumberId })
    expect(await screen.findByText('Not connected')).toBeInTheDocument()
  })
})
