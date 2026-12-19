import { httpsCallable } from 'firebase/functions'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { db, functions } from './firebase'

const setWhatsAppConnectionStatus = httpsCallable(functions, 'setWhatsAppConnectionStatus')
const getWhatsAppOnboardingCallable = httpsCallable(functions, 'getWhatsAppOnboarding')
const assignPlatformWhatsAppNumber = httpsCallable(functions, 'assignPlatformWhatsAppNumber')
const completeWhatsAppEmbeddedSignup = httpsCallable(functions, 'completeWhatsAppEmbeddedSignup')
const disconnectWhatsAppNumber = httpsCallable(functions, 'disconnectWhatsAppNumber')

export async function getWhatsAppConnections(studioId) {
  const snapshot = await getDocs(
    query(collection(db, 'whatsappConnections'), where('studioId', '==', studioId)),
  )
  return snapshot.docs.map((connection) => ({
    id: connection.id,
    phoneNumberId: connection.id,
    displayPhoneNumber: connection.data().displayPhoneNumber || null,
    verifiedName: connection.data().verifiedName || null,
    status: connection.data().status || 'DISCONNECTED',
    wabaId: connection.data().wabaId,
  }))
}

export async function getWhatsAppOnboarding(studioId) {
  return (await getWhatsAppOnboardingCallable({ studioId })).data
}

export function setWhatsAppConnectionActive({ studioId, phoneNumberId, active }) {
  return setWhatsAppConnectionStatus({
    studioId,
    phoneNumberId,
    status: active ? 'ACTIVE' : 'DISCONNECTED',
  })
}

export async function assignPlatformNumber({ studioId, phoneNumberId }) {
  return (await assignPlatformWhatsAppNumber({ studioId, phoneNumberId })).data
}

export async function completeEmbeddedSignup({ studioId, code, wabaId, phoneNumberId, coexistence }) {
  return (await completeWhatsAppEmbeddedSignup({ studioId, code, wabaId, phoneNumberId, coexistence })).data
}

export function disconnectWhatsApp({ studioId, phoneNumberId }) {
  return disconnectWhatsAppNumber({ studioId, phoneNumberId })
}

export function whatsAppErrorMessage(error) {
  if (error?.code === 'functions/permission-denied') {
    return error.message || 'Only a studio admin can manage WhatsApp.'
  }
  if (error?.code === 'functions/unauthenticated') {
    return 'Your session has ended. Please sign in again.'
  }
  if (error?.code?.startsWith('functions/')) {
    return error.message || 'Could not update the WhatsApp connection.'
  }
  return error?.message || 'Could not update the WhatsApp connection.'
}
