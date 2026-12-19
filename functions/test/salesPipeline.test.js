import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { HttpsError } from 'firebase-functions/v2/https'
import {
  advanceToNegotiation,
  closeLead,
  confirmPayment,
  getProposal,
  sendLostSurvey,
  sendProposal,
  signContract,
  submitSurvey,
} from '../src/leads/actions.js'
import {
  applyDueLead,
  applyNegotiationFollowUp,
  planLeadAutomation,
  sweepDueLeads,
} from '../src/leads/automations.js'
import { proposalText, publicOrigin } from '../src/leads/dispatch.js'
import {
  migrationUpdate,
  stageStates,
  transition,
} from '../src/leads/pipeline.js'
import { DEFAULT_PIPELINE_SETTINGS } from '../src/leads/settings.js'
import { ingestIncomingMessage } from '../src/whatsapp/ingestIncomingMessage.js'
import { createFakeFirestore } from './fakeFirestore.js'

const STUDIO = 'studio-1'
const UID = 'user-1'
const LEAD = 'a'.repeat(64)
const LEAD_PATH = `studios/${STUDIO}/leads/${LEAD}`
const ORIGIN = 'http://localhost:5173'

function dbWith(lead, extra = {}) {
  return createFakeFirestore({
    [`studios/${STUDIO}`]: { name: 'סטודיו אור' },
    [`studios/${STUDIO}/members/${UID}`]: { roles: ['FREELANCER'] },
    [LEAD_PATH]: {
      phoneE164: '+972501234567',
      name: 'Dana',
      profileName: 'Dana',
      status: 'NEW',
      eventType: null,
      ...lead,
    },
    ...extra,
  })
}

function proposalInput(overrides = {}) {
  return {
    studioId: STUDIO,
    leadId: LEAD,
    eventType: 'wedding',
    price: 4800,
    channel: 'BOTH',
    email: 'dana@example.com',
    contactName: 'Dana Levi',
    eventDate: '2027-06-12',
    packageId: 'pkg1',
    appOrigin: ORIGIN,
    ...overrides,
  }
}

test('walks a lead from new to won and records who moved it', () => {
  const now = new Date('2026-11-16T10:00:00Z')
  let lead = { status: 'NEW', statusHistory: [] }
  lead = apply(lead, { type: 'markDiscovery', byUid: 'u1' }, now)
  lead = apply(lead, {
    type: 'sendProposal',
    byUid: 'u1',
    eventType: 'wedding',
    price: 4500,
    channel: 'WHATSAPP',
    proposalId: 'p1',
    token: 't'.repeat(32),
    proposalUrl: 'http://localhost/p/token',
  }, now)
  assert.equal(lead.status, 'PROPOSAL_SENT')
  const resentAt = lead.statusEnteredAtMs
  lead = apply(lead, {
    type: 'sendProposal',
    byUid: 'u1',
    eventType: 'wedding',
    price: 4200,
    channel: 'WHATSAPP',
    proposalId: 'p2',
    token: 'u'.repeat(32),
    proposalUrl: 'http://localhost/p/next',
  }, new Date('2026-11-16T12:00:00Z'))
  assert.equal(lead.status, 'PROPOSAL_SENT')
  assert.equal(lead.statusEnteredAtMs, resentAt)
  assert.equal(lead.proposal.revision, 2)
  assert.equal(lead.statusHistory.at(-1).note, 'proposal_resent')

  lead = apply(lead, { type: 'advance', byUid: 'u1' }, now)
  assert.equal(lead.status, 'NEGOTIATION')
  lead = apply(lead, { type: 'sign', signerName: 'Dana Levi', source: 'CLIENT' }, now)
  assert.equal(lead.status, 'CONTRACT_SIGNED')
  assert.equal(lead.contract.paymentStatus, 'PENDING')
  lead = apply(lead, { type: 'confirmPayment', byUid: 'u1', projectId: 'proj-1' }, now)
  assert.equal(lead.status, 'WON')
  assert.equal(lead.projectId, 'proj-1')
  assert.equal(lead.contract.paymentStatus, 'RECEIVED')
  assert.equal(lead.contract.verifiedByUid, 'u1')
  assert.ok(lead.statusHistory.every((entry) => entry.at && entry.source))
})

