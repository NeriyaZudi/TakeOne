# TakeOne

TakeOne is a video production CRM and marketplace for studios and freelance photographers. Studios and freelancers sign in to a shared workspace, track WhatsApp enquiries as leads, and move those leads through a sales pipeline from first contact to a signed proposal and confirmed payment.

The login screen uses the tagline **Video Production CRM & Marketplace**.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, React Router 7, Vite 8 |
| Styling | Tailwind CSS 4, Lucide icons, Inter |
| Backend | Firebase Authentication, Cloud Firestore, Cloud Functions (Node 22, region `europe-west1`) |
| Messaging | WhatsApp Cloud API webhook and Callable Functions |
| Classification | Gemini on Vertex AI (`@google/genai`) |
| Tests | Vitest, Testing Library (app); Node test runner (Cloud Functions) |

The web app lives in `src/`. Cloud Functions live in `functions/`. WhatsApp ingestion, classification, and onboarding are documented in [`docs/whatsapp-lead-ingestion.md`](docs/whatsapp-lead-ingestion.md).

Firebase is initialized in `src/lib/firebase.js` against the `takeone-1a3ae` project. Functions clients use the `europe-west1` region.

## Requirements

- Node.js (the Cloud Functions package requires Node 22)
- npm

## Install and run locally

```bash
npm install
npm run dev
```

Vite serves the app at `http://localhost:5173`. Unauthenticated visitors are sent to the login page.

To install Cloud Functions dependencies:

```bash
cd functions
npm install
```

The Vite dev server does not receive production Meta webhooks. WhatsApp ingestion, Gemini classification, and pipeline callables run as deployed Cloud Functions.

## Tests and build

App tests (Vitest):

```bash
npm test
```

Production build:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

Lint the app:

```bash
npm run lint
```

Cloud Functions tests and lint:

```bash
cd functions
npm test
npm run lint
```

## Main features

### Accounts and roles

- Sign in with email and password, or with Google.
- Reset a forgotten password from the login page.
- Create an account as a **Studio Admin** or a **Freelancer**. Registration creates a user profile, a studio, and a studio membership.
- Signed-in users can log out from the dashboard header.

### Workspace

After sign-in, the app shows a dashboard layout with role-aware navigation:

- **Overview** — a welcome page with a placeholder Active Projects metric and an empty recent-activity state.
- **Packages** — available to freelancers. Create, edit, and delete service packages with a name, price in ILS, event type, time of day, stills and video counts, drone and album options, and video deliverables (Highlight Clip, Teaser, Full Movie).
- **Leads** — available to studio admins and freelancers. Incoming WhatsApp enquiries for the active studio.
- **Projects** — booked events for the active studio (client, date, type, status), sorted by event date. Opening a won lead creates the project if needed, or reopens the existing one.
- **Team** — placeholder page marked coming soon.
- **Settings** — WhatsApp Business connection for studio admins.

### WhatsApp leads

A studio admin can connect a WhatsApp Business number in Settings:

- Connect with Facebook (Meta Embedded Signup), including an option to keep using the WhatsApp Business app on the same number.
- Platform operators can assign a number from TakeOne's WhatsApp Business account.
- Pause, resume, or disconnect a connected number. Disconnecting keeps existing leads.

Inbound messages from numbers that are not in the studio's saved contacts create a lead. Gemini classifies the first text message, extracts event details, and can move a lead between **New** and **Filtered**. Each lead card can re-analyze the conversation or retry a failed classification.

The Leads page has Open, Won, Lost, and Filtered views. Members can delete a lead. A later message from the same number starts a new lead.

### Sales pipeline

Open leads move through these stages:

1. **New** — call the contact, mark discovery, or filter the lead.
2. **Discovery** — send a proposal.
3. **Proposal sent** — start negotiation, or resend the proposal.
4. **Negotiation** — copy the signing link.
5. **Contract signed** — confirm that payment was received.
6. **Won** — open a project. Create-or-open is idempotent per lead and warns (without blocking) if another studio project already uses that event date.

A proposal can be sent over WhatsApp, email, or both. WhatsApp sharing produces a `wa.me` link. Email and survey delivery write a document to the Firestore `mail` collection. Clients open a public proposal page at `/p/:token` and can sign with their full name.

A lead can be marked lost with a reason. After a loss, a short survey can be prepared for WhatsApp, or emailed when the lead has an address. Clients answer that survey at `/s/:token`.

Scheduled and queued Cloud Functions handle negotiation follow-up drafts, no-response check-ins, and closing silent open leads. Default timing is a follow-up after 48 hours, a check-in after 3 days, and a close after 7 days, using studio pipeline settings when they are set.

## Project layout

```text
src/                 React app, pages, and client services
functions/           Cloud Functions for WhatsApp, leads, and automations
docs/                WhatsApp lead ingestion notes
firestore.rules      Firestore security rules
firestore.indexes.json
firebase.json        Firebase project configuration
```
