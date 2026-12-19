import { GoogleGenAI } from '@google/genai'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getFunctions } from 'firebase-admin/functions'
import { defineBoolean, defineSecret, defineString } from 'firebase-functions/params'
import { onDocumentCreated, onDocumentDeleted } from 'firebase-functions/v2/firestore'
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { onTaskDispatched } from 'firebase-functions/v2/tasks'
import { createGeminiClassifier } from './ai/classifyLead.js'
import {
  advanceToNegotiation as advanceToNegotiationAction,
  closeLead as closeLeadAction,
  confirmPayment as confirmPaymentAction,
  getProposal as getProposalAction,
  getSurvey as getSurveyAction,
  markDiscovery as markDiscoveryAction,
  markFiltered as markFilteredAction,
  restoreLead as restoreLeadAction,
  sendLostSurvey as sendLostSurveyAction,
  sendProposal as sendProposalAction,
  signContract as signContractAction,
  submitSurvey as submitSurveyAction,
} from './leads/actions.js'
import { applyNegotiationFollowUp, sweepDueLeads } from './leads/automations.js'
import {
  classifyStoredMessage,
  deleteLeadMessages,
  reanalyzeLead,
} from './whatsapp/classifyStoredMessage.js'
import { assertStudioMember, setConnectionStatus } from './whatsapp/connectionStatus.js'
import { isValidMetaSignature } from './whatsapp/crypto.js'
import { ingestIncomingMessage } from './whatsapp/ingestIncomingMessage.js'
import {
  assignPlatformNumber,
  completeEmbeddedSignup,
  createGraphClient,
  disconnectConnection,
  getOnboardingOptions,
  parseOperatorUids,
} from './whatsapp/onboarding.js'
import { parseWebhookPayload } from './whatsapp/parseWebhookPayload.js'
import { getVerificationChallenge } from './whatsapp/verifyWebhook.js'

initializeApp()

const REGION = 'europe-west1'
const verifyToken = defineSecret('WHATSAPP_VERIFY_TOKEN')
const appSecret = defineSecret('META_APP_SECRET')
const geminiModel = defineString('GEMINI_MODEL', { default: 'gemini-3.5-flash' })
const vertexLocation = defineString('VERTEX_AI_LOCATION', { default: 'global' })
const systemUserToken = defineSecret('META_SYSTEM_USER_TOKEN')
const graphVersion = defineString('META_GRAPH_API_VERSION', { default: 'v23.0' })
const metaAppId = defineString('META_APP_ID', { default: '' })
const embeddedSignupConfigId = defineString('META_EMBEDDED_SIGNUP_CONFIG_ID', { default: '' })
const embeddedSignupEnabled = defineBoolean('WHATSAPP_EMBEDDED_SIGNUP_ENABLED', { default: false })
const platformWabaId = defineString('META_PLATFORM_WABA_ID', { default: '' })
// Firebase Auth UIDs, comma separated. UIDs rather than emails because an
// unverified email can be registered by anyone.
const operatorUids = defineString('PLATFORM_OPERATOR_UIDS', { default: '' })
const publicAppUrl = defineString('PUBLIC_APP_URL', { default: '' })

let genAI
function classifier() {
  const location = vertexLocation.value()
  const model = geminiModel.value()
  // The location becomes part of the Vertex hostname, so a stray character
  // otherwise surfaces only as an opaque "fetch failed".
  if (!/^[a-z0-9-]+$/.test(location) || !/^[\w.-]+$/.test(model)) {
    const error = new Error(
      `Invalid GEMINI_MODEL "${model}" or VERTEX_AI_LOCATION "${location}"`,
    )
    error.code = 'ai/invalid-config'
    return async () => { throw error }
  }
  // Vertex AI authenticates with the function's service account; no API key.
  genAI ??= new GoogleGenAI({
    vertexai: true,
    project: process.env.GCLOUD_PROJECT,
    location,
  })
  return createGeminiClassifier({ ai: genAI, model })
}

function requireUser(request) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in is required.')
  }
  return request.auth.uid
}

function verifyWebhook(req, res) {
  const challenge = getVerificationChallenge(req.query, verifyToken.value())
  if (challenge) {
    res.status(200).send(challenge)
    return true
  }

  res.sendStatus(403)
  return false
}

