import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'
import { auth, db, isFirebaseConfigured } from '../services/firebase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [firebaseUser, setFirebaseUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoading(false)
      return undefined
    }

    let unsubscribeProfile
    let currentUid

    const unsubscribeAuth = onAuthStateChanged(
      auth,
      async (user) => {
        setFirebaseUser(user)
        setAuthError('')
        unsubscribeProfile?.()
        unsubscribeProfile = undefined

        if (!user) {
          currentUid = undefined
          setProfile(null)
          setLoading(false)
          return
        }

        currentUid = user.uid
        setProfile(null)
        setLoading(true)
        const userRef = doc(db, 'users', user.uid)

        try {
          const snapshot = await getDoc(userRef)
          if (currentUid !== user.uid) return

          if (!snapshot.exists()) {
            const requestedRole = sessionStorage.getItem('attendly-login-role')
            if (!['STUDENT', 'TEACHER'].includes(requestedRole)) {
              setAuthError('Admin accounts must be provisioned by the system administrator.')
              setLoading(false)
              return
            }
            await setDoc(userRef, {
              uid: user.uid,
              name: user.displayName || '',
              email: user.email || '',
              photoURL: user.photoURL || '',
              role: requestedRole,
              isActive: true,
              createdAt: serverTimestamp(),
            })
          } else if (!snapshot.data().role) {
            const requestedRole = sessionStorage.getItem('attendly-login-role')
            if (!['STUDENT', 'TEACHER'].includes(requestedRole)) {
              setAuthError('Choose Student or Teacher to finish setting up this account.')
              setLoading(false)
              return
            }
            await updateDoc(userRef, { role: requestedRole })
          }

          if (currentUid !== user.uid) return

          unsubscribeProfile = onSnapshot(
            userRef,
            (profileSnapshot) => {
              setProfile(
                profileSnapshot.exists()
                  ? { uid: profileSnapshot.id, ...profileSnapshot.data() }
                  : null,
              )
              setAuthError('')
              setLoading(false)
            },
            (error) => {
              console.error('Unable to listen for user profile changes:', error)
              setAuthError(
                'Your account profile could not be loaded. Check your connection or contact an administrator.',
              )
              setLoading(false)
            },
          )
        } catch (error) {
          console.error('Unable to initialize user profile:', error)
          setAuthError(error.code === 'permission-denied'
            ? 'Firestore denied profile creation. Deploy the updated Firestore rules, then sign in again.'
            : 'Your account profile could not be loaded. Check your connection and try again.')
          setProfile(null)
          setLoading(false)
        }
      },
      (error) => {
        console.error('Firebase authentication state error:', error)
        setAuthError(error.message || 'Firebase authentication failed.')
        setLoading(false)
      },
    )

    return () => {
      unsubscribeProfile?.()
      unsubscribeAuth()
    }
  }, [])

  const loginWithGoogle = async (selectedRole) => {
    if (!isFirebaseConfigured) {
      throw new Error(
        'Firebase configuration is missing. Add the VITE_FIREBASE_* values to .env.local.',
      )
    }
    if (!['STUDENT', 'TEACHER', 'ADMIN'].includes(selectedRole)) {
      throw new Error('Choose a valid login portal.')
    }
    sessionStorage.setItem('attendly-login-role', selectedRole)
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })
    return signInWithPopup(auth, provider)
  }

  const logout = () => signOut(auth)

  const value = useMemo(
    () => ({
      firebaseUser,
      profile,
      loading,
      authError,
      isConfigured: isFirebaseConfigured,
      loginWithGoogle,
      logout,
      role: profile?.role || null,
    }),
    [firebaseUser, profile, loading, authError],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
