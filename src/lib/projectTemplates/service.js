import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'
import { db } from '../firebase'
import { blankTemplate, normalizeTemplate, persistableTemplate } from './defaults'
import { applyTemplateToSnapshot, buildEventSnapshot, duplicateTemplate } from './snapshot'
import { blockingIssues } from './validation'

function toMillis(timestamp) {
  if (!timestamp) return 0
  if (typeof timestamp.toMillis === 'function') return timestamp.toMillis()
  if (timestamp.seconds) return timestamp.seconds * 1000
  return 0
}

function templatesCol(studioId) {
  return collection(db, 'studios', studioId, 'projectTemplates')
}

function snapshotsCol(studioId) {
  return collection(db, 'studios', studioId, 'eventSnapshots')
}

function fromTemplateDoc(id, data) {
  return normalizeTemplate({
    ...data,
    id,
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  })
}

export async function listProjectTemplates(studioId) {
  const snapshot = await getDocs(templatesCol(studioId))
  return snapshot.docs
    .map((item) => fromTemplateDoc(item.id, item.data()))
    .sort((left, right) => (right.updatedAtMs || 0) - (left.updatedAtMs || 0))
}

export async function getProjectTemplate(studioId, templateId) {
  const snapshot = await getDoc(doc(db, 'studios', studioId, 'projectTemplates', templateId))
  if (!snapshot.exists()) return null
  return fromTemplateDoc(snapshot.id, snapshot.data())
}

export async function createProjectTemplate(studioId, createdByUid) {
  const ref = doc(templatesCol(studioId))
  const draft = blankTemplate({ studioId, createdByUid })
  await setDoc(ref, {
    ...persistableTemplate(draft),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return ref.id
}

export async function saveProjectTemplate(studioId, template) {
  if (!template.id) throw new Error('Template id is required')
  const payload = persistableTemplate(template)
  await updateDoc(doc(db, 'studios', studioId, 'projectTemplates', template.id), {
    ...payload,
    updatedAt: serverTimestamp(),
  })
  return { ...normalizeTemplate(template), updatedAtMs: Date.now() }
}

export async function duplicateProjectTemplate(studioId, template, createdByUid) {
  const copy = duplicateTemplate(template)
  const ref = doc(templatesCol(studioId))
  await setDoc(ref, {
    ...persistableTemplate({ ...copy, studioId, createdByUid }),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return ref.id
}

export async function setProjectTemplateStatus(studioId, template, status) {
  if (status === 'active') {
    const issues = blockingIssues(template)
    if (issues.length) {
      const error = new Error('incomplete')
      error.issues = issues
      throw error
    }
  }
  const next = { ...template, status, revision: template.revision + 1 }
  await saveProjectTemplate(studioId, next)
  return next
}

export async function createEventSnapshot(studioId, template, meta) {
  if (template.status !== 'active') {
    throw new Error('אפשר ליצור אירוע רק מתבנית פעילה')
  }
  const payload = buildEventSnapshot(template, meta)
  const ref = await addDoc(snapshotsCol(studioId), {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return ref.id
}

export async function getEventSnapshot(studioId, snapshotId) {
  const snapshot = await getDoc(doc(db, 'studios', studioId, 'eventSnapshots', snapshotId))
  if (!snapshot.exists()) return null
  return {
    id: snapshot.id,
    ...snapshot.data(),
    createdAtMs: toMillis(snapshot.data().createdAt),
    updatedAtMs: toMillis(snapshot.data().updatedAt),
  }
}

export async function applyTemplateRevision(studioId, snapshot, template, byUid) {
  const next = applyTemplateToSnapshot(snapshot, template, { confirmed: true, byUid })
  await updateDoc(doc(db, 'studios', studioId, 'eventSnapshots', snapshot.id), {
    sourceRevision: next.sourceRevision,
    templateSnapshot: next.templateSnapshot,
    applyRevision: next.applyRevision,
    updatedAt: serverTimestamp(),
  })
  return next
}
