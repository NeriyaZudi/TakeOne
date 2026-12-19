# WhatsApp Lead Ingestion

TakeOne receives inbound WhatsApp Cloud API messages on a studio's dedicated
business number, stores each message, and turns first contact from an unknown
number into a lead. Gemini then classifies the message and extracts event
details. Browser clients never see Meta credentials.

```text
Meta Cloud API ──POST──▶ whatsappWebhook (verify signature, route, store)
                              │  one transaction:
                              │   • skip if sender is in studios/{id}/contacts
                              │   • create lead with phone (status NEW)
                              │   • create leads/{leadId}/messages/{hash(wamid)}
                              ▼
                   Firestore onDocumentCreated
                              ▼
                 classifyWhatsAppMessage (Gemini on Vertex AI)
                              │  fills empty name/eventDate/eventType/notes,
                              │  NEW ⇄ FILTERED when the AI says "not a lead"
                              ▼
                           Leads page
```

## Why a dedicated number on the Cloud API

A number registered on the Cloud API stops working in the consumer WhatsApp
app, so this setup needs a business SIM that the photographer does not also use
as their personal WhatsApp.

Unofficial session gateways (Baileys, WPPConnect, Green-API and similar) are not
supported. They automate WhatsApp Web against Meta's terms, numbers using them
get banned, they need an always-on server that holds a full session to the
photographer's personal chats, and they cannot run on Cloud Functions.

If a photographer must keep using one number in the WhatsApp Business app on
their phone, Meta's supported path is Cloud API "coexistence" onboarding,
offered only through Embedded Signup. Settings exposes it as the "Keep using
the WhatsApp Business app" option.

## Onboarding

Everything happens in Settings → WhatsApp Business. Nothing runs from a
terminal, and no one needs a service account key or a token on their machine.
The callables run as the Functions runtime service account and read Meta
credentials from Secret Manager.

There are two ways to connect, and both write the same routing document.

1. **Connect with Facebook (studio self-serve).** A studio admin opens Meta's
   Embedded Signup popup, picks or creates a WABA and number, and verifies the
   number with Meta. `completeWhatsAppEmbeddedSignup` then:
   - exchanges the code for a business token using `META_APP_SECRET`;
   - lists the WABA's numbers with that token, so a browser cannot claim a
     number its Facebook user does not control;
   - subscribes the app to the WABA, and registers the number unless
     coexistence was chosen;
   - writes the routing document and discards the token. Lead ingestion only
     receives webhooks, so no per-studio token is stored. Outbound replies
     would need one, kept in Secret Manager.

   It is off until `WHATSAPP_EMBEDDED_SIGNUP_ENABLED=true`. Turn it on once
   the Meta app is a Tech Provider with advanced access to
   `whatsapp_business_management` and `whatsapp_business_messaging`. Before
   that, Embedded Signup only works for people with a role on the Meta app.

2. **Assign a platform number (TakeOne operators).** Numbers in TakeOne's own
   WABA (`META_PLATFORM_WABA_ID`) are TakeOne's to hand out, so only UIDs in
   `PLATFORM_OPERATOR_UIDS` see the picker. Studio admins cannot self-claim
   them, because registration is open and anyone can create a studio.
   `assignPlatformWhatsAppNumber` uses the `META_SYSTEM_USER_TOKEN` secret.

A number routes to exactly one studio. Both paths refuse a number that is
already connected to another studio.

| Callable | Who | Purpose |
| --- | --- | --- |
| `getWhatsAppOnboarding` | Studio admin | Embedded Signup config (public IDs) and, for operators, platform numbers |
| `completeWhatsAppEmbeddedSignup` | Studio admin | Finish Embedded Signup |
| `assignPlatformWhatsAppNumber` | Operator | Link a platform number to a studio |
| `setWhatsAppConnectionStatus` | Studio admin | Pause or resume |
| `disconnectWhatsAppNumber` | Studio admin | Remove the routing document; leads are kept |

