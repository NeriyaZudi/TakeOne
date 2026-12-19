import assert from 'node:assert/strict'
import test from 'node:test'
import { HttpsError } from 'firebase-functions/v2/https'
import {
  LEAD_RESPONSE_SCHEMA,
  buildPrompt,
  createGeminiClassifier,
  sanitizeClassification,
} from '../src/ai/classifyLead.js'
import {
  classifyStoredMessage,
  deleteLeadMessages,
  reanalyzeLead,
} from '../src/whatsapp/classifyStoredMessage.js'
import { setConnectionStatus } from '../src/whatsapp/connectionStatus.js'
import { ingestIncomingMessage } from '../src/whatsapp/ingestIncomingMessage.js'
import { leadIdFor, messageDocIdFor } from '../src/whatsapp/leadModel.js'
import { createFakeFirestore } from './fakeFirestore.js'

const PHONE_NUMBER_ID = '1234567890'
const STUDIO = 'studio-1'
const SENDER = '972501234567'
const LEAD_ID = leadIdFor(STUDIO, '+972501234567')
const LEAD_PATH = `studios/${STUDIO}/leads/${LEAD_ID}`

function setup(extra = {}) {
  return createFakeFirestore({
    [`whatsappConnections/${PHONE_NUMBER_ID}`]: { studioId: STUDIO, status: 'ACTIVE' },
    ...extra,
  })
}

function message(overrides = {}) {
  return {
    phoneNumberId: PHONE_NUMBER_ID,
    messageId: 'wamid.HBgM/abc+==',
    from: SENDER,
    profileName: 'Avi',
    messageBody: 'היי, מה המחיר לצילום חתונה ב-12 ביוני?',
    text: 'היי, מה המחיר לצילום חתונה ב-12 ביוני?',
    messageType: 'text',
    receivedAt: new Date('2026-11-05T10:00:00Z'),
    ...overrides,
  }
}

function classifyWith(db, messageId, classify) {
  return classifyStoredMessage({
    db,
    studioId: STUDIO,
    leadId: LEAD_ID,
    messageDocId: messageDocIdFor(messageId),
    classify,
    model: 'test-model',
  })
}

const LEAD_RESULT = {
  intent: 'NEW_ENQUIRY',
  isLead: true,
  confidence: 0.95,
  extractedData: { name: 'Avi', eventDate: '2027-06-12', eventType: 'wedding', notes: null },
}
const NOT_LEAD_RESULT = {
  intent: 'PERSONAL',
  isLead: false,
  confidence: 0.9,
  extractedData: { name: null, eventDate: null, eventType: null, notes: null },
}

test('creates the lead with its phone before classification, and ignores retries', async () => {
  const db = setup()
  assert.deepEqual(await ingestIncomingMessage(db, message()), {
    created: true,
    studioId: STUDIO,
    leadId: LEAD_ID,
  })
  assert.equal((await ingestIncomingMessage(db, message())).duplicate, true)

  const lead = db.read(LEAD_PATH)
  assert.equal(lead.phoneE164, '+972501234567')
  assert.equal(lead.status, 'NEW')
  assert.equal(lead.messageCount, 1)
  assert.equal(lead.name, null)
  assert.deepEqual(lead.classification, { status: 'PENDING', isLead: null })

  const stored = db.read(`${LEAD_PATH}/messages/${messageDocIdFor('wamid.HBgM/abc+==')}`)
  assert.equal(stored.messageId, 'wamid.HBgM/abc+==')
  assert.equal(stored.classification.status, 'PENDING')
})

test('appends later messages to the same lead', async () => {
  const db = setup()
  await ingestIncomingMessage(db, message())
  await ingestIncomingMessage(db, message({
    messageId: 'wamid.second',
    messageBody: 'Also video?',
    text: 'Also video?',
    receivedAt: new Date('2026-11-05T10:05:00Z'),
  }))
  const lead = db.read(LEAD_PATH)
  assert.equal(lead.messageCount, 2)
  assert.equal(lead.lastMessagePreview, 'Also video?')
  assert.equal(lead.firstMessageBody, message().messageBody)
})

