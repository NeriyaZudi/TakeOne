import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import { ONBOARDING_ROLES } from '../lib/roles'

const AuthContext = createContext(null)

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

function appError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function toCurrentUser(firebaseUser, data = {}) {
  const roles = Array.isArray(data.roles)
    ? data.roles
    : typeof data.role === 'string' && data.role
      ? [data.role]
      : []

  return {
    uid: firebaseUser.uid,
    email: data.email || firebaseUser.email,
    ...data,
    roles,
  }
}

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null)
  const [activeStudioId, setActiveStudioId] = useState(null)
  const [loading, setLoading] = useState(true)
  // While register() or a first-time Google sign-in is writing users/{uid},
  // the auth listener must not treat the missing profile as a failed session.
  const provisioningRef = useRef(false)

  const loadProfile = useCallback(async (firebaseUser) => {
    const snap = await getDoc(doc(db, 'users', firebaseUser.uid))
    if (auth.currentUser?.uid !== firebaseUser.uid) return null
    if (!snap.exists()) return null
    return toCurrentUser(firebaseUser, snap.data())
  }, [])

  const loadActiveStudio = useCallback(async (profile) => {
    const studioId = profile?.defaultStudioId
    if (!studioId) return null
    const membership = await getDoc(
      doc(db, 'studios', studioId, 'members', profile.uid),
    )
    return membership.exists() ? studioId : null
  }, [])

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setCurrentUser(null)
        setActiveStudioId(null)
        setLoading(false)
        return
      }

      if (provisioningRef.current) return

      try {
        const profile = await loadProfile(firebaseUser)
        if (auth.currentUser?.uid !== firebaseUser.uid) return
        if (!profile) {
          console.error('No users/%s profile document found', firebaseUser.uid)
          await signOut(auth)
          return
        }
        setCurrentUser(profile)
        setActiveStudioId(await loadActiveStudio(profile))
      } catch (error) {
        console.error('Failed to load user profile:', error)
        if (auth.currentUser?.uid === firebaseUser.uid) await signOut(auth)
      } finally {
        setLoading(false)
      }
    })

    return unsubscribe
  }, [loadActiveStudio, loadProfile])

  const login = useCallback(async (email, password) => {
    const credential = await signInWithEmailAndPassword(auth, email, password)
    try {
      const profile = await loadProfile(credential.user)
      if (!profile) {
        await signOut(auth)
        throw appError('app/profile-missing', 'Profile missing')
      }
      setCurrentUser(profile)
      setActiveStudioId(await loadActiveStudio(profile))
      return credential.user
    } catch (error) {
      if (auth.currentUser?.uid === credential.user.uid) await signOut(auth)
      throw error
    }
  }, [loadActiveStudio, loadProfile])

  const createProfileAndStudio = useCallback(
    async (firebaseUser, profile) => {
      const studioRef = doc(collection(db, 'studios'))
      const userRef = doc(db, 'users', firebaseUser.uid)
      const memberRef = doc(
        db,
        'studios',
        studioRef.id,
        'members',
        firebaseUser.uid,
      )
      const batch = writeBatch(db)
      const profileWithStudio = {
        ...profile,
        defaultStudioId: studioRef.id,
      }

      batch.set(userRef, profileWithStudio)
      batch.set(studioRef, {
        name: `${profile.fullName}'s Studio`,
        createdByUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      batch.set(memberRef, {
        uid: firebaseUser.uid,
        roles: profile.roles,
        createdAt: serverTimestamp(),
      })
      await batch.commit()
      return profileWithStudio
    },
    [],
  )

  const register = useCallback(async (email, password, fullName, initialRole) => {
    const name = fullName?.trim()
    if (!name) throw appError('app/missing-name', 'Full name is required')
    if (!ONBOARDING_ROLES.includes(initialRole)) {
      throw appError('app/invalid-role', `Invalid role: ${initialRole}`)
    }

    provisioningRef.current = true
    try {
      const credential = await createUserWithEmailAndPassword(auth, email, password)
      const profile = {
        email: credential.user.email,
        fullName: name.slice(0, 100),
        roles: [initialRole],
        createdAt: serverTimestamp(),
      }

      try {
        const profileWithStudio = await createProfileAndStudio(
          credential.user,
          profile,
        )
        setCurrentUser(toCurrentUser(credential.user, profileWithStudio))
        setActiveStudioId(profileWithStudio.defaultStudioId)
      } catch (error) {
        console.error('Failed to create users/%s profile:', credential.user.uid, error)
        try {
          await credential.user.delete()
        } catch (deleteError) {
          console.error('Failed to roll back Auth user:', deleteError)
          await signOut(auth)
        }
        throw appError('app/profile-create-failed', 'Profile creation failed')
      }

      return credential.user
    } finally {
      provisioningRef.current = false
    }
  }, [createProfileAndStudio])

  const loginWithGoogle = useCallback(async ({ fullName, initialRole = 'FREELANCER' } = {}) => {
    if (!ONBOARDING_ROLES.includes(initialRole)) {
      throw appError('app/invalid-role', `Invalid role: ${initialRole}`)
    }

    provisioningRef.current = true
    try {
      const credential = await signInWithPopup(auth, new GoogleAuthProvider())
      const user = credential.user
      const existing = await loadProfile(user)

      if (existing) {
        setCurrentUser(existing)
        setActiveStudioId(await loadActiveStudio(existing))
        return user
      }

      const email = user.email
      if (!email) {
        await signOut(auth)
        throw appError('app/missing-email', 'Google account has no email')
      }

      const name = (
        fullName?.trim() ||
        user.displayName?.trim() ||
        email.split('@')[0] ||
        'User'
      ).slice(0, 100)

      const profile = {
        email,
        fullName: name,
        roles: [initialRole],
        createdAt: serverTimestamp(),
      }

      try {
        const profileWithStudio = await createProfileAndStudio(user, profile)
        setCurrentUser(toCurrentUser(user, profileWithStudio))
        setActiveStudioId(profileWithStudio.defaultStudioId)
      } catch (error) {
        console.error('Failed to create users/%s profile:', user.uid, error)
        await signOut(auth)
        throw appError('app/profile-create-failed', 'Profile creation failed')
      }

      return user
    } finally {
      provisioningRef.current = false
    }
  }, [createProfileAndStudio, loadActiveStudio, loadProfile])

  const resetPassword = useCallback(async (email) => {
    await sendPasswordResetEmail(auth, email)
  }, [])

  const logout = useCallback(async () => {
    await signOut(auth)
  }, [])

  const value = useMemo(
    () => ({
      currentUser,
      activeStudioId,
      loading,
      login,
      register,
      loginWithGoogle,
      resetPassword,
      logout,
    }),
    [
      currentUser,
      activeStudioId,
      loading,
      login,
      register,
      loginWithGoogle,
      resetPassword,
      logout,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
