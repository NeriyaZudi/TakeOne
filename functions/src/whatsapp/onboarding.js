import { randomInt } from 'node:crypto'
import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { assertStudioAdmin } from './connectionStatus.js'

const META_ID = /^[0-9]{5,30}$/

export class MetaGraphError extends Error {
  constructor(message, { status, metaCode } = {}) {
    super(message)
    this.status = status
    this.metaCode = metaCode
  }
}

export function createGraphClient({ version, fetchImpl = fetch }) {
  async function request(path, { token, method = 'GET', params = {}, body } = {}) {
    const url = new URL(`https://graph.facebook.com/${version}${path}`)
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
    const response = await fetchImpl(url, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new MetaGraphError(payload.error?.message || `Meta request failed (${response.status})`, {
        status: response.status,
        metaCode: payload.error?.code,
      })
    }
    return payload
  }

  return {
    async phoneNumbers(wabaId, token) {
      const payload = await request(`/${wabaId}/phone_numbers`, {
        token,
        params: { fields: 'id,display_phone_number,verified_name', limit: '100' },
      })
      return payload.data || []
    },
    subscribeApp: (wabaId, token) => request(`/${wabaId}/subscribed_apps`, { token, method: 'POST' }),
    async exchangeCode({ appId, appSecret, code }) {
      const payload = await request('/oauth/access_token', {
        params: { client_id: appId, client_secret: appSecret, code },
      })
      return payload.access_token
    },
    registerPhone: (phoneNumberId, token, pin) => request(`/${phoneNumberId}/register`, {
      token,
      method: 'POST',
      body: { messaging_product: 'whatsapp', pin },
    }),
  }
}

export function parseOperatorUids(value) {
  return new Set(String(value || '').split(',').map((uid) => uid.trim()).filter(Boolean))
}

function requireText(value, message, maxLength = 128) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text || text.length > maxLength) throw new HttpsError('invalid-argument', message)
  return text
}

function requireMetaId(value, message) {
  const id = typeof value === 'string' ? value.trim() : ''
  if (!META_ID.test(id)) throw new HttpsError('invalid-argument', message)
  return id
}

function metaFailure(error, fallback) {
  if (error instanceof HttpsError) return error
  console.error(fallback, error)
  const message = error instanceof MetaGraphError ? `${fallback} Meta said: ${error.message}` : fallback
  return new HttpsError(error instanceof MetaGraphError ? 'failed-precondition' : 'unavailable', message)
}

async function findPhone(graph, wabaId, phoneNumberId, token) {
  const phone = (await graph.phoneNumbers(wabaId, token)).find((item) => item.id === phoneNumberId)
  if (!phone) {
    throw new HttpsError('failed-precondition', 'That phone number does not belong to the WhatsApp Business account.')
  }
  return phone
}

/**
 * Claims the routing document for a number. Routing is keyed by phone number
 * ID, so a number can feed exactly one studio.
 */
