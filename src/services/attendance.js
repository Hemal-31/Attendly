import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore'
import { db } from './firebase'
import { calculateDistanceMeters } from './location'

const ATTENDANCE_RADIUS_METERS = 30
const SESSION_DURATION_MS = 2 * 60 * 60 * 1000

function getRoomCollection(roomType) {
  if (roomType === 'CLASSROOM') return 'classrooms'
  if (roomType === 'LAB') return 'labs'
  throw new Error('Choose a valid classroom or laboratory.')
}

function validateLocation(location, maxAccuracy) {
  if (
    !location ||
    !Number.isFinite(location.latitude) ||
    !Number.isFinite(location.longitude) ||
    location.latitude < -90 ||
    location.latitude > 90 ||
    location.longitude < -180 ||
    location.longitude > 180
  ) {
    throw new Error('A valid GPS location is required.')
  }
  if (!Number.isFinite(location.accuracy) || location.accuracy <= 0 || location.accuracy > maxAccuracy) {
    throw new Error(`GPS accuracy must be ${maxAccuracy} metres or better. Retry your location check.`)
  }
}

export async function startAttendanceSession({ roomId, roomType, teacherId, teacherName, location }) {
  if (!db) throw new Error('Firebase is not configured.')
  if (!teacherId) throw new Error('Sign in as a teacher to start attendance.')
  validateLocation(location, 100)

  const roomRef = doc(collection(db, getRoomCollection(roomType)), roomId)
  const sessionRef = doc(collection(db, 'attendanceSessions'))
  const lockRef = doc(db, 'activeSessionLocks', `${roomType}_${roomId}`)
  const expiresAt = Timestamp.fromMillis(Date.now() + SESSION_DURATION_MS)

  await runTransaction(db, async (transaction) => {
    const [roomSnapshot, lockSnapshot] = await Promise.all([
      transaction.get(roomRef),
      transaction.get(lockRef),
    ])
    if (!roomSnapshot.exists() || roomSnapshot.get('isActive') !== true) {
      throw new Error('This classroom or laboratory is unavailable.')
    }

    const lock = lockSnapshot.data()
    if (
      lockSnapshot.exists() &&
      lock.isActive === true &&
      toDate(lock.expiresAt)?.getTime() > Date.now()
    ) {
      throw new Error('This room already has an active attendance session.')
    }

    transaction.set(sessionRef, {
      sessionId: sessionRef.id,
      teacherId,
      teacherName: teacherName || '',
      roomId,
      roomType,
      roomName: roomSnapshot.get('roomName'),
      teacherLatitude: location.latitude,
      teacherLongitude: location.longitude,
      teacherAccuracy: location.accuracy,
      attendanceRadius: ATTENDANCE_RADIUS_METERS,
      status: 'ACTIVE',
      startTime: serverTimestamp(),
      endTime: null,
      expiresAt,
      isActive: true,
      createdAt: serverTimestamp(),
    })
    transaction.set(lockRef, {
      sessionId: sessionRef.id,
      roomId,
      roomType,
      teacherId,
      isActive: true,
      startTime: serverTimestamp(),
      expiresAt,
      endTime: null,
    })
  })

  return { sessionId: sessionRef.id, expiresAt }
}

export async function endAttendanceSession({ sessionId, teacherId }) {
  if (!db) throw new Error('Firebase is not configured.')
  const sessionRef = doc(db, 'attendanceSessions', sessionId)

  await runTransaction(db, async (transaction) => {
    const sessionSnapshot = await transaction.get(sessionRef)
    if (!sessionSnapshot.exists()) throw new Error('The attendance session was not found.')
    const session = sessionSnapshot.data()
    if (session.teacherId !== teacherId) throw new Error('You can only end your own attendance session.')
    if (session.isActive !== true) throw new Error('This attendance session has already ended.')

    const lockRef = doc(db, 'activeSessionLocks', `${session.roomType}_${session.roomId}`)
    const lockSnapshot = await transaction.get(lockRef)
    if (!lockSnapshot.exists() || lockSnapshot.get('sessionId') !== sessionId) {
      throw new Error('This session is no longer active for the selected room.')
    }

    transaction.update(sessionRef, {
      isActive: false,
      status: 'ENDED',
      endTime: serverTimestamp(),
      endReason: 'ENDED',
    })
    transaction.update(lockRef, {
      isActive: false,
      endTime: serverTimestamp(),
    })
  })
}

