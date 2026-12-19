// Rewrites legacy lead statuses. CONTACTED becomes DISCOVERY. LOST becomes
// CLOSED_LOST, with lostReason OTHER when none was stored.
//
// Dry run: node scripts/migrateLeadStatuses.mjs --dry-run
// Apply:   node scripts/migrateLeadStatuses.mjs
// Credentials come from Application Default Credentials.
import { applicationDefault, initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { migrationUpdate } from '../src/leads/pipeline.js'

const dryRun = process.argv.includes('--dry-run')
initializeApp({ credential: applicationDefault() })
const db = getFirestore()

const studios = await db.collection('studios').get()
let updated = 0
for (const studio of studios.docs) {
  for (const status of ['CONTACTED', 'LOST']) {
    const leads = await studio.ref.collection('leads').where('status', '==', status).get()
    for (const lead of leads.docs) {
      const patch = migrationUpdate(lead.data())
      if (!patch) continue
      const from = lead.data().status
      console.log(`${dryRun ? 'would update' : 'update'} ${lead.ref.path} ${from} -> ${patch.status}`)
      if (!dryRun) {
        await lead.ref.update({
          ...patch,
          updatedAt: FieldValue.serverTimestamp(),
          statusHistory: FieldValue.arrayUnion({
            status: patch.status,
            at: Date.now(),
            source: 'MIGRATION',
            byUid: null,
            note: `migrated from ${from}`,
          }),
        })
      }
      updated += 1
    }
  }
}

console.log(`${dryRun ? 'would update' : 'updated'} ${updated} lead${updated === 1 ? '' : 's'}`)