async function claimConnection(db, { studioId, phoneNumberId, wabaId, phone, uid, onboarding, coexistence }) {
  const ref = db.collection('whatsappConnections').doc(phoneNumberId)
  await db.runTransaction(async (transaction) => {
    const existing = await transaction.get(ref)
    if (existing.exists && existing.data().studioId !== studioId) {
      throw new HttpsError('already-exists', 'This WhatsApp number is already connected to another studio.')
    }
    transaction.set(ref, {
      studioId,
      wabaId,
      provider: 'META_CLOUD_API',
      onboarding,
      coexistence: Boolean(coexistence),
      displayPhoneNumber: phone.display_phone_number || null,
      verifiedName: phone.verified_name || null,
      status: 'ACTIVE',
      connectedByUid: uid,
      createdAt: existing.exists ? existing.data().createdAt : FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
  })
  return {
    phoneNumberId,
    studioId,
    wabaId,
    displayPhoneNumber: phone.display_phone_number || null,
    verifiedName: phone.verified_name || null,
    status: 'ACTIVE',
  }
}

export async function getOnboardingOptions({ db, uid, input = {}, isOperator, graph, platform, embeddedSignup }) {
  const studioId = requireText(input.studioId, 'A studio is required.')
  await assertStudioAdmin(db, studioId, uid)

  const options = {
    embeddedSignup: embeddedSignup.enabled
      ? { appId: embeddedSignup.appId, configId: embeddedSignup.configId, graphVersion: embeddedSignup.graphVersion }
      : null,
    platformNumbers: null,
    platformNumbersError: null,
  }
  if (!isOperator) return options

  if (!platform.wabaId || !platform.token) {
    options.platformNumbers = []
    options.platformNumbersError = 'No platform WhatsApp Business account is configured.'
    return options
  }
  try {
    const numbers = await graph.phoneNumbers(platform.wabaId, platform.token)
    const mappings = await Promise.all(
      numbers.map((phone) => db.collection('whatsappConnections').doc(phone.id).get()),
    )
    options.platformNumbers = numbers.map((phone, index) => {
      const mappedStudio = mappings[index].exists ? mappings[index].data().studioId : null
      return {
        phoneNumberId: phone.id,
        displayPhoneNumber: phone.display_phone_number || null,
        verifiedName: phone.verified_name || null,
        assignment: !mappedStudio ? 'AVAILABLE' : mappedStudio === studioId ? 'THIS_STUDIO' : 'OTHER_STUDIO',
      }
    })
  } catch (error) {
    console.error('Listing platform WhatsApp numbers failed', error)
    options.platformNumbers = []
    options.platformNumbersError = 'Could not load the platform WhatsApp numbers from Meta.'
  }
  return options
}

/** Operator-only: links a number owned by TakeOne's own WABA to a studio. */
export async function assignPlatformNumber({ db, uid, input = {}, isOperator, graph, platform }) {
  if (!isOperator) {
    throw new HttpsError('permission-denied', 'Only TakeOne operators can assign platform numbers.')
  }
  const studioId = requireText(input.studioId, 'A studio is required.')
  const phoneNumberId = requireMetaId(input.phoneNumberId, 'A WhatsApp phone number is required.')
  if (!platform.wabaId || !platform.token) {
    throw new HttpsError('failed-precondition', 'No platform WhatsApp Business account is configured.')
  }
  if (!(await db.collection('studios').doc(studioId).get()).exists) {
    throw new HttpsError('not-found', 'Studio not found.')
  }

  try {
    const phone = await findPhone(graph, platform.wabaId, phoneNumberId, platform.token)
    await graph.subscribeApp(platform.wabaId, platform.token)
    return await claimConnection(db, {
      studioId,
      phoneNumberId,
      wabaId: platform.wabaId,
      phone,
      uid,
      onboarding: 'PLATFORM',
    })
  } catch (error) {
    throw metaFailure(error, 'Could not connect the platform number.')
  }
}

/**
 * Finishes Meta Embedded Signup. The business token is used once to verify
 * access and subscribe the app, then discarded: lead ingestion only receives
 * webhooks, so no per-studio token is ever stored.
 */
export async function completeEmbeddedSignup({ db, uid, input = {}, graph, embeddedSignup, appSecret, pin = () => String(randomInt(0, 1_000_000)).padStart(6, '0') }) {
  if (!embeddedSignup.enabled) {
    throw new HttpsError('failed-precondition', 'Connecting with Facebook is not enabled yet.')
  }
  const studioId = requireText(input.studioId, 'A studio is required.')
  const code = requireText(input.code, 'The Facebook authorization code is missing.', 4096)
  const wabaId = requireMetaId(input.wabaId, 'The WhatsApp Business account is missing.')
  const phoneNumberId = requireMetaId(input.phoneNumberId, 'The WhatsApp phone number is missing.')
  const coexistence = input.coexistence === true
  await assertStudioAdmin(db, studioId, uid)

  let warning = null
  try {
    const token = await graph.exchangeCode({ appId: embeddedSignup.appId, appSecret, code })
    if (!token) throw new HttpsError('failed-precondition', 'Meta did not return an access token.')
    // Only succeeds if the signed-in Facebook user granted access to this WABA,
    // so a browser cannot claim a number it does not control.
    const phone = await findPhone(graph, wabaId, phoneNumberId, token)
    await graph.subscribeApp(wabaId, token)
    // Coexistence numbers stay registered to the WhatsApp Business app.
    if (!coexistence) {
      try {
        await graph.registerPhone(phoneNumberId, token, pin())
      } catch (error) {
        console.warn('Registering the WhatsApp number failed', error)
        warning = 'The number is connected, but Meta did not confirm its registration. If no leads arrive, check the number in WhatsApp Manager.'
      }
    }
    const connection = await claimConnection(db, {
      studioId,
      phoneNumberId,
      wabaId,
      phone,
      uid,
      onboarding: 'EMBEDDED_SIGNUP',
      coexistence,
    })
    return { ...connection, warning }
  } catch (error) {
    throw metaFailure(error, 'Could not finish connecting WhatsApp.')
  }
}

/** Removes the routing document so the number stops creating leads. */
export async function disconnectConnection({ db, uid, input = {} }) {
  const studioId = requireText(input.studioId, 'A studio is required.')
  const phoneNumberId = requireMetaId(input.phoneNumberId, 'A WhatsApp phone number is required.')
  await assertStudioAdmin(db, studioId, uid)
  const ref = db.collection('whatsappConnections').doc(phoneNumberId)
  const existing = await ref.get()
  if (!existing.exists || existing.data().studioId !== studioId) {
    throw new HttpsError('not-found', 'No WhatsApp connection was found for this studio.')
  }
  await ref.delete()
  return { phoneNumberId, studioId }
}