export async function markStudentPresent({ sessionId, roomId, roomType, student, location }) {
  if (!db) throw new Error('Firebase is not configured.')
  if (!student?.uid) throw new Error('Sign in as a student to mark attendance.')
  validateLocation(location, 50)

  const roomRef = doc(collection(db, getRoomCollection(roomType)), roomId)
  const sessionRef = doc(db, 'attendanceSessions', sessionId)
  const attendanceId = `${student.uid}_${sessionId}`
  const attendanceRef = doc(db, 'attendance', attendanceId)

  const distanceMeters = await runTransaction(db, async (transaction) => {
    const [roomSnapshot, sessionSnapshot, attendanceSnapshot] = await Promise.all([
      transaction.get(roomRef),
      transaction.get(sessionRef),
      transaction.get(attendanceRef),
    ])
    if (!roomSnapshot.exists() || roomSnapshot.get('isActive') !== true) {
      throw new Error('This classroom or laboratory is no longer active.')
    }
    if (!sessionSnapshot.exists()) throw new Error('The attendance session is no longer available.')
    const session = sessionSnapshot.data()
    if (
      session.isActive !== true ||
      toDate(session.expiresAt)?.getTime() <= Date.now() ||
      session.roomId !== roomId ||
      session.roomType !== roomType
    ) {
      throw new Error('The attendance session has ended or expired.')
    }
    if (attendanceSnapshot.exists()) {
      throw new Error('You have already marked attendance for this session.')
    }

    const distance = calculateDistanceMeters(
      session.teacherLatitude,
      session.teacherLongitude,
      location.latitude,
      location.longitude,
    )
    if (distance > session.attendanceRadius) {
      throw new Error('You are outside the permitted attendance location. Please move closer to the classroom.')
    }
    transaction.set(attendanceRef, {
      studentId: student.uid,
      studentName: student.name || '',
      studentEmail: student.email || '',
      studentPhotoURL: student.photoURL || '',
      sessionId,
      roomId,
      roomType,
      roomName: session.roomName,
      teacherId: session.teacherId,
      teacherName: session.teacherName || '',
      studentLatitude: location.latitude,
      studentLongitude: location.longitude,
      studentAccuracy: location.accuracy,
      calculatedDistance: distance,
      status: 'PRESENT',
      requestedAt: serverTimestamp(),
      markedAt: serverTimestamp(),
    })
    return distance
  })

  return { distanceMeters }
}

export function captureCurrentLocation() {
  if (!navigator.geolocation) {
    return Promise.reject(new Error('Location is not supported by this browser.'))
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
      }),
      (error) => {
        const messages = {
          1: 'Location permission was denied. Allow location access and retry.',
          2: 'Your current location is unavailable. Check GPS and retry.',
          3: 'Location lookup timed out. Move to an open area and retry.',
        }
        reject(new Error(messages[error.code] || 'Unable to read your location. Please retry.'))
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    )
  })
}

function csvCell(value) {
  let text = ''
  if (value == null) text = ''
  else if (value instanceof Date) text = value.toISOString()
  else if (typeof value === 'object' && typeof value.toDate === 'function') {
    text = value.toDate().toISOString()
  } else if (typeof value === 'object') text = JSON.stringify(value)
  else text = String(value)

  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

export function downloadCsv(filename, columns, rows) {
  const content = [
    columns.map((column) => csvCell(column.label)).join(','),
    ...rows.map((row) => columns.map((column) => csvCell(row[column.key])).join(',')),
  ].join('\r\n')
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

export function downloadAttendancePdf(title, filename, columns, rows) {
  const document = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })
  document.setFontSize(18)
  document.text(title, 40, 42)
  document.setFontSize(9)
  document.text(`Generated ${new Date().toLocaleString()}`, 40, 60)
  autoTable(document, {
    startY: 76,
    head: [columns.map((column) => column.label)],
    body: rows.map((row) => columns.map((column) => (
      column.key === 'requestedAt'
        ? formatDateTime(row[column.key])
        : String(row[column.key] ?? '')
    ))),
    margin: { left: 40, right: 40 },
    styles: { fontSize: 8, cellPadding: 5, overflow: 'linebreak' },
    headStyles: { fillColor: [12, 52, 121] },
  })
  document.save(filename)
}

export function toDate(value) {
  if (!value) return null
  if (value instanceof Date) return value
  if (typeof value.toDate === 'function') return value.toDate()
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDate(value, options = {}) {
  const date = toDate(value)
  return date
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', ...options }).format(date)
    : '—'
}

export function formatDateTime(value) {
  const date = toDate(value)
  return date
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date)
    : '—'
}