export const whatsappWebhook = onRequest(
  {
    region: REGION,
    secrets: [verifyToken, appSecret],
  },
  async (req, res) => {
    if (req.method === 'GET') {
      verifyWebhook(req, res)
      return
    }

    if (req.method !== 'POST') {
      res.set('Allow', 'GET, POST').sendStatus(405)
      return
    }

    if (
      !isValidMetaSignature(
        req.rawBody,
        req.get('X-Hub-Signature-256'),
        appSecret.value(),
      )
    ) {
      console.warn('Rejected WhatsApp webhook with invalid signature')
      res.sendStatus(401)
      return
    }

    const events = parseWebhookPayload(req.body)
    try {
      await Promise.all(events.map((event) => ingestIncomingMessage(getFirestore(), event)))
      res.sendStatus(200)
    } catch (error) {
      console.error('WhatsApp webhook ingestion failed', error)
      res.sendStatus(500)
    }
  },
)

// Classification runs after the webhook has answered Meta, so a slow or
// failing model never delays the acknowledgement or triggers Meta retries.
export const classifyWhatsAppMessage = onDocumentCreated(
  {
    region: REGION,
    document: 'studios/{studioId}/leads/{leadId}/messages/{messageDocId}',
    timeoutSeconds: 60,
    maxInstances: 10,
  },
  async (event) => classifyStoredMessage({
    db: getFirestore(),
    studioId: event.params.studioId,
    leadId: event.params.leadId,
    messageDocId: event.params.messageDocId,
    classify: classifier(),
    model: geminiModel.value(),
  }),
)

export const reanalyzeWhatsAppLead = onCall(
  {
    region: REGION,
    invoker: 'public',
    timeoutSeconds: 120,
  },
  async (request) => {
    const uid = requireUser(request)
    const { studioId, leadId } = request.data || {}
    if (typeof leadId !== 'string' || !/^[0-9a-f]{64}$/.test(leadId)) {
      throw new HttpsError('invalid-argument', 'A lead is required.')
    }
    await assertStudioMember(getFirestore(), studioId, uid)
    return reanalyzeLead({
      db: getFirestore(),
      studioId,
      leadId,
      classify: classifier(),
      model: geminiModel.value(),
    })
  },
)

// Clients delete only the lead document; its messages are removed here so the
// rules never have to allow client deletes on message history.
export const deleteWhatsAppLeadMessages = onDocumentDeleted(
  {
    region: REGION,
    document: 'studios/{studioId}/leads/{leadId}',
  },
  async (event) => deleteLeadMessages({
    db: getFirestore(),
    studioId: event.params.studioId,
    leadId: event.params.leadId,
    deletedAt: new Date(event.time),
  }),
)

export const setWhatsAppConnectionStatus = onCall(
  {
    region: REGION,
    invoker: 'public',
  },
  async (request) => setConnectionStatus({
    db: getFirestore(),
    uid: requireUser(request),
    input: request.data,
  }),
)

function graph() {
  return createGraphClient({ version: graphVersion.value() })
}

function embeddedSignupConfig() {
  const appId = metaAppId.value()
  const configId = embeddedSignupConfigId.value()
  return {
    enabled: embeddedSignupEnabled.value() && Boolean(appId && configId),
    appId,
    configId,
    graphVersion: graphVersion.value(),
  }
}

function platformConfig() {
  return { wabaId: platformWabaId.value(), token: systemUserToken.value() }
}

function isOperator(uid) {
  return parseOperatorUids(operatorUids.value()).has(uid)
}

export const getWhatsAppOnboarding = onCall(
  {
    region: REGION,
    invoker: 'public',
    secrets: [systemUserToken],
  },
  async (request) => {
    const uid = requireUser(request)
    return getOnboardingOptions({
      db: getFirestore(),
      uid,
      input: request.data,
      isOperator: isOperator(uid),
      graph: graph(),
      platform: platformConfig(),
      embeddedSignup: embeddedSignupConfig(),
    })
  },
)

export const assignPlatformWhatsAppNumber = onCall(
  {
    region: REGION,
    invoker: 'public',
    secrets: [systemUserToken],
  },
  async (request) => {
    const uid = requireUser(request)
    return assignPlatformNumber({
      db: getFirestore(),
      uid,
      input: request.data,
      isOperator: isOperator(uid),
      graph: graph(),
      platform: platformConfig(),
    })
  },
)

