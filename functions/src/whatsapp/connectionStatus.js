import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'

const META_ID = /^[0-9]{5,30}$/
const STATUSES = ['ACTIVE', 'DISCONNECTED']

async function studioRoles(db, studioId, uid) {
  if (typeof studioId !== 'string' || !studioId || studioId.length > 128) {
    throw new HttpsError('invalid-argument', 'A studio is required.')
  }
  const member = await db
    .collection('studios')
    .doc(studioId)
    .collection('members')
    .doc(uid)
    .get()
  return member.exists ? member.data()?.roles || [] : null
}

export async function assertStudioMember(db, studioId, uid) {
  if (!(await studioRoles(db, studioId, uid))) {
    throw new HttpsError('permission-denied', 'You are not a member of this studio.')
  }
}

export async function assertStudioAdmin(db, studioId, uid) {
  const roles = await studioRoles(db, studioId, uid)
  if (!roles?.includes('STUDIO_ADMIN')) {
    throw new HttpsError('permission-denied', 'Only a studio admin can manage WhatsApp.')
  }
}

/**
 * Pauses or resumes lead capture for a connected number. Numbers are mapped to
 * studios only by the onboarding functions, never from the browser.
 */
export async function setConnectionStatus({ db, uid, input = {} }) {
  const studioId = typeof input.studioId === 'string' ? input.studioId.trim() : ''
  const phoneNumberId = typeof input.phoneNumberId === 'string' ? input.phoneNumberId.trim() : ''
  if (!studioId || studioId.length > 128) {
    throw new HttpsError('invalid-argument', 'A studio is required.')
  }
  if (!META_ID.test(phoneNumberId)) {
    throw new HttpsError('invalid-argument', 'A WhatsApp phone number is required.')
  }
  if (!STATUSES.includes(input.status)) {
    throw new HttpsError('invalid-argument', 'Status must be ACTIVE or DISCONNECTED.')
  }

  await assertStudioAdmin(db, studioId, uid)
  const connectionRef = db.collection('whatsappConnections').doc(phoneNumberId)
  const existing = await connectionRef.get()
  if (!existing.exists || existing.data().studioId !== studioId) {
    throw new HttpsError('not-found', 'No WhatsApp connection was found for this studio.')
  }

  await connectionRef.set(
    { status: input.status, updatedAt: FieldValue.serverTimestamp() },
    { merge: true },
  )
  const data = existing.data()
  return {
    phoneNumberId,
    studioId,
    wabaId: data.wabaId || null,
    displayPhoneNumber: data.displayPhoneNumber || null,
    verifiedName: data.verifiedName || null,
    status: input.status,
  }
}
