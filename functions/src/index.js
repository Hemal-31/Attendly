const { initializeApp } = require('firebase-admin/app')
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore')
const { setGlobalOptions } = require('firebase-functions/v2')
const { onCall, HttpsError } = require('firebase-functions/v2/https')
const { onSchedule } = require('firebase-functions/v2/scheduler')
const logger = require('firebase-functions/logger')
const { calculateDistance, isValidCoordinate } = require('./location')

initializeApp()
setGlobalOptions({ region: 'us-central1', maxInstances: 10 })

const db = getFirestore()
const ROLES = new Set(['ADMIN', 'TEACHER', 'STUDENT'])
const MAX_STUDENT_ACCURACY_METERS = 50
const MAX_TEACHER_ACCURACY_METERS = 100
const DEFAULT_ATTENDANCE_RADIUS_METERS = 30
const DEFAULT_SESSION_DURATION_MINUTES = 120

function fail(code, message) {
  throw new HttpsError(code, message)
}

async function requireUser(request, allowedRoles = []) {
  if (!request.auth) fail('unauthenticated', 'Sign in to continue.')
  const snapshot = await db.collection('users').doc(request.auth.uid).get()
  if (!snapshot.exists) fail('permission-denied', 'Your account profile is not configured.')
  const user = snapshot.data()
  if (user.isActive !== true) fail('permission-denied', 'Your account is inactive.')
  if (!ROLES.has(user.role)) fail('permission-denied', 'Your account role is not configured.')
  if (allowedRoles.length && !allowedRoles.includes(user.role)) {
    fail('permission-denied', 'Your account does not have permission for this action.')
  }
  return { uid: request.auth.uid, ...user }
}

function requiredString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail('invalid-argument', `${label} is required.`)
  }
  return value.trim()
}

function getRoomType(value) {
  if (value !== 'CLASSROOM' && value !== 'LAB') {
    fail('invalid-argument', 'Choose a valid classroom or laboratory.')
  }
  return value
}

function getRoomReference(roomId, roomType) {
  const collectionName = roomType === 'LAB' ? 'labs' : 'classrooms'
  return db.collection(collectionName).doc(roomId)
}

function validateLocation(location, maxAccuracy) {
  if (!location || !isValidCoordinate(location.latitude, location.longitude)) {
    fail('invalid-argument', 'A valid GPS location is required.')
  }
  if (
    !Number.isFinite(location.accuracy) ||
    location.accuracy <= 0 ||
    location.accuracy > maxAccuracy
  ) {
    fail(
      'failed-precondition',
      `GPS accuracy is insufficient. Retry with accuracy of ${maxAccuracy} meters or better.`,
    )
  }
  return {
    latitude: location.latitude,
    longitude: location.longitude,
    accuracy: location.accuracy,
  }
}

function getAttendanceId(studentId, sessionId) {
  return `${studentId}_${sessionId}`
}

function addDateFilter(query, from, to) {
  let nextQuery = query
  if (from) {
    const fromDate = new Date(from)
    if (Number.isNaN(fromDate.getTime())) fail('invalid-argument', 'Invalid from date.')
    nextQuery = nextQuery.where('requestedAt', '>=', Timestamp.fromDate(fromDate))
  }
  if (to) {
    const toDate = new Date(to)
    if (Number.isNaN(toDate.getTime())) fail('invalid-argument', 'Invalid to date.')
    nextQuery = nextQuery.where('requestedAt', '<=', Timestamp.fromDate(toDate))
  }
  return nextQuery
}

function toClientValue(value) {
  if (value instanceof Timestamp) return value.toDate().toISOString()
  if (Array.isArray(value)) return value.map(toClientValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, nestedValue]) => [key, toClientValue(nestedValue)]),
    )
  }
  return value
}