export const completeWhatsAppEmbeddedSignup = onCall(
  {
    region: REGION,
    invoker: 'public',
    secrets: [appSecret],
    timeoutSeconds: 60,
  },
  async (request) => completeEmbeddedSignup({
    db: getFirestore(),
    uid: requireUser(request),
    input: request.data,
    graph: graph(),
    embeddedSignup: embeddedSignupConfig(),
    appSecret: appSecret.value(),
  }),
)

export const disconnectWhatsAppNumber = onCall(
  {
    region: REGION,
    invoker: 'public',
  },
  async (request) => disconnectConnection({
    db: getFirestore(),
    uid: requireUser(request),
    input: request.data,
  }),
)

function enqueueNegotiationFollowUp(payload, scheduleTime) {
  const queue = getFunctions().taskQueue(`locations/${REGION}/functions/negotiationFollowUp`)
  return queue.enqueue(payload, {
    scheduleTime,
    id: `neg-${payload.leadId}-${payload.enteredAtMs}`.slice(0, 500),
  })
}

export const markDiscovery = onCall(
  { region: REGION, invoker: 'public' },
  async (request) => markDiscoveryAction({
    db: getFirestore(),
    uid: requireUser(request),
    input: request.data,
  }),
)

export const sendLeadProposal = onCall(
  { region: REGION, invoker: 'public' },
  async (request) => sendProposalAction({
    db: getFirestore(),
    uid: requireUser(request),
    input: request.data,
    fallbackOrigin: publicAppUrl.value(),
  }),
)

export const advanceLeadToNegotiation = onCall(
  { region: REGION, invoker: 'public' },
  async (request) => advanceToNegotiationAction({
    db: getFirestore(),
    uid: requireUser(request),
    input: request.data,
    enqueueFollowUp: enqueueNegotiationFollowUp,
  }),
)

export const confirmLeadPayment = onCall(
  { region: REGION, invoker: 'public' },
  async (request) => confirmPaymentAction({
    db: getFirestore(),
    uid: requireUser(request),
    input: request.data,
  }),
)

export const closeLead = onCall(
  { region: REGION, invoker: 'public' },
  async (request) => closeLeadAction({
    db: getFirestore(),
    uid: requireUser(request),
    input: request.data,
    source: 'USER',
  }),
)

export const restoreLead = onCall(
  { region: REGION, invoker: 'public' },
  async (request) => restoreLeadAction({
    db: getFirestore(),
    uid: requireUser(request),
    input: request.data,
  }),
)

export const markLeadFiltered = onCall(
  { region: REGION, invoker: 'public' },
  async (request) => markFilteredAction({
    db: getFirestore(),
    uid: requireUser(request),
    input: request.data,
  }),
)

export const sendLostSurvey = onCall(
  { region: REGION, invoker: 'public' },
  async (request) => sendLostSurveyAction({
    db: getFirestore(),
    uid: requireUser(request),
    input: request.data,
    fallbackOrigin: publicAppUrl.value(),
  }),
)

export const getProposalByToken = onCall(
  { region: REGION, invoker: 'public' },
  async (request) => getProposalAction({ db: getFirestore(), input: request.data }),
)

export const signContract = onCall(
  { region: REGION, invoker: 'public' },
  async (request) => signContractAction({ db: getFirestore(), input: request.data }),
)

export const getLostSurvey = onCall(
  { region: REGION, invoker: 'public' },
  async (request) => getSurveyAction({ db: getFirestore(), input: request.data }),
)

export const submitLostSurvey = onCall(
  { region: REGION, invoker: 'public' },
  async (request) => submitSurveyAction({ db: getFirestore(), input: request.data }),
)

export const negotiationFollowUp = onTaskDispatched(
  {
    region: REGION,
    retryConfig: { maxAttempts: 5, minBackoffSeconds: 30 },
    rateLimits: { maxConcurrentDispatches: 5 },
  },
  async (request) => applyNegotiationFollowUp({ db: getFirestore(), ...request.data }),
)

export const sweepLeadAutomations = onSchedule(
  {
    region: REGION,
    schedule: 'every day 07:00',
    timeZone: 'Asia/Jerusalem',
    timeoutSeconds: 300,
    maxInstances: 1,
  },
  async () => {
    await sweepDueLeads({ db: getFirestore(), now: new Date() })
  },
)
