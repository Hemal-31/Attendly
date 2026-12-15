import { useState } from 'react'
import { Building2, Plus, Power, Save, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { EmptyState, Panel, StatusBadge } from './DashboardLayout'
import { createRoom, setRoomActive } from '../services/rooms'
import { formatDateTime } from '../services/attendance'

const emptyForm = { roomName: '', roomType: 'CLASSROOM' }

export default function RoomManagementPanel({ roomsState, seedState, onRetrySeed, adminUid }) {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [actionRoomId, setActionRoomId] = useState('')
  const [formError, setFormError] = useState('')

  const openNewRoom = () => {
    setForm(emptyForm)
    setFormError('')
    setDialogOpen(true)
  }

  const closeDialog = () => {
    if (saving) return
    setDialogOpen(false)
    setFormError('')
  }

  const saveRoom = async (event) => {
    event.preventDefault()
    setSaving(true)
    setFormError('')
    try {
      await createRoom({ ...form, adminUid })
      toast.success(`${form.roomName.trim().toUpperCase()} added.`)
      setDialogOpen(false)
    } catch (error) {
      console.error('Unable to add room:', error)
      setFormError(error.message || 'The room could not be added.')
      toast.error(error.message || 'The room could not be added.')
    } finally {
      setSaving(false)
    }
  }

  const toggleRoomStatus = async (room) => {
    const isActive = room.isActive !== true
    if (
      !isActive &&
      !window.confirm(`Deactivate ${room.roomName}? Students will not be able to mark attendance in this room.`)
    ) return

    setActionRoomId(room.id)
    try {
      await setRoomActive(room, isActive)
      toast.success(`${room.roomName} ${isActive ? 'activated' : 'deactivated'}.`)
    } catch (error) {
      console.error('Unable to update room status:', error)
      toast.error(error.message || 'The room status could not be updated.')
    } finally {
      setActionRoomId('')
    }
  }

  const roomPattern = form.roomType === 'CLASSROOM' ? 'H[0-9]{3,}' : 'L[0-9]{3,}'
  const roomHint = form.roomType === 'CLASSROOM'
    ? 'Use H followed by at least three digits, for example H106.'
    : 'Use L followed by at least three digits, for example L204.'

  return (
    <>
      <Panel
        title="Classroom & Lab Management"
        description="Rooms are stored in Firestore and update in teacher and student dashboards in real time."
        action={(
          <button type="button" className="button button-primary" onClick={openNewRoom}>
            <Plus size={15} /> Add Room
          </button>
        )}
      >
        {seedState.error && (
          <div className="room-management-alert">
            <p className="inline-error">Default rooms could not be initialized: {seedState.error}</p>
            <button type="button" className="button button-secondary button-small" onClick={onRetrySeed} disabled={seedState.loading}>
              {seedState.loading ? 'Retrying…' : 'Retry setup'}
            </button>
          </div>
        )}
        {roomsState.error ? (
          <p className="inline-error">Rooms could not be loaded. Confirm administrator access and Firestore rules.</p>
        ) : roomsState.loading || seedState.loading ? (
          <div className="app-state table-loading"><span className="spinner" /> Loading classrooms and laboratories…</div>
        ) : roomsState.items.length ? (
          <div className="table-wrap">
            <table className="room-management-table">
              <thead>
                <tr><th>Room</th><th>Type</th><th>Status</th><th>Created</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {roomsState.items.map((room) => (
                  <tr key={`${room.roomType}-${room.id}`}>
                    <td><strong>{room.roomName}</strong></td>
                    <td>{room.roomType === 'LAB' ? 'Laboratory' : 'Classroom'}</td>
                    <td><StatusBadge status={room.isActive ? 'active' : 'inactive'}>{room.isActive ? 'Active' : 'Inactive'}</StatusBadge></td>
                    <td>{formatDateTime(room.createdAt)}</td>
                    <td>
                      <button
                        type="button"
                        className={`button button-small ${room.isActive ? 'button-danger-outline' : 'button-secondary'}`}
                        onClick={() => toggleRoomStatus(room)}
                        disabled={Boolean(actionRoomId)}
                      >
                        <Power size={14} /> {actionRoomId === room.id ? 'Saving…' : room.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No classrooms or laboratories yet">
            The initial rooms will be added automatically when setup completes. You can also add a room.
          </EmptyState>
        )}
      </Panel>

      {dialogOpen && (
        <div className="room-modal-backdrop">
          <section className="room-modal" role="dialog" aria-modal="true" aria-labelledby="room-modal-title">
            <header className="room-modal-heading">
              <div>
                <span className="room-modal-icon"><Building2 size={18} /></span>
                <h2 id="room-modal-title">Add a room</h2>
              </div>
              <button type="button" className="icon-button" onClick={closeDialog} aria-label="Close dialog" disabled={saving}>
                <X size={18} />
              </button>
            </header>
            <form className="room-modal-form" onSubmit={saveRoom}>
              <label className="field">Room Name
                <input
                  type="text"
                  value={form.roomName}
                  onChange={(event) => setForm((current) => ({ ...current, roomName: event.target.value.toUpperCase() }))}
                  placeholder={form.roomType === 'CLASSROOM' ? 'H106' : 'L204'}
                  pattern={roomPattern}
                  title={roomHint}
                  maxLength={16}
                  required
                />
              </label>
              <p className="room-name-hint">{roomHint}</p>
              <label className="field">Room Type
                <select value={form.roomType} onChange={(event) => setForm((current) => ({ ...current, roomType: event.target.value }))}>
                  <option value="CLASSROOM">Classroom</option>
                  <option value="LAB">Laboratory</option>
                </select>
              </label>
              {formError && <p className="inline-error">{formError}</p>}
              <div className="room-modal-actions">
                <button type="button" className="button button-secondary" onClick={closeDialog} disabled={saving}>Cancel</button>
                <button type="submit" className="button button-primary" disabled={saving}>
                  {saving ? <span className="button-spinner" /> : <Save size={15} />}
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  )
}
