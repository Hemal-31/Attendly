import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export function ProtectedRoute({ allowedRoles }) {
  const { firebaseUser, profile, loading, authError } = useAuth()

  if (loading) {
    return (
      <div className="app-state" role="status">
        <span className="spinner" />
        Loading account...
      </div>
    )
  }

  if (!firebaseUser) {
    return <Navigate to="/login" replace />
  }

  if (authError) {
    return (
      <div className="app-state error-state" role="alert">
        {authError}
      </div>
    )
  }

  if (!profile?.role) {
    return <Navigate to="/login" replace />
  }

  if (profile.isActive === false) {
    return <Navigate to="/unauthorized" replace />
  }

  if (allowedRoles && !allowedRoles.includes(profile.role)) {
    return <Navigate to="/unauthorized" replace />
  }

  return <Outlet />
}