test('ignores saved contacts and inactive numbers without storing the chat', async () => {
  const contacts = setup({ [`studios/${STUDIO}/contacts/+972501234567`]: { name: 'Client' } })
  assert.equal((await ingestIncomingMessage(contacts, message())).reason, 'known_contact')
  assert.equal(contacts.read(LEAD_PATH), undefined)

  const paused = createFakeFirestore({
    [`whatsappConnections/${PHONE_NUMBER_ID}`]: { studioId: STUDIO, status: 'DISCONNECTED' },
  })
  assert.equal((await ingestIncomingMessage(paused, message())).reason, 'unknown_connection')
  assert.equal(paused.read(LEAD_PATH), undefined)
})

test('skips classification for media messages but still creates the lead', async () => {
  const db = setup()
  await ingestIncomingMessage(db, message({
    messageType: 'image',
    messageBody: '[image message]',
    text: null,
  }))
  assert.equal(db.read(LEAD_PATH).classification.status, 'SKIPPED')
  let calls = 0
  await classifyWith(db, message().messageId, async () => { calls += 1 })
  assert.equal(calls, 0)
})

test('fills extracted details and keeps a real lead NEW', async () => {
  const db = setup()
  await ingestIncomingMessage(db, message())
  const result = await classifyWith(db, message().messageId, async ({ messages }) => {
    assert.equal(messages.length, 1)
    assert.equal(messages[0].text, message().messageBody)
    return LEAD_RESULT
  })

  assert.deepEqual(result, { classified: true, isLead: true })
  const lead = db.read(LEAD_PATH)
  assert.equal(lead.status, 'NEW')
  assert.equal(lead.name, 'Avi')
  assert.equal(lead.eventDate, '2027-06-12')
  assert.equal(lead.eventType, 'wedding')
  assert.equal(lead.classification.status, 'DONE')
  assert.equal(lead.classification.isLead, true)
})

test('filters a non-lead, then restores it when a later message is a lead', async () => {
  const db = setup()
  await ingestIncomingMessage(db, message({ messageBody: 'hi', text: 'hi' }))
  await classifyWith(db, message().messageId, async () => NOT_LEAD_RESULT)
  assert.equal(db.read(LEAD_PATH).status, 'FILTERED')

  await ingestIncomingMessage(db, message({ messageId: 'wamid.second' }))
  await classifyWith(db, 'wamid.second', async () => LEAD_RESULT)
  const lead = db.read(LEAD_PATH)
  assert.equal(lead.status, 'NEW')
  assert.equal(lead.eventType, 'wedding')

  await ingestIncomingMessage(db, message({ messageId: 'wamid.third' }))
  await classifyWith(db, 'wamid.third', async () => NOT_LEAD_RESULT)
  assert.equal(db.read(LEAD_PATH).status, 'NEW')
  assert.equal(db.read(LEAD_PATH).classification.isLead, true)
})

test('does not move a lead a person has already handled', async () => {
  const db = setup()
  await ingestIncomingMessage(db, message())
  await db.collection('studios').doc(STUDIO).collection('leads').doc(LEAD_ID)
    .update({ status: 'CONTACTED' })
  await classifyWith(db, message().messageId, async () => NOT_LEAD_RESULT)
  assert.equal(db.read(LEAD_PATH).status, 'CONTACTED')
})

test('does not fill details once a lead has left the AI-owned stages', async () => {
  const db = setup()
  await ingestIncomingMessage(db, message())
  await db.collection('studios').doc(STUDIO).collection('leads').doc(LEAD_ID)
    .update({ status: 'DISCOVERY', name: null, proposal: { sentAt: new Date(), eventType: 'wedding', price: 1000 } })
  await classifyWith(db, message().messageId, async () => LEAD_RESULT)
  const lead = db.read(LEAD_PATH)
  assert.equal(lead.status, 'DISCOVERY')
  assert.equal(lead.name, null)
  assert.equal(lead.eventType, null)
  assert.equal(lead.proposal.price, 1000)
})