test('signing from a proposal skips negotiation on the chevron', () => {
  let lead = { status: 'NEW', statusHistory: [] }
  lead = apply(lead, {
    type: 'sendProposal',
    byUid: 'u1',
    eventType: 'brit',
    price: 2000,
    channel: 'WHATSAPP',
    proposalId: 'p1',
    token: 't'.repeat(32),
    proposalUrl: 'http://localhost/p/token',
  })
  lead = apply(lead, { type: 'sign', signerName: 'Noa' })
  const states = Object.fromEntries(stageStates(lead).map((stage) => [stage.status, stage.state]))
  assert.equal(states.DISCOVERY, 'skipped')
  assert.equal(states.NEGOTIATION, 'skipped')
  assert.equal(states.CONTRACT_SIGNED, 'attention')
  assert.equal(states.WON, 'upcoming')
})

test('rejects illegal transitions and a lost deal without a reason', () => {
  assert.throws(
    () => transition({ status: 'WON' }, { type: 'close', reason: 'TOO_EXPENSIVE' }),
    (error) => error.code === 'failed-precondition',
  )
  assert.throws(
    () => transition({ status: 'DISCOVERY' }, { type: 'close', reason: 'OTHER', notes: '  ' }),
    (error) => error.code === 'invalid-argument',
  )
  assert.throws(
    () => transition({ status: 'NEW' }, { type: 'sendProposal', eventType: 'party', price: 10, channel: 'WHATSAPP' }),
    (error) => error.code === 'invalid-argument',
  )
  const closed = transition(
    { status: 'NEGOTIATION', proposal: { proposalUrl: 'http://localhost/p/a' } },
    { type: 'close', reason: 'TOO_EXPENSIVE', byUid: 'u1', source: 'USER' },
  )
  assert.equal(closed.status, 'CLOSED_LOST')
  assert.equal(closed.patch.closedFromStatus, 'NEGOTIATION')
  assert.deepEqual(closed.clear, [
    'automation.noResponseDueAt',
    'automation.checkInDueAt',
    'automation.negotiationFollowUpDueAt',
  ])
})

test('migration rewrites contacted and lost leads', () => {
  assert.deepEqual(migrationUpdate({ status: 'CONTACTED' }), { status: 'DISCOVERY' })
  assert.deepEqual(migrationUpdate({ status: 'LOST' }), {
    status: 'CLOSED_LOST',
    lostReason: 'OTHER',
    closedFromStatus: null,
  })
  assert.equal(migrationUpdate({ status: 'LOST', lostReason: 'NO_RESPONSE' }).lostReason, 'NO_RESPONSE')
  assert.equal(migrationUpdate({ status: 'NEW' }), null)
})

test('proposal text is a Hebrew WhatsApp message and origins stay on the origin', () => {
  const text = proposalText({
    contactName: 'דנה',
    eventType: 'wedding',
    price: 4500,
    url: 'http://localhost:5173/p/abc',
  })
  assert.match(text, /שלום דנה/)
  assert.match(text, /חתונה/)
  assert.match(text, /4,500/)
  assert.match(text, /http:\/\/localhost:5173\/p\/abc/)
  assert.equal(publicOrigin('http://localhost:5173/', ''), 'http://localhost:5173')
  assert.throws(() => publicOrigin('javascript:alert(1)', ''), (error) => error.code === 'invalid-argument')
  assert.throws(() => publicOrigin('https://evil.example/p/x', ''), (error) => error.code === 'invalid-argument')
})

