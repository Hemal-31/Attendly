import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  BookOpenCheck,
  CheckCheck,
  Clock3,
  Download,
  History,
  MapPin,
  Play,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import { DashboardLayout, EmptyState, MetricCard, Panel, StatusBadge } from '../components/DashboardLayout'
import { useLiveCollection } from '../hooks/useLiveFirestore'
import { useLiveRooms } from '../hooks/useLiveRooms'
import { sortAttendanceRecords } from '../services/attendanceRecords'
import {
  captureCurrentLocation,
  downloadAttendancePdf,
  downloadCsv,
  endAttendanceSession,
  formatDateTime,
  startAttendanceSession,
  toDate,
} from '../services/attendance'

const navigation = [
  { id: 'dashboard', label: 'Dashboard', icon: Activity },
  { id: 'history', label: 'Attendance history', icon: History },
]

const attendanceColumns = [
  { key: 'studentName', label: 'Student' },
  { key: 'studentEmail', label: 'Email' },
  { key: 'roomName', label: 'Classroom' },
  { key: 'teacherName', label: 'Teacher' },
  { key: 'status', label: 'Status' },
  { key: 'requestedAt', label: 'Date and time' },
]

export default function TeacherDashboardPage() {
  const { profile, logout } = useAuth()
  const [page, setPage] = useState('dashboard')
  const [selectedRoom, setSelectedRoom] = useState('')
  const [busyAction, setBusyAction] = useState('')
  const [locationAccuracy, setLocationAccuracy] = useState(null)
  const [clock, setClock] = useState(0)
  const [reportFilters, setReportFilters] = useState({ roomId: '', from: '', to: '' })
  const [reportResult, setReportResult] = useState(null)

  const roomsState = useLiveRooms()
  const rooms = roomsState.items.filter((room) => room.isActive === true)
  const selectedRoomId = rooms.some((room) => room.id === selectedRoom) ? selectedRoom : ''
  const sessionsState = useLiveCollection(
    'attendanceSessions',
    [['teacherId', '==', profile?.uid || '']],
    { field: 'createdAt', direction: 'desc' },
    Boolean(profile?.uid),
  )
  const attendanceState = useLiveCollection(
    'attendance',
    [['teacherId', '==', profile?.uid || '']],
    null,
    Boolean(profile?.uid),
  )
  const attendanceRecords = useMemo(
    () => sortAttendanceRecords(attendanceState.items),
    [attendanceState.items],
  )
  const isExpired = (session) => Boolean(
    session.expiresAt &&
    (session.expiresAt.toMillis?.() ?? new Date(session.expiresAt).getTime()) <= clock,
  )
  const activeSession = sessionsState.items.find((session) => (
    session.isActive === true &&
    !isExpired(session)
  ))
  const currentSessionRecords = attendanceRecords
    .filter((record) => record.sessionId === activeSession?.id && record.status === 'PRESENT')
    .sort((left, right) => (
      (left.requestedAt?.toMillis?.() ?? new Date(left.requestedAt || 0).getTime()) -
      (right.requestedAt?.toMillis?.() ?? new Date(right.requestedAt || 0).getTime())
    ))

  useEffect(() => {
    const updateClock = () => setClock(Date.now())
    updateClock()
    const timer = window.setInterval(updateClock, 20_000)
    return () => window.clearInterval(timer)
  }, [])

  const runAction = async (actionId, operation, successMessage) => {
    setBusyAction(actionId)
    try {
      await operation()
      if (successMessage) toast.success(successMessage)
    } catch (error) {
      console.error(`Unable to ${actionId}:`, error)
      toast.error(error.message || 'The action could not be completed.')
    } finally {
      setBusyAction('')
    }
  }

  const startSession = () => runAction('start-session', async () => {
    if (!selectedRoomId) throw new Error('Choose a classroom or lab first.')
    const room = rooms.find((item) => item.id === selectedRoomId)
    if (!room) throw new Error('The selected room is no longer active. Choose another room.')
    toast.loading('Checking your location…', { id: 'teacher-location' })
    try {
      const location = await captureCurrentLocation()
      await startAttendanceSession({
        roomId: selectedRoomId,
        roomType: room.roomType,
        teacherId: profile.uid,
        teacherName: profile.name,
        location,
      })
      setLocationAccuracy(location.accuracy)
      toast.success('Attendance session started.', { id: 'teacher-location' })
    } catch (error) {
      toast.dismiss('teacher-location')
      throw error
    }
  })

  const closeSession = () => {
    if (!activeSession) return
    if (!window.confirm('End this attendance session?')) return
    runAction('end-session', () => endAttendanceSession({
      sessionId: activeSession.id,
      teacherId: profile.uid,
    }), 'Session ended.')
  }

  const generateReport = (event) => {
    event.preventDefault()
    runAction('generate-report', async () => {
      const { from, to, roomId } = reportFilters
      const fromTime = from ? new Date(`${from}T00:00:00`).getTime() : null
      const toTime = to ? new Date(`${to}T23:59:59.999`).getTime() : null
      const matchingRecords = attendanceRecords.filter((record) => {
        if (roomId && record.roomId !== roomId) return false
        const markedAt = toDate(record.requestedAt)?.getTime()
        if (fromTime && (!markedAt || markedAt < fromTime)) return false
        if (toTime && (!markedAt || markedAt > toTime)) return false
        return true
      })
      setReportResult({
        records: matchingRecords.slice(0, 500),
        truncated: matchingRecords.length > 500,
      })
    })
  }

  const exportHistory = () => {
    if (!reportResult?.records.length) {
      toast('There are no attendance records to export.')
      return
    }
    downloadCsv('teacher-attendance.csv', attendanceColumns, reportResult.records)
    if (reportResult.truncated) toast('Exported the latest 500 records. Refine the report filters for more.')
  }

  const exportHistoryPdf = () => {
    if (!reportResult?.records.length) {
      toast('Generate an attendance report before downloading a PDF.')
      return
    }
    downloadAttendancePdf(
      'Teacher attendance report',
      'teacher-attendance.pdf',
      attendanceColumns,
      reportResult.records,
    )
  }

  const updateReportFilter = (key, value) => {
    setReportFilters((current) => ({ ...current, [key]: value }))
  }

  const currentRoom = rooms.find((room) => room.id === activeSession?.roomId)
  const completedSessions = sessionsState.items.filter((session) => (
    session.isActive !== true || isExpired(session)
  ))

  return (
    <DashboardLayout
      profile={profile}
      role="Teacher"
      activePage={page}
      navigation={navigation}
      onNavigate={setPage}
      onLogout={logout}
      title={page === 'dashboard' ? 'Teacher dashboard' : 'Attendance history'}
      subtitle={page === 'dashboard'
        ? 'Start an attendance session and see students marking themselves present in real time.'
        : 'Review your previous sessions and export attendance records.'}
    >
      {page === 'dashboard' ? (
        <>
          <div className="metric-grid">
            <MetricCard label="Available rooms" value={rooms.length} detail="Active" icon={BookOpenCheck} />
            <MetricCard label="Active session" value={activeSession ? 'Live' : 'None'} detail={activeSession ? 'In progress' : 'Start one'} icon={Activity} tone={activeSession ? 'green' : 'blue'} />
            <MetricCard label="Present now" value={currentSessionRecords.length} detail="Current session" icon={CheckCheck} tone="purple" />
          </div>

          <div className="teacher-dashboard-grid">
            <Panel
              title={activeSession ? 'Live attendance session' : 'Start attendance'}
              description={activeSession
                ? 'Students within the 30-metre attendance radius can mark themselves present.'
                : 'Choose a classroom or laboratory to begin.'}
            >
              {activeSession ? (
                <div className="session-overview">
                  <div className="session-room-heading">
                    <span className="room-icon"><BookOpenCheck size={19} /></span>
                    <div><strong>{activeSession.roomName || currentRoom?.roomName || 'Classroom'}</strong><span>{activeSession.teacherName || profile?.name}</span></div>
                    <StatusBadge status="active">Session active</StatusBadge>
                  </div>
                  <div className="session-detail-list">
                    <span><Clock3 size={15} /> Started {formatDateTime(activeSession.startTime)}</span>
                    <span><MapPin size={15} /> Radius {activeSession.attendanceRadius || 30} m · GPS accuracy ±{Math.round(activeSession.teacherAccuracy || 0)} m</span>
                    <span><Clock3 size={15} /> Expires {formatDateTime(activeSession.expiresAt)}</span>
                  </div>
                  <div className="session-action-row">
                    <button type="button" className="button button-secondary" onClick={closeSession} disabled={Boolean(busyAction)}>
                      {busyAction === 'end-session' ? <span className="button-spinner" /> : <CheckCheck size={16} />}
                      {busyAction === 'end-session' ? 'Ending…' : 'End attendance'}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {rooms.length ? (
                    <div className="form-grid">
                      <label className="field field-wide">Classroom / lab
                        <select value={selectedRoomId} onChange={(event) => setSelectedRoom(event.target.value)}>
                          <option value="">Select a classroom or lab</option>
                          {rooms.map((room) => <option key={room.id} value={room.id}>{room.roomName} · {room.roomType === 'LAB' ? 'Lab' : 'Classroom'}</option>)}
                        </select>
                      </label>
                    </div>
                  ) : (
                    <EmptyState title={roomsState.loading ? 'Loading classrooms…' : 'No active classrooms available'}>
                      {roomsState.error
                        ? 'Classrooms could not be loaded. Refresh the page or contact an administrator.'
                        : 'An administrator needs to add active classrooms before you can start attendance.'}
                    </EmptyState>
                  )}
                  {locationAccuracy != null && (
                    <p className="inline-success"><MapPin size={15} /> GPS ready · accuracy ±{Math.round(locationAccuracy)} m</p>
                  )}
                  <button type="button" className="button button-primary full-button" onClick={startSession} disabled={!selectedRoomId || Boolean(activeSession) || Boolean(busyAction)}>
                    <Play size={16} fill="currentColor" /> {busyAction === 'start-session' ? 'Starting session…' : 'Start attendance'}
                  </button>
                </>
              )}
            </Panel>

            <Panel
              title="Students present"
              description={activeSession ? `${currentSessionRecords.length} marked present` : 'Attendance appears here when a session is active.'}
              action={activeSession && <span className="live-indicator"><i /> Live</span>}
            >
              {attendanceState.error ? (
                <p className="inline-error">Attendance records could not be loaded. Check your connection and try again.</p>
              ) : currentSessionRecords.length ? (
                <div className="request-list">
                  {currentSessionRecords.map((record) => (
                    <article className="request-card" key={record.id}>
                      {record.studentPhotoURL
                        ? <img className="avatar" src={record.studentPhotoURL} alt="" referrerPolicy="no-referrer" />
                        : <span className="avatar avatar-fallback">{record.studentName?.slice(0, 1) || 'S'}</span>}
                      <div className="request-student">
                        <strong>{record.studentName || 'Student'}</strong>
                        <span>{record.studentEmail || 'Student account'}</span>
                        <small>{formatDateTime(record.markedAt || record.requestedAt)} · {Math.round(record.calculatedDistance || record.studentLocation?.calculatedDistance || 0)} m away</small>
                      </div>
                      <StatusBadge status={record.status}>{record.status}</StatusBadge>
                    </article>
                  ))}
                </div>
              ) : (
                <EmptyState title={attendanceState.loading && activeSession ? 'Loading attendance…' : 'No students present yet'}>
                  {activeSession
                    ? 'Students who mark attendance will appear here automatically.'
                    : 'Start a session to receive student attendance requests.'}
                </EmptyState>
              )}
            </Panel>
          </div>

          <Panel title="Recent sessions" description="Your latest attendance activity">
            {sessionsState.error ? (
              <p className="inline-error">Session history could not be loaded.</p>
            ) : sessionsState.items.length ? (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Classroom / lab</th><th>Date</th><th>Status</th></tr></thead>
                  <tbody>
                    {sessionsState.items.slice(0, 5).map((session) => (
                      <tr key={session.id}>
                        <td><strong>{session.roomName || 'Classroom'}</strong></td>
                        <td>{formatDateTime(session.startTime)}</td>
                        <td><StatusBadge status={session.isActive && !isExpired(session) ? 'active' : isExpired(session) ? 'expired' : session.endReason || 'ended'}>{session.isActive && !isExpired(session) ? 'Active' : isExpired(session) ? 'Expired' : session.endReason || 'Ended'}</StatusBadge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="No sessions yet">Sessions you start will be listed here.</EmptyState>
            )}
          </Panel>
        </>
      ) : (
        <>
          <div className="history-summary-row">
            <div className="history-summary">
              <span className="metric-icon"><History size={18} /></span>
              <div><strong>{completedSessions.length}</strong><span>Completed sessions</span></div>
            </div>
            <div className="history-summary">
              <span className="metric-icon"><CheckCheck size={18} /></span>
              <div><strong>{attendanceRecords.length}</strong><span>Attendance records</span></div>
            </div>
          </div>
          <Panel title="Generate attendance report" description="Filter by classroom and date before viewing or exporting.">
            <form className="teacher-report-form" onSubmit={generateReport}>
              <label className="field">Classroom / lab
                <select value={reportFilters.roomId} onChange={(event) => updateReportFilter('roomId', event.target.value)}>
                  <option value="">All rooms</option>
                  {rooms.map((room) => <option value={room.id} key={room.id}>{room.roomName}</option>)}
                </select>
              </label>
              <label className="field">From date<input type="date" value={reportFilters.from} onChange={(event) => updateReportFilter('from', event.target.value)} /></label>
              <label className="field">To date<input type="date" value={reportFilters.to} onChange={(event) => updateReportFilter('to', event.target.value)} /></label>
              <div className="form-actions">
                <button type="submit" className="button button-primary" disabled={Boolean(busyAction)}>
                  <History size={15} /> {busyAction === 'generate-report' ? 'Generating…' : 'Generate report'}
                </button>
                <button type="button" className="button button-secondary" onClick={exportHistory} disabled={!reportResult?.records?.length}>
                  <Download size={15} /> Export CSV
                </button>
                <button type="button" className="button button-secondary" onClick={exportHistoryPdf} disabled={!reportResult?.records?.length}>
                  <Download size={15} /> Download PDF
                </button>
              </div>
            </form>
          </Panel>
          <Panel title="Attendance records" description="Students marked present in your sessions">
            {reportResult && (
              <p className="report-result-note">
                Showing {reportResult.records.length} report record{reportResult.records.length === 1 ? '' : 's'}.
                {reportResult.truncated && ' Refine the filters to see older records.'}
              </p>
            )}
            {attendanceState.error ? (
              <p className="inline-error">Attendance records could not be loaded. Refresh the page to retry.</p>
            ) : (reportResult?.records || attendanceRecords).length ? (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Student</th><th>Classroom</th><th>Date and time</th><th>Status</th></tr></thead>
                  <tbody>
                    {(reportResult?.records || attendanceRecords).map((record) => (
                      <tr key={record.id}>
                        <td><strong>{record.studentName || 'Student'}</strong><small className="table-subtext">{record.studentEmail}</small></td>
                        <td>{record.roomName}</td>
                        <td>{formatDateTime(record.requestedAt)}</td>
                        <td><StatusBadge status={record.status}>{record.status}</StatusBadge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title={reportResult ? 'No matching attendance' : 'No attendance records'}>
                {reportResult ? 'Adjust the report filters and generate it again.' : 'Records will appear after students submit a request.'}
              </EmptyState>
            )}
          </Panel>
          <Panel title="Previous sessions" description="Your completed and cancelled sessions">
            {completedSessions.length ? (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Classroom</th><th>Started</th><th>Ended</th><th>Reason</th></tr></thead>
                  <tbody>{completedSessions.map((session) => (
                    <tr key={session.id}>
                      <td><strong>{session.roomName || 'Classroom'}</strong></td>
                      <td>{formatDateTime(session.startTime)}</td>
                      <td>{formatDateTime(session.endTime)}</td>
                      <td><StatusBadge status={session.endReason || 'ended'}>{session.endReason || 'Ended'}</StatusBadge></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="No previous sessions">Completed sessions will appear here.</EmptyState>
            )}
          </Panel>
        </>
      )}
    </DashboardLayout>
  )
}