test('fails open when the model errors, and applies each message once', async () => {
  const db = setup()
  await ingestIncomingMessage(db, message())
  const failed = await classifyWith(db, message().messageId, async () => {
    throw Object.assign(new Error('quota'), { code: 'RESOURCE_EXHAUSTED' })
  })
  assert.deepEqual(failed, { failed: true })
  assert.equal(db.read(LEAD_PATH).status, 'NEW')
  assert.equal(db.read(LEAD_PATH).classification.status, 'FAILED')

  let calls = 0
  await classifyWith(db, message().messageId, async () => {
    calls += 1
    return LEAD_RESULT
  })
  assert.equal(calls, 0)
})

test('a follow-up message backfills details the first message lacked', async () => {
  const db = setup()
  await ingestIncomingMessage(db, message({ messageBody: 'היי, מעוניין בפרטים', text: 'היי, מעוניין בפרטים' }))
  await classifyWith(db, message().messageId, async () => ({
    isLead: true,
    confidence: 0.7,
    extractedData: { name: null, eventDate: null, eventType: null, notes: null },
  }))
  await ingestIncomingMessage(db, message({ messageId: 'wamid.second' }))
  await classifyWith(db, 'wamid.second', async () => LEAD_RESULT)

  const lead = db.read(LEAD_PATH)
  assert.equal(lead.messageCount, 2)
  assert.equal(lead.eventDate, '2027-06-12')
  assert.equal(lead.eventType, 'wedding')
  assert.equal(lead.status, 'NEW')
})

function reanalyze(db, classify) {
  return reanalyzeLead({ db, studioId: STUDIO, leadId: LEAD_ID, model: 'test-model', classify })
}

async function threeMessageLead(db) {
  const texts = [
    ['wamid.1', '2026-11-05T10:00:00Z', 'היי, אני דנה'],
    ['wamid.3', '2026-11-05T10:10:00Z', 'Actually we moved the date to 2.12.2026'],
    ['wamid.2', '2026-11-05T10:05:00Z', 'Wedding on 1.12.2026'],
  ]
  for (const [messageId, at, text] of texts) {
    await ingestIncomingMessage(db, message({
      messageId,
      messageBody: text,
      text,
      receivedAt: new Date(at),
    }))
  }
  await ingestIncomingMessage(db, message({
    messageId: 'wamid.photo',
    messageType: 'image',
    messageBody: '[image message]',
    text: null,
    receivedAt: new Date('2026-11-05T10:07:00Z'),
  }))
}

test('re-analysis sends the full text conversation oldest first and updates the lead', async () => {
  const db = setup()
  await threeMessageLead(db)
  let sent
  const result = await reanalyze(db, async ({ messages }) => {
    sent = messages
    return {
      intent: 'NEW_ENQUIRY',
      isLead: true,
      confidence: 0.97,
      extractedData: {
        name: 'דנה',
        eventDate: '2026-12-02',
        eventType: 'wedding',
        notes: 'Wedding, date moved to 2 Dec.',
      },
    }
  })

  assert.deepEqual(sent.map((item) => item.text), [
    'היי, אני דנה',
    'Wedding on 1.12.2026',
    'Actually we moved the date to 2.12.2026',
  ])
  assert.ok(sent.every((item) => item.receivedAt instanceof Date))
  assert.deepEqual(result, {
    analyzedMessages: 3,
    isLead: true,
    status: 'NEW',
    changedFields: ['name', 'eventDate', 'eventType', 'notes'],
    lead: {
      name: 'דנה',
      eventDate: '2026-12-02',
      eventType: 'wedding',
      notes: 'Wedding, date moved to 2 Dec.',
      status: 'NEW',
      classification: { status: 'DONE', isLead: true, intent: 'NEW_ENQUIRY', confidence: 0.97 },
    },
  })
  const lead = db.read(LEAD_PATH)
  assert.equal(lead.name, 'דנה')
  assert.equal(lead.eventDate, '2026-12-02')
  assert.equal(lead.classification.status, 'DONE')
  assert.equal(lead.classification.scope, 'CONVERSATION')
  assert.equal(lead.classification.messageCount, 3)
})

