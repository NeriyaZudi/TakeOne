import assert from 'node:assert/strict'
import test from 'node:test'
import {
  assignPlatformNumber,
  completeEmbeddedSignup,
  createGraphClient,
  disconnectConnection,
  getOnboardingOptions,
  MetaGraphError,
  parseOperatorUids,
} from '../src/whatsapp/onboarding.js'
import { createFakeFirestore } from './fakeFirestore.js'

const STUDIO = 'studio-1'
const PHONE_ID = '1399761186553416'
const WABA_ID = '942556738714054'
const platform = { wabaId: WABA_ID, token: 'system-user-token' }
const embeddedSignup = { enabled: true, appId: '1106506858889578', configId: '555', graphVersion: 'v23.0' }

function seed(extra = {}) {
  return createFakeFirestore({
    [`studios/${STUDIO}`]: { name: 'Studio' },
    [`studios/${STUDIO}/members/admin`]: { roles: ['STUDIO_ADMIN'] },
    [`studios/${STUDIO}/members/editor`]: { roles: ['FREELANCER'] },
    'studios/studio-2': { name: 'Other' },
    ...extra,
  })
}

function fakeGraph(overrides = {}) {
  const calls = []
  const record = (name, result) => async (...args) => {
    calls.push([name, ...args])
    return typeof result === 'function' ? result(...args) : result
  }
  return {
    calls,
    phoneNumbers: record('phoneNumbers', [
      { id: PHONE_ID, display_phone_number: '+972 52-000-0000', verified_name: 'TakeOne' },
      { id: '2000000000001', display_phone_number: '+972 52-111-1111' },
    ]),
    subscribeApp: record('subscribeApp', { success: true }),
    exchangeCode: record('exchangeCode', 'business-token'),
    registerPhone: record('registerPhone', { success: true }),
    ...overrides,
  }
}

async function rejectsWith(promise, code) {
  await assert.rejects(promise, (error) => error.code === code)
}

test('parses the operator allowlist', () => {
  assert.deepEqual([...parseOperatorUids(' a, b ,,c ')], ['a', 'b', 'c'])
  assert.equal(parseOperatorUids('').size, 0)
})

test('onboarding options are admin-only and hide platform numbers from non-operators', async () => {
  const db = seed()
  const graph = fakeGraph()
  await rejectsWith(
    getOnboardingOptions({ db, uid: 'editor', input: { studioId: STUDIO }, isOperator: false, graph, platform, embeddedSignup }),
    'permission-denied',
  )

  const options = await getOnboardingOptions({
    db, uid: 'admin', input: { studioId: STUDIO }, isOperator: false, graph, platform, embeddedSignup,
  })
  assert.deepEqual(options.embeddedSignup, { appId: embeddedSignup.appId, configId: '555', graphVersion: 'v23.0' })
  assert.equal(options.platformNumbers, null)
  assert.equal(graph.calls.length, 0)
})

test('operators see platform numbers with their assignment', async () => {
  const db = seed({ [`whatsappConnections/${PHONE_ID}`]: { studioId: 'studio-2' } })
  const options = await getOnboardingOptions({
    db,
    uid: 'admin',
    input: { studioId: STUDIO },
    isOperator: true,
    graph: fakeGraph(),
    platform,
    embeddedSignup: { enabled: false },
  })
  assert.equal(options.embeddedSignup, null)
  assert.deepEqual(options.platformNumbers.map((number) => number.assignment), ['OTHER_STUDIO', 'AVAILABLE'])
})

test('only operators can assign platform numbers', async () => {
  await rejectsWith(
    assignPlatformNumber({
      db: seed(), uid: 'admin', input: { studioId: STUDIO, phoneNumberId: PHONE_ID }, isOperator: false, graph: fakeGraph(), platform,
    }),
    'permission-denied',
  )
})

test('assigning a platform number subscribes the app and writes the routing doc', async () => {
  const db = seed()
  const graph = fakeGraph()
  const result = await assignPlatformNumber({
    db, uid: 'operator', input: { studioId: STUDIO, phoneNumberId: PHONE_ID }, isOperator: true, graph, platform,
  })

  assert.equal(result.status, 'ACTIVE')
  assert.deepEqual(graph.calls.find(([name]) => name === 'subscribeApp'), ['subscribeApp', WABA_ID, 'system-user-token'])
  const connection = db.read(`whatsappConnections/${PHONE_ID}`)
  assert.equal(connection.studioId, STUDIO)
  assert.equal(connection.onboarding, 'PLATFORM')
  assert.equal(connection.status, 'ACTIVE')
  assert.equal(connection.connectedByUid, 'operator')
  assert.equal(JSON.stringify(connection).includes('token'), false)
})

test('a number outside the platform WABA or owned by another studio is refused', async () => {
  await rejectsWith(
    assignPlatformNumber({
      db: seed(), uid: 'operator', input: { studioId: STUDIO, phoneNumberId: '9999999999' }, isOperator: true, graph: fakeGraph(), platform,
    }),
    'failed-precondition',
  )

  const db = seed({ [`whatsappConnections/${PHONE_ID}`]: { studioId: 'studio-2', status: 'ACTIVE' } })
  await rejectsWith(
    assignPlatformNumber({
      db, uid: 'operator', input: { studioId: STUDIO, phoneNumberId: PHONE_ID }, isOperator: true, graph: fakeGraph(), platform,
    }),
    'already-exists',
  )
  assert.equal(db.read(`whatsappConnections/${PHONE_ID}`).studioId, 'studio-2')
})