New studios need no WhatsApp defaults: a studio without a routing document is
shown as "Not connected".

## Firestore schema

`whatsappConnections/{phoneNumberId}` routes a Meta phone number to one studio.
Only the onboarding callables write it. Studio admins can read it.

| Field | Notes |
| --- | --- |
| `studioId`, `wabaId` | Routing |
| `displayPhoneNumber`, `verifiedName` | Shown in Settings |
| `status` | `ACTIVE` or `DISCONNECTED` (paused) |
| `provider` | `META_CLOUD_API` |
| `onboarding` | `EMBEDDED_SIGNUP` or `PLATFORM` |
| `coexistence` | `true` when the number stays on the WhatsApp Business app |
| `connectedByUid` | Who connected it |

`studios/{studioId}/leads/{leadId}`: `leadId = sha256(studioId:phoneE164)`, so
each sender has exactly one lead per studio.

| Field | Notes |
| --- | --- |
| `phoneE164` | Always set at creation |
| `profileName` | WhatsApp profile name from Meta |
| `name`, `eventDate` (`YYYY-MM-DD`), `eventType`, `notes` | `null` until the AI extracts them; only empty fields are filled |
| `status` | `NEW`, `CONTACTED`, `WON`, `LOST`, `FILTERED` |
| `classification` | `{ status: PENDING/DONE/SKIPPED/FAILED, isLead, confidence, model, messageDocId, classifiedAt }` |
| `firstMessageBody`, `firstMessageAt`, `lastMessagePreview`, `lastMessageAt`, `messageCount` | |
| `source`, `channel` | `WHATSAPP`, `{ provider, phoneNumberId }` |

`studios/{studioId}/leads/{leadId}/messages/{sha256(wamid)}` holds one inbound
message: `messageId`, `direction`, `type`, `body`, `phoneNumberId`,
`receivedAt`, and `classification` (including the raw `extractedData`). Meta
message IDs are hashed because they can contain `/`. Because the ID is
deterministic, Meta's webhook retries are no-ops.

`studios/{studioId}/contacts/{phoneE164}` lists existing clients: `{ phoneE164,
name?, updatedAt }`. Studio admins manage it. Messages from these numbers are
dropped and not stored.

`eventType` is one of `wedding`, `engagement`, `henna`, `bar_mitzvah`,
`bat_mitzvah`, `brit`, `birthday`, `family`, `corporate`, `other`.

## Classification rules

Gemini returns one `intent`, and the server derives `isLead` from it:

| Intent | Pipeline |
| --- | --- |
| `NEW_ENQUIRY`, `EXISTING_CLIENT` | Lead, stays in `NEW` |
| `PERSONAL`, `DELIVERY`, `AUTOMATED` (OTP, bank, reminders), `VENDOR`, `JOB_SEEKER`, `SPAM`, `WRONG_NUMBER` | Moved to `FILTERED` |

The prompt tells the model to pick a customer intent when unsure, and an
unrecognised intent counts as a lead. The Filtered tab shows the reason, for
example "Filtered: Delivery". Model calls that hit `429` or `503` are retried
up to three times with backoff.

Before changing the prompt or model, run the labelled samples against the live
model:

```bash
cd functions
GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json node scripts/evalClassifier.mjs
```

- Only text messages are classified. Media messages create the lead with
  `classification.status = SKIPPED`.
- A positive verdict is sticky. Once any message is judged a lead, later
  messages like "thanks!" do not filter it.
- The AI only moves leads between `NEW` and `FILTERED`. It never changes a lead
  a person has marked `CONTACTED`, `WON`, or `LOST`. A person moves a filtered
  lead back to `NEW` to override the AI.
- If the model fails, the error code and message are recorded on the message
  and the lead stays `NEW`.

## Re-analyzing a conversation

