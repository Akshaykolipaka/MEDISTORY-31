import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { onAuthStateChanged, signOut as firebaseSignOut } from 'firebase/auth'
import { firebaseAuth, isFirebaseConfigured } from '../lib/firebase'
import { supabase } from '../lib/supabase'
import { apiRequest } from '../lib/api'
import { hasPendingOauthIntent } from '../lib/backendWarmup'
import { authUserId, shouldClearStaleProfile, shouldReloadProfileOnAuthEvent } from '../lib/sessionIdentity'
import { useToast } from './ToastContext'

const AuthContext = createContext(null)
const IDLE_TIMEOUT_MS = 15 * 60 * 1000 // 15 minutes per security checklist

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState(null)
  const [handoffActive, setHandoffActive] = useState(false)
  const [handoffCaption, setHandoffCaption] = useState('')
  const toast = useToast()
  const idleTimerRef = useRef(null)
  const inFlightRef = useRef({ token: null, promise: null })
  const initialAuthEventRef = useRef(true)
  const activeUserIdRef = useRef(null)

  const applyProfile = useCallback((me) => {
    if (!me) return null
    setProfile(me)
    setProfileError(null)
    setProfileLoading(false)
    return me
  }, [])

  const beginWorkspaceHandoff = useCallback((caption = 'Checking clinical vitals...') => {
    setHandoffCaption(caption)
    setHandoffActive(true)
  }, [])

  const endWorkspaceHandoff = useCallback(() => {
    setHandoffActive(false)
    setHandoffCaption('')
  }, [])

  const loadBackendProfile = useCallback(async (accessToken = null) => {
    const key = accessToken || '__session__'
    if (inFlightRef.current.promise && inFlightRef.current.token === key) {
      return inFlightRef.current.promise
    }

    setProfileLoading(true)
    const req = (async () => {
      try {
        const me = await apiRequest('/me', { accessToken })
        setProfile(me)
        setProfileError(null)
        return me
      } catch (err) {
        setProfile(null)
        setProfileError(err)
        return null
      } finally {
        if (inFlightRef.current.token === key) {
          inFlightRef.current = { token: null, promise: null }
        }
        setProfileLoading(false)
      }
    })()

    inFlightRef.current = { token: key, promise: req }
    return req
  }, [])

  const signOut = useCallback(
    async (reason) => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current)
      const ops = [supabase.auth.signOut()]
      if (isFirebaseConfigured) ops.push(firebaseSignOut(firebaseAuth))
      await Promise.allSettled(ops)
      setSession(null)
      setProfile(null)
      setProfileError(null)
      setProfileLoading(false)
      setHandoffActive(false)
      setHandoffCaption('')
      activeUserIdRef.current = null
      if (reason === 'idle') {
        toast.info('Signed out after 15 minutes of inactivity.')
      }
    },
    [toast]
  )

  useEffect(() => {
    let active = true

    const applySignedOut = () => {
      setSession(null)
      setProfile(null)
      setProfileError(null)
      setProfileLoading(false)
      setHandoffActive(false)
      setHandoffCaption('')
      activeUserIdRef.current = null
      setLoading(false)
    }

    // Primary auth listener: Firebase Authentication (Email/Password & Google Sign-In)
    const unsubscribeFirebase = isFirebaseConfigured
      ? onAuthStateChanged(firebaseAuth, async (fbUser) => {
          if (!active) return
          const isInitialAuthEvent = initialAuthEventRef.current
          initialAuthEventRef.current = false
          if (fbUser) {
            try {
              const token = await fbUser.getIdToken()
              if (!active) return
              const nextUserId = fbUser.uid
              const previousUserId = activeUserIdRef.current
              if (shouldClearStaleProfile(previousUserId, nextUserId)) {
                setProfile(null)
                setProfileError(null)
              }
              activeUserIdRef.current = nextUserId
              setSession({ user: fbUser, access_token: token, provider: 'firebase' })
              // Unblock the UI as soon as Firebase has a session. Profile loads in the background
              // on session restore. Fresh Google/email sign-in hydrates from /auth/onboard or
              // an explicit refreshProfile so we do not double-fetch /me during the handoff.
              setLoading(false)
              // Google redirect returns to /signin with a pending intent; onboard owns profile hydration.
              if (
                shouldReloadProfileOnAuthEvent({
                  previousUserId,
                  nextUserId,
                  isInitialAuthEvent,
                  hasPendingOauth: hasPendingOauthIntent(),
                })
              ) {
                void loadBackendProfile(token)
              }
            } catch (_err) {
              if (active) applySignedOut()
            }
            return
          }

          // Fallback check for invite/reset flows still signed in via Supabase
          try {
            const { data } = await supabase.auth.getSession()
            if (!active) return
            const sbSession = data?.session || null
            const nextUserId = authUserId(sbSession)
            const previousUserId = activeUserIdRef.current
            if (shouldClearStaleProfile(previousUserId, nextUserId)) {
              setProfile(null)
              setProfileError(null)
            }
            activeUserIdRef.current = nextUserId
            setSession(sbSession)
            setLoading(false)
            if (sbSession?.access_token) {
              if (
                shouldReloadProfileOnAuthEvent({
                  previousUserId,
                  nextUserId,
                  isInitialAuthEvent,
                  hasPendingOauth: false,
                })
              ) {
                void loadBackendProfile(sbSession.access_token)
              }
            } else {
              setProfile(null)
              setProfileError(null)
              setProfileLoading(false)
            }
          } catch (_err) {
            if (active) applySignedOut()
          }
        })
      : (() => {
          supabase.auth.getSession().then(({ data }) => {
            if (!active) return
            initialAuthEventRef.current = false
            const sbSession = data?.session || null
            setSession(sbSession)
            setLoading(false)
            if (sbSession?.access_token) {
              void loadBackendProfile(sbSession.access_token)
            } else {
              setProfile(null)
            }
          })
          return () => {}
        })()

    // Keep Supabase subscription synchronous for invite/reset links
    const { data: sbListener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (firebaseAuth.currentUser) return
      const nextUserId = authUserId(newSession)
      if (shouldClearStaleProfile(activeUserIdRef.current, nextUserId) || !newSession) {
        setProfile(null)
        setProfileError(null)
      }
      activeUserIdRef.current = nextUserId
      setSession(newSession)
      if (!newSession) {
        setProfile(null)
        setProfileError(null)
      }
    })

    return () => {
      active = false
      unsubscribeFirebase()
      sbListener?.subscription?.unsubscribe()
    }
  }, [loadBackendProfile])

  // 15-minute idle session timeout while authenticated
  useEffect(() => {
    if (!session) return undefined

    const resetTimer = () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current)
      idleTimerRef.current = setTimeout(() => {
        signOut('idle')
      }, IDLE_TIMEOUT_MS)
    }

    const events = ['mousedown', 'keydown', 'scroll', 'touchstart']
    events.forEach((evt) => window.addEventListener(evt, resetTimer, { passive: true }))
    resetTimer()

    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current)
      events.forEach((evt) => window.removeEventListener(evt, resetTimer))
    }
  }, [session, signOut])

  const value = {
    session,
    profile,
    loading,
    profileLoading,
    profileError,
    handoffActive,
    handoffCaption,
    beginWorkspaceHandoff,
    endWorkspaceHandoff,
    applyProfile,
    refreshProfile: loadBackendProfile,
    signOut,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