const signupInput = { studioId: STUDIO, code: 'auth-code', wabaId: WABA_ID, phoneNumberId: PHONE_ID }

test('embedded signup is refused while disabled or for non-admins', async () => {
  await rejectsWith(
    completeEmbeddedSignup({ db: seed(), uid: 'admin', input: signupInput, graph: fakeGraph(), embeddedSignup: { enabled: false }, appSecret: 's' }),
    'failed-precondition',
  )
  await rejectsWith(
    completeEmbeddedSignup({ db: seed(), uid: 'editor', input: signupInput, graph: fakeGraph(), embeddedSignup, appSecret: 's' }),
    'permission-denied',
  )
})

test('embedded signup exchanges the code, registers the number and stores no token', async () => {
  const db = seed()
  const graph = fakeGraph()
  const result = await completeEmbeddedSignup({
    db, uid: 'admin', input: signupInput, graph, embeddedSignup, appSecret: 'app-secret', pin: () => '123456',
  })

  assert.equal(result.warning, null)
  assert.deepEqual(graph.calls.map(([name]) => name), ['exchangeCode', 'phoneNumbers', 'subscribeApp', 'registerPhone'])
  assert.deepEqual(graph.calls[0][1], { appId: embeddedSignup.appId, appSecret: 'app-secret', code: 'auth-code' })
  assert.equal(graph.calls[1][2], 'business-token')
  assert.deepEqual(graph.calls[3].slice(1), [PHONE_ID, 'business-token', '123456'])
  const connection = db.read(`whatsappConnections/${PHONE_ID}`)
  assert.equal(connection.onboarding, 'EMBEDDED_SIGNUP')
  assert.equal(connection.coexistence, false)
  assert.equal(JSON.stringify(connection).includes('business-token'), false)
})

test('coexistence signup skips registration, and a registration failure is only a warning', async () => {
  const graph = fakeGraph()
  await completeEmbeddedSignup({
    db: seed(), uid: 'admin', input: { ...signupInput, coexistence: true }, graph, embeddedSignup, appSecret: 's',
  })
  assert.equal(graph.calls.some(([name]) => name === 'registerPhone'), false)

  const db = seed()
  const result = await completeEmbeddedSignup({
    db,
    uid: 'admin',
    input: signupInput,
    graph: fakeGraph({ registerPhone: async () => { throw new MetaGraphError('nope') } }),
    embeddedSignup,
    appSecret: 's',
  })
  assert.match(result.warning, /registration/)
  assert.equal(db.read(`whatsappConnections/${PHONE_ID}`).status, 'ACTIVE')
})

test('a WABA the Facebook user cannot access is rejected without writing', async () => {
  const db = seed()
  await rejectsWith(
    completeEmbeddedSignup({
      db,
      uid: 'admin',
      input: signupInput,
      graph: fakeGraph({ phoneNumbers: async () => { throw new MetaGraphError('no access', { status: 403 }) } }),
      embeddedSignup,
      appSecret: 's',
    }),
    'failed-precondition',
  )
  assert.equal(db.read(`whatsappConnections/${PHONE_ID}`), undefined)
})

test('admins can disconnect only their own studio number', async () => {
  const db = seed({
    [`whatsappConnections/${PHONE_ID}`]: { studioId: STUDIO },
    'whatsappConnections/2000000000001': { studioId: 'studio-2' },
  })
  await rejectsWith(
    disconnectConnection({ db, uid: 'admin', input: { studioId: STUDIO, phoneNumberId: '2000000000001' } }),
    'not-found',
  )
  await rejectsWith(
    disconnectConnection({ db, uid: 'editor', input: { studioId: STUDIO, phoneNumberId: PHONE_ID } }),
    'permission-denied',
  )
  await disconnectConnection({ db, uid: 'admin', input: { studioId: STUDIO, phoneNumberId: PHONE_ID } })
  assert.equal(db.read(`whatsappConnections/${PHONE_ID}`), undefined)
  assert.ok(db.read('whatsappConnections/2000000000001'))
})

test('the Graph client sends bearer tokens and surfaces Meta errors', async () => {
  const requests = []
  const graph = createGraphClient({
    version: 'v23.0',
    fetchImpl: async (url, init) => {
      requests.push([String(url), init])
      if (String(url).includes('/register')) {
        return { ok: false, status: 400, json: async () => ({ error: { message: 'bad pin', code: 100 } }) }
      }
      return { ok: true, json: async () => ({ data: [{ id: PHONE_ID }] }) }
    },
  })

  assert.deepEqual(await graph.phoneNumbers(WABA_ID, 'tok'), [{ id: PHONE_ID }])
  assert.match(requests[0][0], /^https:\/\/graph\.facebook\.com\/v23\.0\/942556738714054\/phone_numbers\?/)
  assert.equal(requests[0][1].headers.Authorization, 'Bearer tok')
  await assert.rejects(graph.registerPhone(PHONE_ID, 'tok', '000000'), (error) => (
    error instanceof MetaGraphError && error.metaCode === 100 && error.message === 'bad pin'
  ))
})
