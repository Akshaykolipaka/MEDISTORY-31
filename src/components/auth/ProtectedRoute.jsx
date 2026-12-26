import { Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { LoadingSkeleton } from '../ui/States'

export function roleHomePath(role) {
  if (role === 'admin') return '/admin'
  if (role === 'doctor') return '/doctor'
  if (role === 'patient') return '/patient'
  return '/login'
}

export function ProtectedRoute({ allowedRoles, children }) {
  const { session, profile, loading, profileLoading, profileError, refreshProfile } = useAuth()

  if (loading || (session && profileLoading && !profile)) {
    return (
      <div className="min-h-screen bg-warm-canvas p-8 max-w-4xl mx-auto">
        <LoadingSkeleton rows={4} />
      </div>
    )
  }

  if (!session) {
    return <Navigate to="/login" replace />
  }

  if (!profile) {
    const unreachable = !profileError || profileError.status === 0
    return (
      <div className="min-h-screen bg-warm-canvas p-8 max-w-lg mx-auto flex flex-col justify-center gap-4">
        <h1 className="font-display text-2xl font-bold text-primary-navy">
          {unreachable ? 'Waiting for the Medistory API' : 'Could not load your profile'}
        </h1>
        <p className="text-sm text-muted-slate">
          {profileError?.message ||
            'You are signed in, but the backend did not return a profile yet. Retry once the API is reachable.'}
        </p>
        <button
          type="button"
          className="btn-ios-primary self-start"
          onClick={() => refreshProfile(session.access_token)}
        >
          Retry
        </button>
      </div>
    )
  }

  if (allowedRoles && !allowedRoles.includes(profile.role)) {
    return <Navigate to={roleHomePath(profile.role)} replace />
  }

  return children
}