exports.createAttendanceSession = onCall(async (request) => {
  const teacher = await requireUser(request, ['TEACHER'])
  const roomId = requiredString(request.data?.roomId, 'Room')
  const roomType = getRoomType(request.data?.roomType)
  const location = validateLocation(
    request.data?.location,
    MAX_TEACHER_ACCURACY_METERS,
  )
  const roomRef = getRoomReference(roomId, roomType)
  const sessionRef = db.collection('attendanceSessions').doc()
  const sessionLockRef = db
    .collection('activeSessionLocks')
    .doc(`${roomType}_${roomId}`)
  const nowMillis = Date.now()
  const expiresAt = Timestamp.fromMillis(
    nowMillis + DEFAULT_SESSION_DURATION_MINUTES * 60_000,
  )
  const activeSessionsQuery = db
    .collection('attendanceSessions')
    .where('roomId', '==', roomId)
    .where('roomType', '==', roomType)
    .where('isActive', '==', true)

  await db.runTransaction(async (transaction) => {
    const [roomSnapshot, activeSessions, existingLock] = await Promise.all([
      transaction.get(roomRef),
      transaction.get(activeSessionsQuery),
      transaction.get(sessionLockRef),
    ])
    if (
      !roomSnapshot.exists ||
      roomSnapshot.get('isActive') !== true ||
      roomSnapshot.get('roomType') !== roomType
    ) {
      fail('failed-precondition', 'This classroom or laboratory is unavailable.')
    }

    if (existingLock.exists) {
      const lockedSessionId = existingLock.get('sessionId')
      const lockedSession = lockedSessionId
        ? await transaction.get(db.collection('attendanceSessions').doc(lockedSessionId))
        : null
      if (
        lockedSession?.exists &&
        lockedSession.get('isActive') === true &&
        lockedSession.get('expiresAt')?.toMillis() > nowMillis
      ) {
        fail('already-exists', 'This room already has an active attendance session.')
      }
    }

    for (const activeSession of activeSessions.docs) {
      const currentExpiry = activeSession.get('expiresAt')
      if (currentExpiry?.toMillis() > nowMillis) {
        fail('already-exists', 'This room already has an active attendance session.')
      }
      transaction.update(activeSession.ref, {
        isActive: false,
        status: 'EXPIRED',
        endTime: FieldValue.serverTimestamp(),
        endReason: 'EXPIRED',
      })
    }

    transaction.create(sessionRef, {
      sessionId: sessionRef.id,
      teacherId: teacher.uid,
      teacherName: teacher.name || '',
      roomId,
      roomType,
      roomName: roomSnapshot.get('roomName'),
      teacherLatitude: location.latitude,
      teacherLongitude: location.longitude,
      teacherAccuracy: location.accuracy,
      attendanceRadius: DEFAULT_ATTENDANCE_RADIUS_METERS,
      status: 'ACTIVE',
      startTime: FieldValue.serverTimestamp(),
      endTime: null,
      expiresAt,
      isActive: true,
      isCancelled: false,
      createdAt: FieldValue.serverTimestamp(),
    })
    transaction.set(sessionLockRef, {
      sessionId: sessionRef.id,
      roomId,
      roomType,
      updatedAt: FieldValue.serverTimestamp(),
    })
  })

  return { sessionId: sessionRef.id, expiresAt: expiresAt.toDate().toISOString() }
})

exports.requestAttendance = onCall(async (request) => {
  const student = await requireUser(request, ['STUDENT'])
  const roomId = requiredString(request.data?.roomId, 'Room')
  const roomType = getRoomType(request.data?.roomType)
  const sessionId = requiredString(request.data?.sessionId, 'Attendance session')
  const location = validateLocation(request.data?.location, MAX_STUDENT_ACCURACY_METERS)
  const roomRef = getRoomReference(roomId, roomType)
  const activeSessionsQuery = db
    .collection('attendanceSessions')
    .where('roomId', '==', roomId)
    .where('roomType', '==', roomType)
    .where('isActive', '==', true)
  const sessionsSnapshot = await activeSessionsQuery.get()
  const now = Date.now()
  const activeSessions = sessionsSnapshot.docs.filter(
    (session) => session.get('expiresAt')?.toMillis() > now,
  )

  if (activeSessions.length === 0) {
    fail('not-found', `No active attendance session for ${roomId}.`)
  }
  if (activeSessions.length !== 1) {
    logger.error('Multiple active sessions found for room', { roomId, roomType })
    fail('failed-precondition', 'This room has conflicting active sessions. Contact an administrator.')
  }

  const sessionSnapshot = activeSessions[0]
  if (sessionSnapshot.id !== sessionId) {
    fail('failed-precondition', 'The selected attendance session has changed. Refresh and retry.')
  }
  const session = sessionSnapshot.data()
  if (
    !isValidCoordinate(session.teacherLatitude, session.teacherLongitude) ||
    !Number.isFinite(session.attendanceRadius) ||
    session.attendanceRadius <= 0
  ) {
    logger.error('Invalid session location data', { sessionId })
    fail('failed-precondition', 'The teacher location for this session could not be verified.')
  }

  const distance = calculateDistance(
    session.teacherLatitude,
    session.teacherLongitude,
    location.latitude,
    location.longitude,
  )
  if (distance > session.attendanceRadius) {
    fail(
      'permission-denied',
      'You are outside the permitted attendance location. Please move closer to the classroom.',
    )
  }

  const attendanceRef = db
    .collection('attendance')
    .doc(getAttendanceId(student.uid, sessionSnapshot.id))
  const roundedDistance = Math.round(distance * 10) / 10
  const record = {
    studentId: student.uid,
    studentName: student.name || '',
    studentEmail: student.email || '',
    studentPhotoURL: student.photoURL || '',
    sessionId: sessionSnapshot.id,
    teacherId: session.teacherId,
    teacherName: session.teacherName || '',
    roomId: session.roomId,
    roomType: session.roomType,
    roomName: session.roomName,
    studentLatitude: location.latitude,
    studentLongitude: location.longitude,
    studentAccuracy: location.accuracy,
    calculatedDistance: roundedDistance,
    studentLocation: {
      ...location,
      calculatedDistance: roundedDistance,
    },
    locationValidated: true,
    status: 'PRESENT',
    requestedAt: FieldValue.serverTimestamp(),
    markedAt: FieldValue.serverTimestamp(),
  }

  await db.runTransaction(async (transaction) => {
    const [currentSession, existingAttendance, currentRoom] = await Promise.all([
      transaction.get(sessionSnapshot.ref),
      transaction.get(attendanceRef),
      transaction.get(roomRef),
    ])
    if (
      !currentRoom.exists ||
      currentRoom.get('isActive') !== true ||
      currentRoom.get('roomType') !== roomType
    ) {
      fail('failed-precondition', 'This classroom or laboratory is unavailable.')
    }
    if (
      !currentSession.exists ||
      currentSession.get('isActive') !== true ||
      currentSession.get('status') !== 'ACTIVE' ||
      currentSession.get('roomId') !== roomId ||
      currentSession.get('roomType') !== roomType
    ) {
      fail('failed-precondition', 'This attendance session has ended or changed.')
    }
    if (currentSession.get('expiresAt')?.toMillis() <= Date.now()) {
      fail('failed-precondition', 'This attendance session has expired.')
    }
    if (existingAttendance.exists) {
      fail('already-exists', 'You have already been marked present for this session.')
    }
    transaction.create(attendanceRef, record)
  })

  return {
    attendanceId: attendanceRef.id,
    status: 'PRESENT',
    distanceMeters: roundedDistance,
  }
})