test('re-analysis updates changed details but never erases saved ones', async () => {
  const db = setup()
  await threeMessageLead(db)
  await db.collection('studios').doc(STUDIO).collection('leads').doc(LEAD_ID).update({
    name: 'Dana',
    eventDate: '2026-12-01',
    eventType: 'wedding',
    notes: 'Old summary',
    status: 'NEW',
  })

  const result = await reanalyze(db, async () => ({
    isLead: true,
    confidence: 0.9,
    extractedData: { name: null, eventDate: '2026-12-02', eventType: 'wedding', notes: null },
  }))

  assert.deepEqual(result.changedFields, ['eventDate'])
  const lead = db.read(LEAD_PATH)
  assert.equal(lead.name, 'Dana')
  assert.equal(lead.notes, 'Old summary')
  assert.equal(lead.eventDate, '2026-12-02')
  assert.equal(lead.status, 'NEW')
})

test('re-analysis leaves discovery leads and sent proposals untouched', async () => {
  const db = setup()
  await threeMessageLead(db)
  const proposal = { sentAt: new Date('2026-11-06T00:00:00Z'), eventType: 'wedding', price: 4500 }
  await db.collection('studios').doc(STUDIO).collection('leads').doc(LEAD_ID).update({
    status: 'DISCOVERY',
    name: 'Dana',
    eventType: 'wedding',
    proposal,
  })

  const result = await reanalyze(db, async () => ({
    isLead: false,
    confidence: 0.4,
    intent: 'PERSONAL',
    extractedData: { name: 'Other', eventDate: '2026-12-02', eventType: 'brit', notes: 'changed' },
  }))

  assert.deepEqual(result.changedFields, [])
  assert.equal(result.status, 'DISCOVERY')
  const lead = db.read(LEAD_PATH)
  assert.equal(lead.status, 'DISCOVERY')
  assert.equal(lead.name, 'Dana')
  assert.equal(lead.eventType, 'wedding')
  assert.equal(lead.proposal.price, 4500)
  assert.equal(lead.notes, null)
})

test('re-analysis can file a conversation as not a lead without dropping details', async () => {
  const db = setup()
  await threeMessageLead(db)
  await db.collection('studios').doc(STUDIO).collection('leads').doc(LEAD_ID)
    .update({ eventType: 'wedding' })
  const result = await reanalyze(db, async () => NOT_LEAD_RESULT)
  assert.equal(result.status, 'FILTERED')
  assert.equal(db.read(LEAD_PATH).eventType, 'wedding')
  assert.equal(db.read(LEAD_PATH).classification.isLead, false)
})

test('re-analysis reports model failures without touching the lead', async () => {
  const db = setup()
  await threeMessageLead(db)
  await classifyWith(db, 'wamid.1', async () => LEAD_RESULT)
  const before = db.read(LEAD_PATH)

  await assert.rejects(
    reanalyze(db, async () => {
      throw Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } })
    }),
    (error) => error instanceof HttpsError && error.code === 'unavailable',
  )
  assert.deepEqual(db.read(LEAD_PATH).classification, before.classification)
})

test('re-analysis rejects leads without text and leads that were deleted', async () => {
  const db = setup()
  await ingestIncomingMessage(db, message({ messageType: 'image', messageBody: '[image]', text: null }))
  await assert.rejects(
    reanalyze(db, async () => LEAD_RESULT),
    (error) => error.code === 'failed-precondition',
  )
  db.docs.delete(LEAD_PATH)
  await assert.rejects(reanalyze(db, async () => LEAD_RESULT), (error) => error.code === 'not-found')
})

test('records the real error code and message when per-message analysis fails', async () => {
  const db = setup()
  await ingestIncomingMessage(db, message())
  await classifyWith(db, message().messageId, async () => {
    throw Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } })
  })
  const stored = db.read(`${LEAD_PATH}/messages/${messageDocIdFor(message().messageId)}`)
  assert.equal(stored.classification.error, 'ENOTFOUND')
  assert.equal(stored.classification.errorMessage, 'fetch failed')
})