Every lead card has a **Re-analyze** button (labelled **Retry AI** after a
failure). It calls `reanalyzeWhatsAppLead`, which sends the lead's text messages
to Gemini in one request, oldest first. That covers up to the latest 50
messages, trimmed from the oldest side to about 16,000 characters. The model
resolves corrections such as "the date is 10/12, not 1/12" and returns one
consolidated summary. That summary is merged differently from the per-message
trigger:

- A non-empty value replaces the saved one, so corrections take effect.
- An empty value never erases a saved detail.
- The verdict can move a lead between `NEW` and `FILTERED` in either
  direction, but never changes `CONTACTED`, `WON` or `LOST`.
- If the model fails, the lead is left untouched and the card shows the error.

The lead's `classification` then has `scope: CONVERSATION` and the number of
messages analyzed.

## Deleting leads

Any studio member can delete a lead from the Leads page. The client deletes
only the lead document. The `deleteWhatsAppLeadMessages` trigger then removes
its messages that were created before the deletion. A later message from the
same number starts a fresh lead.
- Model output is validated against a JSON schema at generation time, and
  sanitized again before it is written.

## Setup

1. Meta Business Manager:
   - Add the dedicated number to a WhatsApp Business Account and register it
     for the Cloud API.
   - Create a System User, assign it the app and the WABA with full control,
     and generate a permanent token with `whatsapp_business_management` and
     `whatsapp_business_messaging`.
   - Note the WABA ID and the Phone Number ID.

2. Secrets. `META_APP_SECRET` is still required, because the webhook verifies
   Meta's `X-Hub-Signature-256` with it.

   ```bash
   firebase functions:secrets:set WHATSAPP_VERIFY_TOKEN
   firebase functions:secrets:set META_APP_SECRET
   firebase functions:secrets:set META_SYSTEM_USER_TOKEN
   ```

   `META_SYSTEM_USER_TOKEN` is read only by the operator callables, to list
   and subscribe platform numbers. The Phone Number ID is not a secret; it
   lives in `whatsappConnections`.

   Onboarding parameters go in `functions/.env.takeone-1a3ae`; see
   `functions/.env.example`. They are all public identifiers:
   `META_APP_ID`, `META_PLATFORM_WABA_ID`, `PLATFORM_OPERATOR_UIDS`,
   `META_EMBEDDED_SIGNUP_CONFIG_ID` and `WHATSAPP_EMBEDDED_SIGNUP_ENABLED`.

3. Vertex AI: enable the Vertex AI API and give the Functions runtime service
   account `roles/aiplatform.user`. Optional `functions/.env` parameters:
   `GEMINI_MODEL` (default `gemini-3.5-flash`) and `VERTEX_AI_LOCATION`
   (default `global`). This project gets 404 for the Gemini 2.5 models, and
   for current models in `europe-west1`; they are served only from `global`,
   which does not guarantee EU-only processing. `gemini-3.1-flash-lite` is a
   cheaper, faster alternative that classified the test messages identically.
   When `firebase deploy` prompts for them, it shows
   the default in parentheses; press Enter or type the bare value. The answers
   are saved to `functions/.env.takeone-1a3ae`.

4. Deploy:

   ```bash
   firebase deploy --only functions,firestore:rules,firestore:indexes
   ```

   On the first deploy after this change, confirm deletion of the old
   `exchangeWhatsAppCode` and `disconnectWhatsApp` functions.

5. In Meta App Dashboard → WhatsApp → Configuration, set the Callback URL to
   `https://europe-west1-takeone-1a3ae.cloudfunctions.net/whatsappWebhook`, set
   the Verify Token to `WHATSAPP_VERIFY_TOKEN`, and subscribe to `messages`.

6. Connect numbers in the app (Settings → WhatsApp Business), as described in
   [Onboarding](#onboarding).

7. For Embedded Signup, add the app's domain under Meta App Dashboard →
   Facebook Login for Business → Allowed domains, then set
   `WHATSAPP_EMBEDDED_SIGNUP_ENABLED=true` and redeploy functions.

## Local validation

```bash
cd functions
npm test
npm run lint
```

A Vite development server cannot receive production Meta webhooks.
