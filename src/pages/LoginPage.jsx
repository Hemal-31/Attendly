import { useEffect, useState } from 'react'
import {
  BookOpenCheck,
  GraduationCap,
  MapPin,
  ShieldCheck,
  UsersRound,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'

const portals = [
  { role: 'STUDENT', label: 'Student', description: 'Mark attendance and view your record', icon: GraduationCap },
  { role: 'TEACHER', label: 'Teacher', description: 'Start sessions and manage attendance', icon: BookOpenCheck },
  { role: 'ADMIN', label: 'Admin', description: 'View records from all classrooms', icon: UsersRound },
]

const rolePaths = { ADMIN: '/admin', TEACHER: '/teacher', STUDENT: '/student' }

export default function LoginPage() {
  const { firebaseUser, profile, role, authError, isConfigured, loginWithGoogle, logout } = useAuth()
  const [selectedRole, setSelectedRole] = useState('STUDENT')
  const [isSigningIn, setIsSigningIn] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    if (!firebaseUser || !profile) return
    if (profile.isActive === false) {
      navigate('/unauthorized', { replace: true })
      return
    }

    const intendedRole = sessionStorage.getItem('attendly-login-role')
    sessionStorage.removeItem('attendly-login-role')
    if (intendedRole && intendedRole !== profile.role) {
      toast.error(`This Google account is registered as ${profile.role.toLowerCase()}.`)
      navigate('/unauthorized', { replace: true })
      return
    }
    navigate(rolePaths[profile.role] || '/unauthorized', { replace: true })
  }, [firebaseUser, profile, role, navigate])

  const handleLogin = async () => {
    sessionStorage.setItem('attendly-login-role', selectedRole)
    setIsSigningIn(true)
    try {
      await loginWithGoogle(selectedRole)
    } catch (error) {
      sessionStorage.removeItem('attendly-login-role')
      toast.error(error.message || 'Google sign-in failed.')
      setIsSigningIn(false)
    }
  }

  const handleSignOut = async () => {
    try {
      await logout()
      sessionStorage.removeItem('attendly-login-role')
    } catch (error) {
      console.error('Unable to sign out:', error)
      toast.error(error.message || 'Sign out failed. Please try again.')
    }
  }

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-brand">
          <div className="brand-mark"><MapPin size={28} strokeWidth={2.8} /><ShieldCheck className="brand-check" size={16} strokeWidth={3} /></div>
          <span>Attendly</span>
        </div>
        <div className="login-visual" aria-hidden="true">
          <span className="visual-ring ring-one" /><span className="visual-ring ring-two" />
          <span className="visual-pin"><MapPin size={39} fill="currentColor" /></span>
          <span className="visual-dot dot-one" /><span className="visual-dot dot-two" /><span className="visual-dot dot-three" />
        </div>
        <p className="eyebrow">Location-aware attendance</p>
        <h1 id="login-title">Mark attendance<br />with confidence</h1>
        <p className="login-copy">
          Choose your portal and securely verify your presence from wherever learning happens.
        </p>

        <div className="portal-options" role="group" aria-label="Choose your portal">
          {portals.map(({ role: portalRole, label, description, icon: Icon }) => (
            <button
              type="button"
              key={portalRole}
              className={`portal-option ${selectedRole === portalRole ? 'selected' : ''}`}
              onClick={() => setSelectedRole(portalRole)}
              aria-pressed={selectedRole === portalRole}
            >
              <span className="portal-icon"><Icon size={20} /></span>
              <span className="portal-copy">
                <strong>{label}</strong>
                <small>{description}</small>
              </span>
              <span className="portal-radio" />
            </button>
          ))}
        </div>

        {!isConfigured && (
          <div className="config-warning" role="alert">
            Firebase configuration is missing. Add the values from <code>.env.example</code> to <code>.env.local</code>.
          </div>
        )}
        {authError ? (
          <div className="config-warning" role="alert">
            {authError}
            {firebaseUser && (
              <button type="button" className="text-button" onClick={handleSignOut}>
                Sign out to switch accounts
              </button>
            )}
          </div>
        ) : isConfigured && (
          <p className="role-note">
            Students and teachers are registered on their first sign-in. Admin access is provisioned separately.
          </p>
        )}
        <button
          type="button"
          className="google-button"
          onClick={handleLogin}
          disabled={!isConfigured || isSigningIn}
        >
          <span className="google-g" aria-hidden="true">G</span>
          {isSigningIn ? 'Connecting to Google…' : 'Continue with Google'}
        </button>
        <div className="login-security"><ShieldCheck size={15} /> Secure Google authentication</div>
      </section>
    </main>
  )
}
