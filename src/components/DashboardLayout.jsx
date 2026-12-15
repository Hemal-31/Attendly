import { useState } from 'react'
import {
  Check,
  ChevronRight,
  LogOut,
  MapPinCheck,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'

export function DashboardLayout({
  profile,
  role,
  activePage,
  navigation,
  onNavigate,
  onLogout,
  title,
  subtitle,
  children,
}) {
  const [menuOpen, setMenuOpen] = useState(false)

  const navigate = (page) => {
    onNavigate(page)
    setMenuOpen(false)
  }

  const signOut = async () => {
    try {
      await onLogout()
    } catch (error) {
      console.error('Unable to sign out:', error)
      toast.error(error.message || 'Sign out failed. Please try again.')
    }
  }

  return (
    <div className="app-dashboard">
      <aside className={`app-sidebar ${menuOpen ? 'menu-open' : ''}`}>
        <div className="sidebar-brand">
          <span className="brand-symbol"><MapPinCheck size={23} strokeWidth={2.6} /></span>
          <span>Attendly</span>
          <button
            type="button"
            className="sidebar-close"
            aria-label="Close navigation"
            onClick={() => setMenuOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
        <p className="sidebar-label">{role} workspace</p>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button
              type="button"
              key={id}
              className={`sidebar-link ${activePage === id ? 'selected' : ''}`}
              onClick={() => navigate(id)}
              aria-current={activePage === id ? 'page' : undefined}
            >
              <Icon size={18} />
              <span>{label}</span>
              {activePage === id && <ChevronRight className="sidebar-link-end" size={16} />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="security-note"><ShieldCheck size={16} /> Location-secured attendance</div>
          <button type="button" className="sidebar-signout" onClick={signOut}>
            <LogOut size={17} /> Sign out
          </button>
          <small>Powered by Firebase</small>
        </div>
      </aside>
      {menuOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <main className="app-main">
        <header className="mobile-topbar">
          <button
            type="button"
            className="mobile-menu-button"
            aria-label="Open navigation"
            onClick={() => setMenuOpen(true)}
          >
            <Menu size={21} />
          </button>
          <span className="mobile-brand"><MapPinCheck size={20} /> Attendly</span>
          <span className="mobile-live-dot" aria-label="Live updates enabled"><i /></span>
        </header>
        <div className="page-content">
          <header className="page-heading">
            <div className="page-heading-copy">
              <p className="eyebrow">{role} dashboard</p>
              <h1>{title}</h1>
              <p className="page-subtitle">{subtitle}</p>
            </div>
            <div className="profile-menu">
              {profile?.photoURL ? (
                <img src={profile.photoURL} alt="" className="avatar" referrerPolicy="no-referrer" />
              ) : (
                <span className="avatar avatar-fallback">{profile?.name?.slice(0, 1) || 'U'}</span>
              )}
              <div className="profile-copy">
                <strong>{profile?.name || 'Attendly user'}</strong>
                <span>{profile?.email || role}</span>
              </div>
              <span className="profile-check"><Check size={13} /></span>
              <button type="button" className="desktop-signout" onClick={signOut} aria-label="Sign out">
                <LogOut size={17} />
              </button>
            </div>
          </header>
          {children}
          <footer className="dashboard-footer">
            <MapPinCheck size={15} /> Location-based attendance <span /> Secure Google authentication
          </footer>
        </div>
        <nav className="bottom-navigation" aria-label="Quick navigation">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button
              type="button"
              key={id}
              className={activePage === id ? 'selected' : ''}
              onClick={() => navigate(id)}
              aria-current={activePage === id ? 'page' : undefined}
            >
              <Icon size={19} />
              <span>{label.replace('Attendance ', '')}</span>
            </button>
          ))}
          <button type="button" onClick={() => setMenuOpen(true)} aria-label="Open menu">
            <Menu size={19} />
            <span>Menu</span>
          </button>
        </nav>
      </main>
    </div>
  )
}

export function MetricCard({ label, value, detail, icon: Icon, tone = 'blue' }) {
  return (
    <article className={`metric-tile tone-${tone}`}>
      <div className="metric-tile-top">
        <span className="metric-icon"><Icon size={18} /></span>
        {detail && <span className="metric-detail">{detail}</span>}
      </div>
      <p>{label}</p>
      <strong>{value}</strong>
    </article>
  )
}

export function Panel({ title, description, action, children, className = '' }) {
  return (
    <section className={`dashboard-panel ${className}`}>
      {(title || action) && (
        <header className="panel-heading">
          <div>
            {title && <h2>{title}</h2>}
            {description && <p>{description}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

export function EmptyState({ title, children }) {
  return (
    <div className="empty-state">
      <span className="empty-state-mark"><MapPinCheck size={19} /></span>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  )
}

export function StatusBadge({ children, status }) {
  const className = String(status || children).toLowerCase().replaceAll('_', '-')
  return <span className={`status-badge status-${className}`}>{children}</span>
}
