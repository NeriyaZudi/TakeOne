import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getFunctions } from 'firebase/functions'

const firebaseConfig = {
  apiKey: 'AIzaSyA5hvzKXlKPFPYKTRXhQ6BdIZrqbiq2RVA',
  authDomain: 'takeone-1a3ae.firebaseapp.com',
  projectId: 'takeone-1a3ae',
  storageBucket: 'takeone-1a3ae.firebasestorage.app',
  messagingSenderId: '998335600264',
  appId: '1:998335600264:web:fb7a562d4672f97ecf313d',
  measurementId: 'G-PRNEQDECN6',
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const db = getFirestore(app)
export const functions = getFunctions(app, 'europe-west1')
export default app
