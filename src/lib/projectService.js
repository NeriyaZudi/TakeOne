import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore'
import { db } from './firebase'

export const PROJECT_STATUS = {
  BOOKED: 'booked',
}

export const PROJECT_STATUS_LABELS = {
  booked: 'Booked',
  ACTIVE: 'Booked',
}

function toMillis(timestamp) {
  if (!timestamp) return 0
  if (typeof timestamp.toMillis === 'function') return timestamp.toMillis()
  if (timestamp.seconds) return timestamp.seconds * 1000
  return 0
}

export function projectStatusLabel(status) {
  if (!status) return PROJECT_STATUS_LABELS.booked
  return PROJECT_STATUS_LABELS[status] || status
}

export function formatProjectEventDate(isoDate) {
  if (!isoDate) return 'Date TBD'
  const [year, month, day] = String(isoDate).split('-').map(Number)
  if (!year || !month || !day) return String(isoDate)
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(year, month - 1, day),
  )
}

export function dateConflictMessage(eventDate) {
  if (!eventDate) return 'Another project is already booked on this event date.'
  return `Another project is already booked on ${formatProjectEventDate(eventDate)}.`
}

export function normalizeProject(id, data = {}) {
  const clientName = data.clientName || data.name || ''
  const status = data.status === 'ACTIVE' || !data.status
    ? PROJECT_STATUS.BOOKED
    : data.status
  return {
    id,
    leadId: data.leadId || null,
    clientName,
    name: data.name || clientName,
    phoneE164: data.phoneE164 || null,
    eventDate: data.eventDate || null,
    eventType: data.eventType || null,
    packageId: data.packageId || null,
    packageName: data.packageName || null,
    status,
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || null,
  }
}

export function sortProjectsByEventDate(projects) {
  return [...projects].sort((a, b) => {
    if (a.eventDate && b.eventDate && a.eventDate !== b.eventDate) {
      return a.eventDate.localeCompare(b.eventDate)
    }
    if (a.eventDate && !b.eventDate) return -1
    if (!a.eventDate && b.eventDate) return 1
    return toMillis(a.createdAt) - toMillis(b.createdAt)
  })
}

export function findDateConflicts(projects, eventDate, { excludeId, excludeLeadId } = {}) {
  if (!eventDate) return []
  return projects.filter((project) => (
    project.eventDate === eventDate
    && project.id !== excludeId
    && project.leadId !== excludeLeadId
  ))
}

export function hasDateConflict(projects, eventDate, options) {
  return findDateConflicts(projects, eventDate, options).length > 0
}

export function buildProjectFromLead(lead) {
  const clientName = lead?.name || lead?.profileName || lead?.phoneE164 || 'Unknown client'
  return {
    leadId: lead.id,
    clientName,
    name: clientName,
    phoneE164: lead.phoneE164 || null,
    eventDate: lead.proposal?.eventDate || lead.eventDate || null,
    eventType: lead.proposal?.eventType || lead.eventType || null,
    packageId: lead.proposal?.packageId || null,
    packageName: lead.proposal?.packageName || null,
    status: PROJECT_STATUS.BOOKED,
  }
}

function projectsCollection(studioId) {
  return collection(db, 'studios', studioId, 'projects')
}

export async function getProjects(studioId) {
  if (!studioId) return []
  const snapshot = await getDocs(projectsCollection(studioId))
  return sortProjectsByEventDate(
    snapshot.docs.map((projectDoc) => normalizeProject(projectDoc.id, projectDoc.data())),
  )
}

export async function getProject(studioId, projectId) {
  if (!studioId || !projectId) return null
  const snap = await getDoc(doc(db, 'studios', studioId, 'projects', projectId))
  if (!snap.exists()) return null
  return normalizeProject(snap.id, snap.data())
}

async function findProjectByLeadId(studioId, leadId) {
  const snapshot = await getDocs(
    query(projectsCollection(studioId), where('leadId', '==', leadId)),
  )
  if (snapshot.empty) return null
  return normalizeProject(snapshot.docs[0].id, snapshot.docs[0].data())
}

export async function createOrOpenProjectFromLead(studioId, lead) {
  if (!studioId) {
    throw new Error('A studio is required to open a project.')
  }
  if (!lead?.id) {
    throw new Error('A lead is required to open a project.')
  }

  const existing = (lead.projectId && await getProject(studioId, lead.projectId))
    || await findProjectByLeadId(studioId, lead.id)

  const projects = await getProjects(studioId)

  if (existing) {
    return {
      project: existing,
      created: false,
      dateConflict: hasDateConflict(projects, existing.eventDate, {
        excludeId: existing.id,
        excludeLeadId: existing.leadId,
      }),
    }
  }

  const payload = buildProjectFromLead(lead)
  const dateConflict = hasDateConflict(projects, payload.eventDate, {
    excludeLeadId: lead.id,
  })
  const ref = await addDoc(projectsCollection(studioId), {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  return {
    project: normalizeProject(ref.id, payload),
    created: true,
    dateConflict,
  }
}