test('check-in is drafted before a silent lead is closed, unless check-in is off', () => {
  const settings = { ...DEFAULT_PIPELINE_SETTINGS }
  const lead = {
    status: 'DISCOVERY',
    email: 'a@b.co',
    automation: {
      checkInDueAt: new Date('2026-11-01T00:00:00Z'),
      noResponseDueAt: new Date('2026-11-02T00:00:00Z'),
    },
  }
  const now = new Date('2026-11-08T00:00:00Z').getTime()
  const first = planLeadAutomation(lead, settings, now)
  assert.deepEqual(first.map((action) => action.type), ['check-in'])
  assert.equal(first[0].draft, settings.checkInTemplate)
  assert.equal(first[0].email, null)

  const afterCheckIn = planLeadAutomation({
    ...lead,
    automation: { ...lead.automation, checkInSentAt: new Date() },
  }, settings, now)
  assert.deepEqual(afterCheckIn.map((action) => action.type), ['no-response'])

  const sendMode = planLeadAutomation(lead, { ...settings, checkInMode: 'send' }, now)
  assert.equal(sendMode[0].email, 'a@b.co')

  const closed = planLeadAutomation(lead, { ...settings, checkInMode: 'off' }, now)
  assert.deepEqual(closed.map((action) => action.type), ['no-response'])
})

test('negotiation follow-up is due on its own and ignored once the lead has moved on', () => {
  const settings = DEFAULT_PIPELINE_SETTINGS
  const lead = {
    status: 'NEGOTIATION',
    name: 'Dana',
    automation: { negotiationFollowUpDueAt: new Date('2026-11-01T00:00:00Z') },
  }
  const actions = planLeadAutomation(lead, settings, Date.parse('2026-11-03T00:00:00Z'))
  assert.equal(actions[0].type, 'negotiation-draft')
  assert.match(actions[0].draft, /Dana/)
  assert.equal(
    planLeadAutomation({ ...lead, status: 'WON' }, settings, Date.parse('2026-11-03T00:00:00Z')).length,
    0,
  )
})

test('clients cannot update lead documents directly', () => {
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8')
  assert.match(rules, /match \/leads\/\{leadId\}[\s\S]*?allow update: if false/)
  assert.match(rules, /match \/proposalTokens\/\{token\}/)
  assert.match(rules, /match \/mail\/\{mailId\}/)
})

