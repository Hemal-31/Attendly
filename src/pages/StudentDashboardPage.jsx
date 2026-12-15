import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  BookOpenCheck,
  CheckCheck,
  Clock3,
  History,
  MapPin,
  MapPinCheck,
  RefreshCw,
  UsersRound,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import { DashboardLayout, EmptyState, MetricCard, Panel, StatusBadge } from '../components/DashboardLayout'
import { useLiveCollection } from '../hooks/useLiveFirestore'
import { useLiveRooms } from '../hooks/useLiveRooms'
import { sortAttendanceRecords } from '../services/attendanceRecords'
import { calculateDistanceMeters } from '../services/location'
import {
  captureCurrentLocation,
  markStudentPresent,
  formatDateTime,
  toDate,
} from '../services/attendance'

const navigation = [
  { id: 'dashboard', label: 'Dashboard', icon: Activity },
  { id: 'history', label: 'Attendance history', icon: History },
]

export default function StudentDashboardPage() {
  const { profile, logout } = useAuth()
  const [page, setPage] = useState('dashboard')
  const [selectedRoom, setSelectedRoom] = useState('')
  const [busy, setBusy] = useState(false)
  const [locationCheck, setLocationCheck] = useState(null)
  const [locationFeedback, setLocationFeedback] = useState(null)
  const [clock, setClock] = useState(0)

  const roomsState = useLiveRooms()
  const rooms = roomsState.items.filter((room) => room.isActive === true)
  const selectedRoomId = rooms.some((room) => room.id === selectedRoom) ? selectedRoom : ''
  const selectedRoomData = rooms.find((room) => room.id === selectedRoomId)
  const activeSessionsState = useLiveCollection(
    'attendanceSessions',
    [
      ['roomId', '==', selectedRoomId],
      ['roomType', '==', selectedRoomData?.roomType || ''],
      ['isActive', '==', true],
    ],
    null,
    Boolean(selectedRoomId && selectedRoomData?.roomType),
  )
  const attendanceState = useLiveCollection(
    'attendance',
    [['studentId', '==', profile?.uid || '']],
    null,
    Boolean(profile?.uid),
  )
  const attendanceRecords = useMemo(
    () => sortAttendanceRecords(attendanceState.items),
    [attendanceState.items],
  )
  const activeSession = activeSessionsState.items.find((session) => (
    session.isActive === true &&
    (!session.expiresAt || (session.expiresAt.toMillis?.() ?? new Date(session.expiresAt).getTime()) > clock)
  ))
  const verifiedLocation = locationCheck
    && activeSession
    && locationCheck.sessionId === activeSession.id
    && locationCheck.roomId === selectedRoomId
    ? locationCheck
    : null
  const locationMessage = locationFeedback
    && activeSession
    && locationFeedback.sessionId === activeSession.id
    && locationFeedback.roomId === selectedRoomId
    ? locationFeedback.message
    : ''
  const locationCheckFresh = Boolean(
    verifiedLocation &&
    clock >= verifiedLocation.checkedAt &&
    clock - verifiedLocation.checkedAt <= 60_000,
  )
  const attendanceRecord = activeSession
    ? attendanceRecords.find((record) => record.sessionId === activeSession.id)
    : null
  const attendanceCount = attendanceRecords.length
  const presentCount = attendanceRecords.filter((record) => record.status === 'PRESENT').length
  const attendancePercentage = attendanceCount
    ? Math.round((presentCount / attendanceCount) * 100)
    : 0

  useEffect(() => {
    const updateClock = () => setClock(Date.now())
    updateClock()
    const timer = window.setInterval(updateClock, 20_000)
    return () => window.clearInterval(timer)
  }, [])

  const checkLocation = async () => {
    if (!selectedRoomId) {
      toast.error('Choose your classroom or lab first.')
      return
    }
    if (!activeSession) {
      toast.error('No active attendance session is available for this classroom/lab.')
      return
    }
    setBusy(true)
    setLocationFeedback(null)
    try {
      const location = await captureCurrentLocation()
      if (!Number.isFinite(location.accuracy) || location.accuracy <= 0 || location.accuracy > 50) {
        throw new Error('GPS accuracy is insufficient. Retry when your location accuracy is 50 metres or better.')
      }
      const distance = calculateDistanceMeters(
        activeSession.teacherLatitude,
        activeSession.teacherLongitude,
        location.latitude,
        location.longitude,
      )
      const attendanceRadius = Number(activeSession.attendanceRadius || 30)
      const withinRadius = distance <= attendanceRadius
      const checkedAt = Date.now()
      setClock(checkedAt)
      setLocationCheck({
        roomId: selectedRoomId,
        sessionId: activeSession.id,
        location,
        distance,
        withinRadius,
        checkedAt,
      })
      if (!withinRadius) {
        setLocationFeedback({
          roomId: selectedRoomId,
          sessionId: activeSession.id,
          message: 'You are outside the permitted attendance location. Please move closer to the classroom.',
        })
      }
    } catch (error) {
      setLocationFeedback({
        roomId: selectedRoomId,
        sessionId: activeSession?.id,
        message: error.message || 'Unable to check your location. Please retry.',
      })
      toast.error(error.message || 'Unable to submit attendance. Please retry.')
    } finally {
      setBusy(false)
    }
  }

  const requestAttendance = async () => {
    if (!activeSession || !verifiedLocation?.withinRadius || !locationCheckFresh) {
      toast.error('Check your location before marking attendance.')
      return
    }
    setBusy(true)
    try {
      const result = await markStudentPresent({
        roomId: selectedRoomId,
        roomType: selectedRoomData.roomType,
        sessionId: activeSession.id,
        student: profile,
        location: verifiedLocation.location,
      })
      toast.success(`Attendance marked present${Number.isFinite(result.distanceMeters) ? ` · ${Math.round(result.distanceMeters)} m` : ''}.`)
      setLocationFeedback(null)
    } catch (error) {
      setLocationFeedback({
        roomId: selectedRoomId,
        sessionId: activeSession.id,
        message: error.message || 'Unable to submit attendance. Please retry.',
      })
      toast.error(error.message || 'Unable to submit attendance. Please retry.')
    } finally {
      setBusy(false)
    }
  }

  const retryLocation = () => {
    setLocationCheck(null)
    setLocationFeedback(null)
    checkLocation()
  }

  const activeRoom = selectedRoomData
  const title = page === 'dashboard' ? 'Student dashboard' : 'Attendance history'

  return (
    <DashboardLayout
      profile={profile}
      role="Student"
      activePage={page}
      navigation={navigation}
      onNavigate={setPage}
      onLogout={logout}
      title={title}
      subtitle={page === 'dashboard'
        ? 'Check your classroom session, mark attendance and track your progress.'
        : 'Your attendance records, session details and status.'}
    >
      {page === 'dashboard' ? (
        <>
          <div className="student-welcome-card">
            <div className="welcome-student">
              {profile?.photoURL
                ? <img className="avatar avatar-large" src={profile.photoURL} alt="" referrerPolicy="no-referrer" />
                : <span className="avatar avatar-large avatar-fallback">{profile?.name?.slice(0, 1) || 'S'}</span>}
              <div><p>Welcome back</p><h2>{profile?.name || 'Student'}</h2><span>{profile?.email || 'Student account'}</span></div>
            </div>
            <div className="attendance-score">
              <span className="score-check"><CheckCheck size={18} /></span>
              <div><strong>{attendancePercentage}%</strong><span>Of recorded requests</span></div>
              <div className="score-track"><i style={{ width: `${attendancePercentage}%` }} /></div>
            </div>
          </div>

          <div className="metric-grid student-metric-grid">
            <MetricCard label="Attendance rate" value={`${attendancePercentage}%`} detail="Of requests" icon={Activity} tone="green" />
            <MetricCard label="Days present" value={presentCount} detail={`of ${attendanceCount} records`} icon={CheckCheck} tone="blue" />
            <MetricCard label="Active rooms" value={rooms.length} detail="Available to select" icon={BookOpenCheck} tone="purple" />
          </div>

          <div className="student-dashboard-grid">
            <Panel title="Mark attendance" description="Free Spark mode checks GPS in this browser; this can be spoofed and is intended for testing.">
              {roomsState.error ? (
                <p className="inline-error">Classrooms could not be loaded. Check your connection and retry.</p>
              ) : roomsState.loading ? null : (
                <div className="form-grid">
                  <label className="field field-wide">Select classroom / lab
                    <select value={selectedRoomId} onChange={(event) => {
                      setSelectedRoom(event.target.value)
                      setLocationCheck(null)
                      setLocationFeedback(null)
                    }}>
                      <option value="">{rooms.length ? 'Select a classroom or lab' : 'No active rooms available'}</option>
                      {rooms.map((room) => <option value={room.id} key={`${room.roomType}-${room.id}`}>{room.roomName} · {room.roomType === 'LAB' ? 'Lab' : 'Classroom'}</option>)}
                    </select>
                  </label>
                </div>
              )}

              {roomsState.error ? null : roomsState.loading ? (
                <div className="app-state table-loading"><span className="spinner" /> Loading classrooms and laboratories…</div>
              ) : !selectedRoomId ? (
                <div className="no-session-card">
                  <span className="no-session-icon"><MapPin size={21} /></span>
                  <strong>Select a classroom or laboratory.</strong>
                  <p>Choose an active room to check for a teacher-created attendance session.</p>
                  <button type="button" className="button button-primary full-button mark-present-button" disabled>
                    <MapPinCheck size={17} /> Mark me present
                  </button>
                </div>
              ) : activeSessionsState.error ? (
                <p className="inline-error">Active session could not be checked. Try again in a moment.</p>
              ) : activeSessionsState.loading ? (
                <div className="app-state table-loading"><span className="spinner" /> Checking for an active attendance session…</div>
              ) : activeSession ? (
                <div className="active-session-card">
                  <div className="active-session-top">
                    <span className="session-icon"><BookOpenCheck size={18} /></span>
                    <div><strong>{activeSession.roomName || activeRoom?.roomName}</strong><span>Teacher {activeSession.teacherName || 'Attendly teacher'}</span></div>
                    <StatusBadge status="active">Live</StatusBadge>
                  </div>
                  <div className="session-detail-list">
                    <span><Clock3 size={15} /> Started {formatDateTime(activeSession.startTime)}</span>
                    <span><MapPin size={15} /> Permitted radius {activeSession.attendanceRadius || 30} metres</span>
                  </div>
                  {attendanceRecord ? (
                    <div className={`request-status-card status-card-${attendanceRecord.status.toLowerCase()}`}>
                      {attendanceRecord.status === 'PENDING' ? <Clock3 size={19} /> : <CheckCheck size={19} />}
                      <div><strong>{attendanceRecord.status === 'PENDING' ? 'Waiting for teacher approval' : attendanceRecord.status === 'PRESENT' ? 'You are marked present' : 'Request rejected'}</strong>
                        <span>{attendanceRecord.status === 'PENDING'
                          ? 'Your teacher will review your request shortly.'
                          : attendanceRecord.status === 'REJECTED'
                            ? (attendanceRecord.rejectionReason || 'Please contact your teacher if you need help.')
                            : 'Your attendance has been recorded for this session.'}</span>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button type="button" className="button button-secondary full-button" onClick={checkLocation} disabled={busy || activeSessionsState.loading}>
                        {busy ? <span className="button-spinner" /> : <MapPin size={17} />}
                        {busy ? 'Checking location…' : verifiedLocation ? 'Check location again' : 'Check my location'}
                      </button>
                      {verifiedLocation && (
                        <p className={verifiedLocation.withinRadius ? 'inline-success' : 'inline-error'}>
                          GPS accuracy ±{Math.round(verifiedLocation.location.accuracy)} m · {Math.round(verifiedLocation.distance)} m from the session location
                        </p>
                      )}
                      {verifiedLocation && !locationCheckFresh && (
                        <p className="inline-error">Location check expired. Check your location again before marking attendance.</p>
                      )}
                      {locationMessage && (
                        <div className="location-error">
                          <p>{locationMessage}</p>
                          {!locationMessage.includes('outside the permitted attendance location') && (
                            <button type="button" className="button button-secondary" onClick={retryLocation} disabled={busy}>
                              <RefreshCw size={15} /> Retry location
                            </button>
                          )}
                        </div>
                      )}
                      <button
                        type="button"
                        className="button button-primary full-button mark-present-button"
                        onClick={requestAttendance}
                        disabled={busy || !verifiedLocation?.withinRadius || !locationCheckFresh || roomsState.loading || activeSessionsState.loading}
                      >
                        {busy ? <span className="button-spinner" /> : <MapPinCheck size={17} />}
                        {busy ? 'Submitting attendance…' : 'Mark me present'}
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <div className="no-session-card">
                  <span className="no-session-icon"><MapPin size={21} /></span>
                  <strong>{rooms.length
                    ? `No active attendance session for ${activeRoom?.roomName || 'this classroom/lab'}.`
                    : 'No active classrooms or laboratories are available.'}</strong>
                  <p>{rooms.length
                    ? 'The attendance button stays disabled until a teacher starts a session for this room.'
                    : 'An administrator will add and activate classrooms or laboratories for your account.'}</p>
                  <span className="room-selection-note">{activeRoom ? `${activeRoom.roomName} selected` : 'Choose a classroom above'}</span>
                  <button type="button" className="button button-primary full-button mark-present-button" disabled>
                    <MapPinCheck size={17} /> Mark me present
                  </button>
                </div>
              )}
            </Panel>

            <Panel
              title="Recent attendance"
              description="Your latest attendance updates"
              action={<button type="button" className="text-button" onClick={() => setPage('history')}>View all <span>→</span></button>}
            >
              {attendanceState.error ? (
                <p className="inline-error">Attendance history could not be loaded.</p>
              ) : attendanceRecords.length ? (
                <div className="recent-attendance-list">
                  {attendanceRecords.slice(0, 5).map((record) => (
                    <article className="recent-attendance-item" key={record.id}>
                      <span className={`recent-record-icon record-${record.status?.toLowerCase()}`}>
                        {record.status === 'PRESENT' ? <CheckCheck size={16} /> : record.status === 'PENDING' ? <Clock3 size={16} /> : <UsersRound size={16} />}
                      </span>
                      <div><strong>{record.roomName || 'Classroom'}</strong><span>{formatDateTime(record.requestedAt)}</span></div>
                      <StatusBadge status={record.status}>{record.status}</StatusBadge>
                    </article>
                  ))}
                </div>
              ) : (
                <EmptyState title="No attendance yet">Your attendance records will show here.</EmptyState>
              )}
            </Panel>
          </div>
          {roomsState.error && <p className="inline-error">{roomsState.error.message}</p>}
        </>
      ) : (
        <>
          <div className="metric-grid student-metric-grid">
            <MetricCard label="Attendance percentage" value={`${attendancePercentage}%`} detail="Of requests" icon={Activity} tone="green" />
            <MetricCard label="Present" value={presentCount} detail="Attendance records" icon={CheckCheck} tone="blue" />
            <MetricCard label="Total sessions" value={attendanceCount} detail="Recorded" icon={UsersRound} tone="purple" />
          </div>
          <Panel title="Attendance details" description="Date, classroom, teacher and your attendance status">
            {attendanceState.error ? (
              <p className="inline-error">Attendance history could not be loaded. Please retry later.</p>
            ) : attendanceRecords.length ? (
              <div className="attendance-detail-list">
                {attendanceRecords.map((record) => (
                  <article className="attendance-detail-card" key={record.id}>
                    <div className="detail-calendar"><span>{new Intl.DateTimeFormat(undefined, { day: '2-digit' }).format(toDate(record.requestedAt) || new Date(0))}</span><small>{new Intl.DateTimeFormat(undefined, { month: 'short' }).format(toDate(record.requestedAt) || new Date(0))}</small></div>
                    <div className="attendance-record-info">
                      <strong>{record.roomName || 'Classroom'}</strong>
                      <span>{formatDateTime(record.requestedAt)}</span>
                      <small>Teacher: {record.teacherName || 'Attendly teacher'}</small>
                      {record.rejectionReason && <small className="rejection-reason">Reason: {record.rejectionReason}</small>}
                    </div>
                    <StatusBadge status={record.status}>{record.status}</StatusBadge>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState title="Your record is empty">Attend a live classroom session to see your attendance details.</EmptyState>
            )}
          </Panel>
        </>
      )}
    </DashboardLayout>
  )
}
