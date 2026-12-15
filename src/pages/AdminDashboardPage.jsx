import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  BookOpenCheck,
  Building2,
  CheckCheck,
  Download,
  FileText,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import { DashboardLayout, EmptyState, MetricCard, Panel, StatusBadge } from '../components/DashboardLayout'
import RoomManagementPanel from '../components/RoomManagementPanel'
import { useLiveCollection } from '../hooks/useLiveFirestore'
import { useLiveRooms } from '../hooks/useLiveRooms'
import { sortAttendanceRecords } from '../services/attendanceRecords'
import {
  downloadAttendancePdf,
  downloadCsv,
  formatDateTime,
  toDate,
} from '../services/attendance'
import { ensureInitialRooms } from '../services/rooms'

const navigation = [
  { id: 'records', label: 'Attendance records', icon: FileText },
  { id: 'rooms', label: 'Classroom & lab management', icon: Building2 },
]

const attendanceColumns = [
  { key: 'studentName', label: 'Student' },
  { key: 'studentEmail', label: 'Student email' },
  { key: 'teacherName', label: 'Teacher' },
  { key: 'roomName', label: 'Classroom' },
  { key: 'status', label: 'Status' },
  { key: 'requestedAt', label: 'Date and time' },
]

export default function AdminDashboardPage() {
  const { profile, logout } = useAuth()
  const adminUid = profile?.uid
  const [page, setPage] = useState('records')
  const [seedState, setSeedState] = useState({ loading: false, error: '' })
  const seedStarted = useRef(false)
  const [filters, setFilters] = useState({
    roomId: '',
    status: '',
    from: '',
    to: '',
    search: '',
  })
  const roomsState = useLiveRooms(Boolean(profile?.uid))
  const recordsState = useLiveCollection(
    'attendance',
    [],
    null,
    Boolean(profile?.uid),
  )
  const records = useMemo(
    () => sortAttendanceRecords(recordsState.items),
    [recordsState.items],
  )
  const seedDefaultRooms = useCallback(async () => {
    setSeedState({ loading: true, error: '' })
    try {
      const { created, migrated } = await ensureInitialRooms(adminUid)
      setSeedState({ loading: false, error: '' })
      if (created > 0) {
        toast.success(`${created} default classrooms and laboratories added.`)
      }
      if (migrated > 0) {
        toast.success(`${migrated} existing laboratories moved into the labs collection.`)
      }
    } catch (error) {
      console.error('Unable to initialize default rooms:', error)
      const message = error.message || 'Default rooms could not be initialized.'
      setSeedState({ loading: false, error: message })
      toast.error(message)
    }
  }, [adminUid])

  useEffect(() => {
    if (!adminUid || seedStarted.current) return
    seedStarted.current = true
    seedDefaultRooms()
  }, [adminUid, seedDefaultRooms])

  const filteredRecords = useMemo(() => {
    const search = filters.search.trim().toLowerCase()
    const from = filters.from ? new Date(`${filters.from}T00:00:00`).getTime() : null
    const to = filters.to ? new Date(`${filters.to}T23:59:59.999`).getTime() : null

    return records.filter((record) => {
      if (filters.roomId && record.roomId !== filters.roomId) return false
      if (filters.status && record.status !== filters.status) return false
      const requestTime = toDate(record.requestedAt)?.getTime()
      if (from && (!requestTime || requestTime < from)) return false
      if (to && (!requestTime || requestTime > to)) return false
      if (search && ![
        record.studentName,
        record.studentEmail,
        record.teacherName,
        record.roomName,
      ].some((value) => String(value || '').toLowerCase().includes(search))) return false
      return true
    })
  }, [filters, records])

  const presentCount = records.filter((record) => record.status === 'PRESENT').length
  const otherStatusCount = records.filter((record) => record.status !== 'PRESENT').length
  const activeRoomCount = roomsState.items.filter((room) => room.isActive === true).length

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }))
  }

  const exportCsv = () => {
    if (!filteredRecords.length) return
    downloadCsv('attendly-all-attendance-records.csv', attendanceColumns, filteredRecords)
  }

  const exportPdf = () => {
    if (!filteredRecords.length) return
    downloadAttendancePdf(
      'Attendly attendance records',
      'attendly-all-attendance-records.pdf',
      attendanceColumns,
      filteredRecords,
    )
  }

  return (
    <DashboardLayout
      profile={profile}
      role="Admin"
      activePage={page}
      navigation={navigation}
      onNavigate={setPage}
      onLogout={logout}
      title={page === 'rooms' ? 'Classroom & Lab Management' : 'All attendance records'}
      subtitle={page === 'rooms'
        ? 'Add, activate and deactivate classrooms and laboratories used by attendance.'
        : 'View and download attendance across every classroom and laboratory.'}
    >
      {page === 'rooms' ? (
        <RoomManagementPanel roomsState={roomsState} seedState={seedState} onRetrySeed={seedDefaultRooms} adminUid={adminUid} />
      ) : (
        <>
          <div className="metric-grid admin-metric-grid">
            <MetricCard label="All records" value={records.length} detail="Every classroom" icon={FileText} />
            <MetricCard label="Present" value={presentCount} detail="Marked present" icon={CheckCheck} tone="green" />
            <MetricCard label="Other statuses" value={otherStatusCount} detail="Historical records" icon={Activity} tone="orange" />
            <MetricCard label="Active rooms" value={activeRoomCount} detail={`${roomsState.items.length} total rooms`} icon={BookOpenCheck} tone="purple" />
          </div>

          <Panel
            title="Attendance records"
            description={`${filteredRecords.length} of ${records.length} records`}
            action={<span className="live-indicator"><i /> Live updates</span>}
          >
            <div className="admin-record-filters">
          <label className="field">Search student, teacher or room
            <input
              type="search"
              value={filters.search}
              onChange={(event) => updateFilter('search', event.target.value)}
              placeholder="Search attendance records"
            />
          </label>
          <label className="field">Classroom / lab
            <select value={filters.roomId} onChange={(event) => updateFilter('roomId', event.target.value)}>
              <option value="">All rooms</option>
              {roomsState.items.map((room) => (
                <option key={room.id} value={room.id}>{room.roomName}</option>
              ))}
            </select>
          </label>
          <label className="field">Status
            <select value={filters.status} onChange={(event) => updateFilter('status', event.target.value)}>
              <option value="">All statuses</option>
              <option value="PRESENT">Present</option>
              <option value="PENDING">Pending</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </label>
          <label className="field">From date
            <input type="date" value={filters.from} onChange={(event) => updateFilter('from', event.target.value)} />
          </label>
          <label className="field">To date
            <input type="date" value={filters.to} onChange={(event) => updateFilter('to', event.target.value)} />
          </label>
          <div className="record-export-actions">
            <button type="button" className="button button-primary" onClick={exportCsv} disabled={!filteredRecords.length}>
              <Download size={15} /> Export CSV
            </button>
            <button type="button" className="button button-secondary" onClick={exportPdf} disabled={!filteredRecords.length}>
              <FileText size={15} /> Download PDF
            </button>
          </div>
            </div>

            {recordsState.error ? (
              <p className="inline-error">Attendance records could not be loaded. Confirm administrator access and Firestore rules.</p>
            ) : recordsState.loading ? (
              <div className="app-state table-loading"><span className="spinner" /> Loading all attendance records…</div>
            ) : filteredRecords.length ? (
              <div className="table-wrap">
                <table>
              <thead><tr>
                <th>Student</th><th>Room</th><th>Teacher</th><th>Date and time</th><th>Status</th>
              </tr></thead>
              <tbody>
                {filteredRecords.map((record) => (
                  <tr key={record.id}>
                    <td>
                      <div className="admin-record-student">
                        {record.studentPhotoURL
                          ? <img className="avatar" src={record.studentPhotoURL} alt="" referrerPolicy="no-referrer" />
                          : <span className="avatar avatar-fallback">{record.studentName?.slice(0, 1) || 'S'}</span>}
                        <div><strong>{record.studentName || 'Student'}</strong><small>{record.studentEmail || ''}</small></div>
                      </div>
                    </td>
                    <td>{record.roomName || '—'}</td>
                    <td>{record.teacherName || '—'}</td>
                    <td>{formatDateTime(record.requestedAt)}</td>
                    <td><StatusBadge status={record.status}>{record.status}</StatusBadge></td>
                  </tr>
                ))}
              </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title={records.length ? 'No matching records' : 'No attendance records yet'}>
                {records.length
                  ? 'Change or clear the filters to see other classroom records.'
                  : 'Attendance submitted by students will appear here in real time.'}
              </EmptyState>
            )}
          </Panel>
        </>
      )}
    </DashboardLayout>
  )
}