test('deleting a lead removes its old messages but keeps a newer lead\'s messages', async () => {
  const db = setup()
  await ingestIncomingMessage(db, message())
  const messagesPath = `${LEAD_PATH}/messages`
  const oldMessage = `${messagesPath}/${messageDocIdFor(message().messageId)}`
  db.docs.set(oldMessage, { ...db.read(oldMessage), createdAt: new Date('2026-11-05T10:00:00Z') })
  db.docs.set(`${messagesPath}/newer`, { createdAt: new Date('2026-11-05T12:00:00Z') })
  db.docs.delete(LEAD_PATH)

  const result = await deleteLeadMessages({
    db,
    studioId: STUDIO,
    leadId: LEAD_ID,
    deletedAt: new Date('2026-11-05T11:00:00Z'),
  })
  assert.deepEqual(result, { deleted: 1 })
  assert.equal(db.read(oldMessage), undefined)
  assert.ok(db.read(`${messagesPath}/newer`))
})

test('classification of a message whose lead was deleted is a no-op', async () => {
  const db = setup()
  await ingestIncomingMessage(db, message())
  db.docs.delete(LEAD_PATH)
  db.docs.delete(`${LEAD_PATH}/messages/${messageDocIdFor(message().messageId)}`)
  assert.deepEqual(await classifyWith(db, message().messageId, async () => LEAD_RESULT), { skipped: true })
})

test('sanitizes model output before it reaches Firestore', () => {
  assert.deepEqual(
    sanitizeClassification({
      intent: 'DELIVERY',
      confidence: 7,
      extractedData: {
        name: '  Dana   Levi ',
        eventDate: '2027-02-30',
        eventType: 'rave',
        notes: '',
      },
    }),
    {
      intent: 'DELIVERY',
      isLead: false,
      confidence: 1,
      extractedData: { name: 'Dana Levi', eventDate: null, eventType: null, notes: null },
    },
  )
  assert.equal(sanitizeClassification(null).extractedData.name, null)
})

test('derives isLead from the intent and treats an unknown intent as a lead', () => {
  assert.equal(sanitizeClassification({ intent: 'NEW_ENQUIRY' }).isLead, true)
  assert.equal(sanitizeClassification({ intent: 'EXISTING_CLIENT' }).isLead, true)
  for (const intent of ['PERSONAL', 'DELIVERY', 'AUTOMATED', 'VENDOR', 'JOB_SEEKER', 'SPAM', 'WRONG_NUMBER']) {
    assert.equal(sanitizeClassification({ intent }).isLead, false, intent)
  }
  // A model reply cannot hide a customer by claiming isLead: false.
  assert.deepEqual(
    [sanitizeClassification({ intent: 'MADE_UP', isLead: false }).isLead, sanitizeClassification({ intent: 'MADE_UP' }).intent],
    [true, null],
  )
  assert.ok(LEAD_RESPONSE_SCHEMA.required.includes('intent'))
})

test('stores the filter reason on the lead and the message', async () => {
  const db = setup()
  await ingestIncomingMessage(db, message({ messageBody: 'קוד האימות שלך הוא 482913', text: 'קוד האימות שלך הוא 482913' }))
  await classifyWith(db, message().messageId, async () => ({ ...NOT_LEAD_RESULT, intent: 'AUTOMATED' }))
  const lead = db.read(LEAD_PATH)
  assert.equal(lead.status, 'FILTERED')
  assert.equal(lead.classification.intent, 'AUTOMATED')
  assert.equal(
    db.read(`${LEAD_PATH}/messages/${messageDocIdFor(message().messageId)}`).classification.intent,
    'AUTOMATED',
  )
})

