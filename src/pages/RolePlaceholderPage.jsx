import { LogOut } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

export default function RolePlaceholderPage({ role }) {
  const { profile, logout } = useAuth()

  return (
    <main className="dashboard-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">Smart Attendance</div>
        <nav><span className="nav-item active">Dashboard</span></nav>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-header">
          <div>
            <p className="eyebrow">{role} dashboard</p>
            <h1>Welcome, {profile?.name || 'User'}</h1>
          </div>
          <button type="button" className="icon-button" onClick={logout} aria-label="Sign out">
            <LogOut size={18} />
          </button>
        </header>
        <div className="dashboard-grid">
          <article className="metric-card">
            <p>Account role</p>
            <h2>{role}</h2>
          </article>
          <article className="metric-card">
            <p>Account status</p>
            <h2>{profile?.isActive ? 'Active' : 'Inactive'}</h2>
          </article>
        </div>
        <section className="content-card">
          <h2>Workspace ready</h2>
          <p>
            Authentication and role access are configured. Attendance workflows can now
            be implemented for this role.
          </p>
        </section>
      </section>
    </main>
  )
}
