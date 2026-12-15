import { ShieldX } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function UnauthorizedPage() {
  return (
    <main className="status-page">
      <section className="status-card">
        <div className="status-icon error"><ShieldX size={28} /></div>
        <p className="eyebrow">Access denied</p>
        <h1>Unauthorized</h1>
        <p>You do not have permission to view this dashboard.</p>
        <Link className="secondary-button" to="/login">Return to login</Link>
      </section>
    </main>
  )
}