exports.endAttendanceSession = onCall(async (request) => {
  const teacher = await requireUser(request, ['TEACHER'])
  const sessionId = requiredString(request.data?.sessionId, 'Session')
  const sessionRef = db.collection('attendanceSessions').doc(sessionId)

  await db.runTransaction(async (transaction) => {
    const sessionSnapshot = await transaction.get(sessionRef)
    if (!sessionSnapshot.exists) fail('not-found', 'Attendance session was not found.')
    const session = sessionSnapshot.data()
    if (session.teacherId !== teacher.uid) {
      fail('permission-denied', 'You can only end your own attendance sessions.')
    }
    if (session.isActive !== true || session.status !== 'ACTIVE') {
      fail('failed-precondition', 'This attendance session has already ended.')
    }
    const sessionLockRef = db
      .collection('activeSessionLocks')
      .doc(`${session.roomType}_${session.roomId}`)
    const lockSnapshot = await transaction.get(sessionLockRef)
    transaction.update(sessionRef, {
      isActive: false,
      status: 'ENDED',
      endTime: FieldValue.serverTimestamp(),
      endReason: 'ENDED',
    })
    if (lockSnapshot.exists && lockSnapshot.get('sessionId') === sessionId) {
      transaction.delete(sessionLockRef)
    }
  })
  return { sessionId, status: 'ENDED', isActive: false }
})

exports.getAttendanceReports = onCall(async (request) => {
  const user = await requireUser(request, ['ADMIN', 'TEACHER', 'STUDENT'])
  let query = db.collection('attendance')
  if (user.role === 'TEACHER') {
    if (request.data?.teacherId && request.data.teacherId !== user.uid) {
      fail('permission-denied', 'Teachers can only report on their own attendance sessions.')
    }
    query = query.where('teacherId', '==', user.uid)
  } else if (user.role === 'STUDENT') {
    query = query.where('studentId', '==', user.uid)
  } else {
    if (request.data?.teacherId) query = query.where('teacherId', '==', request.data.teacherId)
    if (request.data?.studentId) query = query.where('studentId', '==', request.data.studentId)
  }
  if (request.data?.roomId) query = query.where('roomId', '==', request.data.roomId)
  query = addDateFilter(query, request.data?.from, request.data?.to)
  const records = await query.orderBy('requestedAt', 'desc').limit(500).get()
  return {
    records: records.docs.map((document) => ({
      id: document.id,
      ...toClientValue(document.data()),
    })),
    truncated: records.size === 500,
  }
})

exports.expireAttendanceSessions = onSchedule('every 5 minutes', async () => {
  const now = Timestamp.now()
  const expiredSessions = await db
    .collection('attendanceSessions')
    .where('isActive', '==', true)
    .where('expiresAt', '<=', now)
    .limit(400)
    .get()
  if (expiredSessions.empty) return

  const batch = db.batch()
  for (const document of expiredSessions.docs) {
    batch.update(document.ref, {
      isActive: false,
      status: 'EXPIRED',
      endTime: FieldValue.serverTimestamp(),
      endReason: 'EXPIRED',
    })
  }
  await batch.commit()
  logger.info('Expired attendance sessions', { count: expiredSessions.size })
})
