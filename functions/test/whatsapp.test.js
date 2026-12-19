import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import { isValidMetaSignature } from '../src/whatsapp/crypto.js'
import { normalizeWhatsAppPhone } from '../src/whatsapp/normalizePhone.js'
import { parseWebhookPayload } from '../src/whatsapp/parseWebhookPayload.js'
import { getVerificationChallenge } from '../src/whatsapp/verifyWebhook.js'

test('returns a challenge only for a valid Meta verification request', () => {
  assert.equal(
    getVerificationChallenge(
      {
        'hub.mode': 'subscribe',
        'hub.verify_token': 'verify-token',
        'hub.challenge': 'challenge',
      },
      'verify-token',
    ),
    'challenge',
  )
  assert.equal(
    getVerificationChallenge({ 'hub.mode': 'subscribe' }, 'verify-token'),
    null,
  )
})

test('validates Meta SHA-256 signatures', () => {
  const rawBody = Buffer.from('{"object":"whatsapp_business_account"}')
  const secret = 'app-secret'
  const signature = `sha256=${createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex')}`

  assert.equal(isValidMetaSignature(rawBody, signature, secret), true)
  assert.equal(isValidMetaSignature(rawBody, signature, 'wrong-secret'), false)
})

test('normalizes only valid international WhatsApp senders', () => {
  assert.equal(normalizeWhatsAppPhone('972501234567'), '+972501234567')
  assert.equal(normalizeWhatsAppPhone('+1 (415) 555-2671'), '+14155552671')
  assert.equal(normalizeWhatsAppPhone('000'), null)
})

test('extracts only inbound messages from Meta webhook payloads', () => {
  const events = parseWebhookPayload({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { phone_number_id: 'phone-number-id' },
              contacts: [{ wa_id: '972501234567', profile: { name: 'Avi' } }],
              messages: [
                {
                  id: 'wamid.abc',
                  from: '972501234567',
                  timestamp: '1735689600',
                  type: 'text',
                  text: { body: 'Hello' },
                },
              ],
              statuses: [{ id: 'ignored' }],
            },
          },
        ],
      },
    ],
  })

  assert.deepEqual(events[0].phoneNumberId, 'phone-number-id')
  assert.deepEqual(events[0].profileName, 'Avi')
  assert.deepEqual(events[0].messageBody, 'Hello')
  assert.deepEqual(events[0].text, 'Hello')
  assert.equal(events.length, 1)
})
