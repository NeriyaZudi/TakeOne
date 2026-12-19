import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore'
import { db } from './firebase'

export const EVENT_TYPES = [
  'Wedding',
  'Brit',
  'Bar Mitzvah',
  'Bat Mitzvah',
  'Other',
]

export const TIMES_OF_DAY = ['Evening', 'Noon']

export const VIDEO_DELIVERABLE_OPTIONS = [
  'Highlight Clip',
  'Teaser',
  'Full Movie',
]

const COLLECTION = 'packages'

function toMillis(timestamp) {
  if (!timestamp) return 0
  if (typeof timestamp.toMillis === 'function') return timestamp.toMillis()
  if (timestamp.seconds) return timestamp.seconds * 1000
  return 0
}

export async function getPackages(uid) {
  const packagesQuery = query(
    collection(db, COLLECTION),
    where('freelancerUid', '==', uid),
  )
  const snapshot = await getDocs(packagesQuery)
  const packages = snapshot.docs.map((packageDoc) => ({
    id: packageDoc.id,
    ...packageDoc.data(),
  }))

  packages.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
  return packages
}

export async function createPackage(data) {
  const ref = await addDoc(collection(db, COLLECTION), {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return ref.id
}

export async function updatePackage(id, data) {
  await updateDoc(doc(db, COLLECTION, id), {
    ...data,
    updatedAt: serverTimestamp(),
  })
}

export async function deletePackage(id) {
  await deleteDoc(doc(db, COLLECTION, id))
}