test('send, negotiate, sign, and confirm payment create the project shell', async () => {
  const db = dbWith({}, {
    'packages/pkg1': { freelancerUid: UID, packageName: 'חתונה מלאה', price: 4500 },
  })
  const sent = await sendProposal({ db, uid: UID, input: proposalInput() })
  assert.equal(sent.status, 'PROPOSAL_SENT')
  assert.equal(sent.proposal.packageName, 'חתונה מלאה')
  assert.equal(sent.proposal.price, 4800)
  assert.match(sent.proposal.whatsappUrl, /^https:\/\/wa\.me\/972501234567\?text=/)
  assert.match(sent.proposal.proposalUrl, /^http:\/\/localhost:5173\/p\//)
  const mail = [...db.docs.keys()].filter((path) => path.startsWith('mail/'))
  assert.equal(mail.length, 1)
  assert.equal(db.read(mail[0]).to, 'dana@example.com')
  assert.match(db.read(mail[0]).message.text, /חתונה/)

  let queued = null
  const advanced = await advanceToNegotiation({
    db,
    uid: UID,
    input: { studioId: STUDIO, leadId: LEAD },
    enqueueFollowUp: async (payload, due) => {
      queued = { payload, due }
    },
  })
  assert.equal(advanced.status, 'NEGOTIATION')
  assert.equal(advanced.followUpScheduled, true)
  assert.equal(queued.payload.leadId, LEAD)
  assert.ok(queued.due.getTime() - Date.now() > 47 * 3_600_000)

  const token = sent.proposal.proposalUrl.split('/p/')[1]
  const viewed = await getProposal({ db, input: { token } })
  assert.equal(viewed.eventLabel, 'חתונה')
  assert.equal(viewed.price, 4800)
  assert.equal(viewed.studioName, 'סטודיו אור')

  const signed = await signContract({ db, input: { token, signerName: 'Dana Levi' } })
  assert.equal(signed.status, 'SIGNED')
  assert.equal(signed.signerName, 'Dana Levi')
  const again = await signContract({ db, input: { token, signerName: 'Someone Else' } })
  assert.equal(again.signerName, 'Dana Levi')
  assert.equal(db.read(LEAD_PATH).status, 'CONTRACT_SIGNED')

  const won = await confirmPayment({ db, uid: UID, input: { studioId: STUDIO, leadId: LEAD } })
  assert.equal(won.status, 'WON')
  assert.equal(db.read(LEAD_PATH).projectId, won.projectId)
  const project = db.read(`studios/${STUDIO}/projects/${won.projectId}`)
  assert.equal(project.status, 'ACTIVE')
  assert.equal(project.price, 4800)
  assert.equal(project.eventType, 'wedding')
  assert.equal(db.read(LEAD_PATH).contract.paymentStatus, 'RECEIVED')
})

test('a replaced proposal link cannot be signed', async () => {
  const db = dbWith({ status: 'PROPOSAL_SENT' })
  const first = await sendProposal({
    db,
    uid: UID,
    input: proposalInput({ channel: 'WHATSAPP', email: null, packageId: null }),
  })
  const firstToken = first.proposal.proposalUrl.split('/p/')[1]
  await sendProposal({
    db,
    uid: UID,
    input: proposalInput({ channel: 'WHATSAPP', email: null, packageId: null, price: 5000 }),
  })
  await assert.rejects(
    signContract({ db, input: { token: firstToken, signerName: 'Dana' } }),
    (error) => error instanceof HttpsError && error.code === 'failed-precondition',
  )
})

test('email delivery requires an address and packages stay in the sender catalog', async () => {
  const db = dbWith({}, {
    'packages/pkg1': { freelancerUid: 'someone-else', packageName: 'Other', price: 1 },
  })
  await assert.rejects(
    sendProposal({ db, uid: UID, input: proposalInput({ packageId: null, channel: 'EMAIL', email: '' }) }),
    (error) => error instanceof HttpsError && error.code === 'invalid-argument',
  )
  await assert.rejects(
    sendProposal({ db, uid: UID, input: proposalInput() }),
    (error) => error instanceof HttpsError && error.code === 'permission-denied',
  )
})

test('closing requires a reason and can send a survey the client can answer once', async () => {
  const db = dbWith({ status: 'DISCOVERY', email: 'dana@example.com' })
  await assert.rejects(
    closeLead({
      db,
      uid: UID,
      input: { studioId: STUDIO, leadId: LEAD, lostReason: 'OTHER', lostNotes: '' },
    }),
    (error) => error.code === 'invalid-argument',
  )
  const closed = await closeLead({
    db,
    uid: UID,
    input: { studioId: STUDIO, leadId: LEAD, lostReason: 'CHOSE_COMPETITOR' },
  })
  assert.equal(closed.status, 'CLOSED_LOST')
  assert.equal(closed.closedFromStatus, 'DISCOVERY')

  const survey = await sendLostSurvey({
    db,
    uid: UID,
    input: { studioId: STUDIO, leadId: LEAD, appOrigin: ORIGIN },
  })
  assert.match(survey.surveyUrl, /\/s\//)
  const surveyToken = survey.surveyUrl.split('/s/')[1]
  const answered = await submitSurvey({ db, input: { token: surveyToken, reason: 'TOO_EXPENSIVE' } })
  assert.equal(answered.response, 'TOO_EXPENSIVE')
  const repeat = await submitSurvey({ db, input: { token: surveyToken, reason: 'OTHER' } })
  assert.equal(repeat.response, 'TOO_EXPENSIVE')
  assert.equal(db.read(LEAD_PATH).lostReason, 'CHOSE_COMPETITOR')
})

test('the daily sweep drafts a check-in before it closes a silent lead', async () => {
  const past = new Date('2026-11-01T00:00:00Z')
  const db = dbWith({
    status: 'NEW',
    automation: {
      checkInDueAt: past,
      noResponseDueAt: past,
      checkInMode: 'draft',
    },
  })
  const now = new Date('2026-11-16T07:00:00Z')
  await sweepDueLeads({ db, now })
  assert.equal(db.read(LEAD_PATH).status, 'NEW')
  assert.equal(db.read(LEAD_PATH).automation.checkInDraft, DEFAULT_PIPELINE_SETTINGS.checkInTemplate)
  assert.ok(db.read(LEAD_PATH).automation.checkInSentAt)

  await sweepDueLeads({ db, now })
  assert.equal(db.read(LEAD_PATH).status, 'CLOSED_LOST')
  assert.equal(db.read(LEAD_PATH).lostReason, 'NO_RESPONSE')
  assert.equal(db.read(LEAD_PATH).automation?.noResponseDueAt, undefined)
})

test('the follow-up task writes a draft only for the negotiation it was armed for', async () => {
  const db = dbWith({
    status: 'NEGOTIATION',
    statusEnteredAtMs: 100,
    name: 'Dana',
    proposal: { proposalUrl: 'http://localhost/p/abc' },
  })
  await applyNegotiationFollowUp({ db, studioId: STUDIO, leadId: LEAD, enteredAtMs: 100 })
  assert.match(db.read(LEAD_PATH).automation.negotiationFollowUpDraft, /Dana/)

  await applyNegotiationFollowUp({ db, studioId: STUDIO, leadId: LEAD, enteredAtMs: 100 })
  const draft = db.read(LEAD_PATH).automation.negotiationFollowUpDraft

  db.docs.set(LEAD_PATH, { ...db.read(LEAD_PATH), status: 'CONTRACT_SIGNED', statusEnteredAtMs: 200 })
  await applyNegotiationFollowUp({ db, studioId: STUDIO, leadId: LEAD, enteredAtMs: 200 })
  assert.equal(db.read(LEAD_PATH).automation.negotiationFollowUpDraft, draft)
})

test('inbound messages refresh the silence window and leave won leads alone', async () => {
  const db = createFakeFirestore({
    [`whatsappConnections/123`]: { studioId: STUDIO, status: 'ACTIVE' },
  })
  const event = {
    phoneNumberId: '123',
    messageId: 'wamid.1',
    from: '972501234567',
    profileName: 'Dana',
    messageBody: 'היי',
    text: 'היי',
    messageType: 'text',
    receivedAt: new Date('2026-11-16T10:00:00Z'),
  }
  await ingestIncomingMessage(db, event)
  const leadId = db.read(`studios/${STUDIO}/leads/${LEAD}`)
    ? LEAD
    : [...db.docs.keys()].find((path) => path.startsWith(`studios/${STUDIO}/leads/`) && !path.includes('/messages/'))
      .split('/').at(-1)
  const path = `studios/${STUDIO}/leads/${leadId}`
  const firstDue = db.read(path).automation.noResponseDueAt
  assert.ok(firstDue instanceof Date)

  await ingestIncomingMessage(db, {
    ...event,
    messageId: 'wamid.2',
    receivedAt: new Date('2026-11-18T10:00:00Z'),
  })
  assert.ok(db.read(path).automation.noResponseDueAt > firstDue)

  db.docs.set(path, { ...db.read(path), status: 'WON' })
  const wonDue = db.read(path).automation.noResponseDueAt
  await ingestIncomingMessage(db, {
    ...event,
    messageId: 'wamid.3',
    receivedAt: new Date('2026-11-20T10:00:00Z'),
  })
  assert.equal(db.read(path).automation.noResponseDueAt.getTime(), wonDue.getTime())
})

test('applyDueLead can close without a prior check-in when check-in is off', async () => {
  const past = new Date('2026-11-01T00:00:00Z')
  const db = dbWith({
    status: 'PROPOSAL_SENT',
    automation: { noResponseDueAt: past, checkInMode: 'off' },
  })
  await applyDueLead({
    db,
    studioId: STUDIO,
    leadId: LEAD,
    settings: { ...DEFAULT_PIPELINE_SETTINGS, checkInMode: 'off' },
    now: new Date('2026-11-20T00:00:00Z'),
  })
  assert.equal(db.read(LEAD_PATH).status, 'CLOSED_LOST')
  assert.equal(db.read(LEAD_PATH).lostReason, 'NO_RESPONSE')
})

function apply(lead, command, now) {
  const result = transition(lead, command, now)
  return {
    ...lead,
    ...result.patch,
    status: result.status,
    statusEnteredAtMs: result.enteredAtMs,
    statusHistory: result.statusHistory,
  }
}
