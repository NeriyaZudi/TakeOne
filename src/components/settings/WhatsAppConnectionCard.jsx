import { useCallback, useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { Loader2, MessageCircle } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { db } from '../../lib/firebase'
import { EmbeddedSignupCancelled, launchEmbeddedSignup } from '../../lib/metaEmbeddedSignup'
import {
  assignPlatformNumber,
  completeEmbeddedSignup,
  disconnectWhatsApp,
  getWhatsAppConnections,
  getWhatsAppOnboarding,
  setWhatsAppConnectionActive,
  whatsAppErrorMessage,
} from '../../lib/whatsappService'
import Button from '../ui/Button'
import ConfirmDialog from '../ui/ConfirmDialog'

const BADGES = {
  ACTIVE: { label: 'Active', className: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  DISCONNECTED: { label: 'Paused', className: 'bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
  NOT_CONNECTED: { label: 'Not connected', className: 'bg-slate-100 text-slate-600', dot: 'bg-slate-400' },
}

function StatusBadge({ status }) {
  const badge = BADGES[status] || BADGES.DISCONNECTED
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${badge.className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
      {badge.label}
    </span>
  )
}

function PlatformNumberPicker({ numbers, error, busy, onAssign }) {
  const selectable = numbers.filter((number) => number.assignment !== 'OTHER_STUDIO')
  const [selected, setSelected] = useState('')
  const value = selected || selectable[0]?.phoneNumberId || ''

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <p className="text-sm font-medium text-slate-900">TakeOne operator</p>
      <p className="mt-1 text-sm text-slate-500">
        Assign a number from TakeOne&apos;s WhatsApp Business account to this studio.
      </p>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      {numbers.length > 0 && (
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <select
            aria-label="Platform number"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
            value={value}
            onChange={(event) => setSelected(event.target.value)}
            disabled={busy}
          >
            {numbers.map((number) => (
              <option
                key={number.phoneNumberId}
                value={number.phoneNumberId}
                disabled={number.assignment === 'OTHER_STUDIO'}
              >
                {number.displayPhoneNumber || number.phoneNumberId}
                {number.verifiedName ? ` · ${number.verifiedName}` : ''}
                {number.assignment === 'OTHER_STUDIO' ? ' (used by another studio)' : ''}
              </option>
            ))}
          </select>
          <div className="sm:w-44">
            <Button onClick={() => onAssign(value)} disabled={busy || !value} aria-busy={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {busy ? 'Connecting...' : 'Assign number'}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function WhatsAppConnectionCard() {
  const { currentUser, activeStudioId } = useAuth()
  const uid = currentUser?.uid
  const [isAdmin, setIsAdmin] = useState(false)
  const [connections, setConnections] = useState([])
  const [onboarding, setOnboarding] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [coexistence, setCoexistence] = useState(true)
  const [pendingDisconnect, setPendingDisconnect] = useState(null)

  const load = useCallback(async () => {
    if (!activeStudioId || !uid) {
      setConnections([])
      setIsAdmin(false)
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')
    try {
      const member = await getDoc(
        doc(db, 'studios', activeStudioId, 'members', uid),
      )
      const admin = Boolean(member.data()?.roles?.includes('STUDIO_ADMIN'))
      setIsAdmin(admin)
      if (!admin) {
        setConnections([])
        return
      }
      const [loadedConnections, options] = await Promise.all([
        getWhatsAppConnections(activeStudioId),
        getWhatsAppOnboarding(activeStudioId).catch((optionsError) => {
          console.error('Failed to load WhatsApp onboarding options:', optionsError)
          return null
        }),
      ])
      setConnections(loadedConnections)
      setOnboarding(options)
    } catch (loadError) {
      console.error('Failed to load WhatsApp connection:', loadError)
      setError('Could not load the WhatsApp connection.')
    } finally {
      setLoading(false)
    }
  }, [activeStudioId, uid])

  useEffect(() => {
    let cancelled = false
    async function refresh() {
      await Promise.resolve()
      if (!cancelled) await load()
    }
    void refresh()
    return () => {
      cancelled = true
    }
  }, [load])

  async function run(key, action) {
    if (!activeStudioId || busy) return
    setBusy(key)
    setError('')
    setNotice('')
    try {
      await action()
      await load()
    } catch (actionError) {
      if (actionError instanceof EmbeddedSignupCancelled) return
      setError(whatsAppErrorMessage(actionError))
    } finally {
      setBusy('')
    }
  }

  function handleToggle(connection) {
    const active = connection.status !== 'ACTIVE'
    if (
      !active &&
      !window.confirm('Pause this WhatsApp number? New messages will stop creating leads.')
    ) {
      return
    }
    void run(connection.phoneNumberId, () => setWhatsAppConnectionActive({
      studioId: activeStudioId,
      phoneNumberId: connection.phoneNumberId,
      active,
    }))
  }

  function handleConnect() {
    void run('connect', async () => {
      const signup = await launchEmbeddedSignup({ ...onboarding.embeddedSignup, coexistence })
      const result = await completeEmbeddedSignup({ studioId: activeStudioId, ...signup })
      setNotice(result.warning || 'WhatsApp is connected. New enquiries will appear in Leads.')
    })
  }

  function handleAssign(phoneNumberId) {
    void run('assign', async () => {
      await assignPlatformNumber({ studioId: activeStudioId, phoneNumberId })
      setNotice('WhatsApp is connected. New enquiries will appear in Leads.')
    })
  }

  const cancelDisconnect = useCallback(() => setPendingDisconnect(null), [])

  async function confirmDisconnect() {
    const connection = pendingDisconnect
    await run(`disconnect:${connection.phoneNumberId}`, () => disconnectWhatsApp({
      studioId: activeStudioId,
      phoneNumberId: connection.phoneNumberId,
    }))
    setPendingDisconnect(null)
  }

  const embeddedSignup = onboarding?.embeddedSignup
  const platformNumbers = onboarding?.platformNumbers

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50">
          <MessageCircle className="h-5 w-5 text-indigo-600" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-slate-900">WhatsApp Business</h2>
          <p className="mt-1 text-sm text-slate-500">
            Messages from numbers that are not saved contacts become leads automatically.
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {notice}
        </p>
      )}

      {loading ? (
        <div className="mt-5 h-24 animate-pulse rounded-xl bg-slate-100" />
      ) : !activeStudioId ? (
        <p className="mt-5 text-sm text-slate-500">
          Your account is not assigned to a studio yet.
        </p>
      ) : !isAdmin ? (
        <p className="mt-5 text-sm text-slate-500">
          Ask a studio admin to connect WhatsApp for this studio.
        </p>
      ) : connections.length === 0 ? (
        <div className="mt-5 space-y-3">
          <div className="rounded-xl border border-dashed border-slate-300 p-4">
            <StatusBadge status="NOT_CONNECTED" />
            <p className="mt-3 text-sm text-slate-600">
              Connect your studio&apos;s WhatsApp Business number to start receiving leads.
            </p>
            {embeddedSignup ? (
              <div className="mt-4 space-y-3">
                <label className="flex items-start gap-2 text-sm text-slate-600">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={coexistence}
                    onChange={(event) => setCoexistence(event.target.checked)}
                    disabled={Boolean(busy)}
                  />
                  Keep using the WhatsApp Business app on my phone with this number
                </label>
                <div className="sm:w-60">
                  <Button onClick={handleConnect} disabled={Boolean(busy)} aria-busy={busy === 'connect'}>
                    {busy === 'connect' && <Loader2 className="h-4 w-4 animate-spin" />}
                    {busy === 'connect' ? 'Connecting...' : 'Connect with Facebook'}
                  </Button>
                </div>
              </div>
            ) : (
              !platformNumbers && (
                <p className="mt-2 text-sm text-slate-500">
                  Connecting with Facebook is not available for your studio yet.
                </p>
              )
            )}
          </div>
          {platformNumbers && (
            <PlatformNumberPicker
              numbers={platformNumbers}
              error={onboarding.platformNumbersError}
              busy={busy === 'assign'}
              onAssign={handleAssign}
            />
          )}
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {connections.map((connection) => (
            <div
              key={connection.phoneNumberId}
              className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="font-medium text-slate-900">
                  {connection.displayPhoneNumber || connection.phoneNumberId}
                </p>
                {connection.verifiedName && (
                  <p className="text-sm text-slate-500">{connection.verifiedName}</p>
                )}
                <div className="mt-2">
                  <StatusBadge status={connection.status} />
                </div>
              </div>
              <div className="flex w-full gap-2 sm:w-72">
                <Button
                  variant={connection.status === 'ACTIVE' ? 'secondary' : 'primary'}
                  onClick={() => handleToggle(connection)}
                  disabled={Boolean(busy)}
                >
                  {busy === connection.phoneNumberId
                    ? 'Saving...'
                    : connection.status === 'ACTIVE'
                      ? 'Pause'
                      : 'Resume'}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setPendingDisconnect(connection)}
                  disabled={Boolean(busy)}
                >
                  Disconnect
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDisconnect)}
        title="Disconnect this WhatsApp number?"
        description="New messages will stop creating leads. Existing leads are kept, and you can connect again at any time."
        confirmLabel="Disconnect"
        cancelLabel="Cancel"
        busy={Boolean(busy)}
        onConfirm={confirmDisconnect}
        onCancel={cancelDisconnect}
      />
    </section>
  )
}