test('retries rate-limited model calls and gives up on other errors', async () => {
  const delays = []
  let calls = 0
  const classify = createGeminiClassifier({
    model: 'gemini-test',
    sleep: async (ms) => { delays.push(ms) },
    ai: {
      models: {
        async generateContent() {
          calls += 1
          if (calls < 3) throw Object.assign(new Error('Resource exhausted'), { status: 429 })
          return { text: JSON.stringify({ ...LEAD_RESULT, intent: 'NEW_ENQUIRY' }) }
        },
      },
    },
  })
  const result = await classify({ messages: [{ text: 'מה המחיר?', receivedAt: new Date() }] })
  assert.equal(result.intent, 'NEW_ENQUIRY')
  assert.equal(calls, 3)
  assert.equal(delays.length, 2)

  let failures = 0
  const broken = createGeminiClassifier({
    model: 'gemini-test',
    sleep: async () => {},
    ai: {
      models: {
        async generateContent() {
          failures += 1
          throw Object.assign(new Error('{"error":{"code":404,"message":"not found"}}'), { status: 404 })
        },
      },
    },
  })
  await assert.rejects(broken({ messages: [{ text: 'hi', receivedAt: new Date() }] }))
  assert.equal(failures, 1)
})

test('asks Gemini for schema-constrained JSON and parses the reply', async () => {
  const requests = []
  const classify = createGeminiClassifier({
    model: 'gemini-test',
    ai: {
      models: {
        async generateContent(request) {
          requests.push(request)
          return { text: JSON.stringify(LEAD_RESULT) }
        },
      },
    },
  })

  const result = await classify({
    messages: [{ text: 'Wedding next Friday?', receivedAt: new Date('2026-11-05T10:00:00Z') }],
  })
  assert.deepEqual(result, LEAD_RESULT)
  assert.equal(requests[0].model, 'gemini-test')
  assert.equal(requests[0].config.responseMimeType, 'application/json')
  assert.equal(requests[0].config.responseJsonSchema, LEAD_RESPONSE_SCHEMA)
  assert.match(requests[0].contents, /^Message:/)
  assert.match(requests[0].contents, /2026-11-05/)
  assert.match(requests[0].contents, /Thursday/)
})

test('builds a dated conversation prompt and keeps the newest messages when trimming', () => {
  const at = (day) => new Date(`2026-11-0${day}T10:00:00Z`)
  const prompt = buildPrompt({
    timeZone: 'Asia/Jerusalem',
    messages: [
      { text: 'first', receivedAt: at(1) },
      { text: 'second', receivedAt: at(2) },
    ],
  })
  assert.match(prompt, /^Conversation, 2 messages, oldest first:/)
  assert.ok(prompt.indexOf('first') < prompt.indexOf('second'))
  assert.match(prompt, /2026-11-01[\s\S]*2026-11-02/)

  const long = 'x'.repeat(3900)
  const trimmed = buildPrompt({
    timeZone: 'Asia/Jerusalem',
    messages: [{ text: 'EARLIEST', receivedAt: at(1) }, ...Array(5).fill({ text: long, receivedAt: at(2) })],
  })
  assert.doesNotMatch(trimmed, /EARLIEST/)
  assert.match(trimmed, /^Conversation, 4 messages/)
})

test('rejects a non-JSON model reply', async () => {
  const classify = createGeminiClassifier({
    model: 'gemini-test',
    ai: { models: { generateContent: async () => ({ text: 'Sure!' }) } },
  })
  await assert.rejects(
    classify({ messages: [{ text: 'hi', receivedAt: new Date() }] }),
    (error) => error.code === 'ai/invalid-json',
  )
})

test('only a studio admin can pause or resume a number', async () => {
  const db = setup({ [`studios/${STUDIO}/members/admin-1`]: { roles: ['STUDIO_ADMIN'] } })
  const input = { studioId: STUDIO, phoneNumberId: PHONE_NUMBER_ID, status: 'DISCONNECTED' }

  await assert.rejects(
    setConnectionStatus({ db, uid: 'someone', input }),
    (error) => error instanceof HttpsError && error.code === 'permission-denied',
  )
  const result = await setConnectionStatus({ db, uid: 'admin-1', input })
  assert.equal(result.status, 'DISCONNECTED')
  assert.equal(db.read(`whatsappConnections/${PHONE_NUMBER_ID}`).status, 'DISCONNECTED')

  await assert.rejects(
    setConnectionStatus({ db, uid: 'admin-1', input: { ...input, studioId: 'studio-2' } }),
    (error) => error instanceof HttpsError,
  )
})
