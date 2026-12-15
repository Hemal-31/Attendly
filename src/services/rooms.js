import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore'
import { db } from './firebase'
import { normalizeRoomName } from './roomValidation'

const initialRooms = [
  ...['H101', 'H102', 'H103', 'H104', 'H105'].map((roomName) => ({
    roomName,
    roomType: 'CLASSROOM',
  })),
  ...['L201', 'L202', 'L203'].map((roomName) => ({
    roomName,
    roomType: 'LAB',
  })),
]

function roomsCollection(roomType) {
  if (roomType === 'CLASSROOM') return collection(db, 'classrooms')
  if (roomType === 'LAB') return collection(db, 'labs')
  throw new Error('Choose a classroom or laboratory.')
}

function normalizedExistingName(room) {
  return String(room.roomName || '').trim().toUpperCase()
}

export async function ensureInitialRooms(adminUid) {
  if (!db) throw new Error('Firebase is not configured.')
  if (!adminUid) throw new Error('An administrator account is required to initialize rooms.')

  const [classroomsSnapshot, labsSnapshot] = await Promise.all([
    getDocs(query(collection(db, 'classrooms'))),
    getDocs(query(collection(db, 'labs'))),
  ])
  const existing = [
    ...classroomsSnapshot.docs
      .filter((room) => room.get('roomType') !== 'LAB')
      .map((room) => ({ ...room.data(), id: room.id })),
    ...labsSnapshot.docs.map((room) => ({ ...room.data(), id: room.id })),
  ]
  const legacyLabs = classroomsSnapshot.docs.filter((room) => room.get('roomType') === 'LAB')
  const existingLabNames = new Set(
    labsSnapshot.docs.map((room) => normalizedExistingName(room.data())),
  )
  const defaultRoomNames = new Set(initialRooms.map((room) => room.roomName))
  for (const legacyLab of legacyLabs) {
    const roomName = normalizedExistingName(legacyLab.data())
    if (!roomName) throw new Error(`Legacy laboratory ${legacyLab.id} is missing its room name.`)
    if (defaultRoomNames.has(legacyLab.id) && roomName !== legacyLab.id) {
      throw new Error(`Legacy laboratory ${legacyLab.id} conflicts with a default room ID. Resolve it before setup.`)
    }
    if (existingLabNames.has(roomName)) {
      throw new Error(`Duplicate laboratory records exist for ${roomName}. Resolve them before setup.`)
    }
    existingLabNames.add(roomName)
    existing.push({ ...legacyLab.data(), id: legacyLab.id })
  }
  const pending = initialRooms.filter((room) => {
    const matches = existing.filter(
      (storedRoom) => normalizedExistingName(storedRoom) === room.roomName,
    )
    if (matches.length > 1) {
      throw new Error(`Duplicate Firestore room records exist for ${room.roomName}.`)
    }
    if (matches.length && matches[0].roomType !== room.roomType) {
      throw new Error(`${room.roomName} exists in the wrong Firestore room collection.`)
    }
    return matches.length === 0
  })
  const references = pending.map((room) => doc(roomsCollection(room.roomType), room.roomName))
  const legacyLabReferences = legacyLabs.map((room) => (
    doc(collection(db, 'labs'), room.id)
  ))
  const legacySourceReferences = legacyLabs.map((room) => (
    doc(collection(db, 'classrooms'), room.id)
  ))

  return runTransaction(db, async (transaction) => {
    const [snapshots, legacySnapshots, targetLabSnapshots] = await Promise.all([
      Promise.all(references.map((reference) => transaction.get(reference))),
      Promise.all(legacySourceReferences.map((reference) => transaction.get(reference))),
      Promise.all(legacyLabReferences.map((reference) => transaction.get(reference))),
    ])

    snapshots.forEach((snapshot, index) => {
      const room = pending[index]
      if (snapshot.exists() && (
        snapshot.get('roomName') !== room.roomName ||
        snapshot.get('roomType') !== room.roomType
      )) {
        throw new Error(`Room document ${room.roomName} already exists with different room data.`)
      }
    })
    legacySnapshots.forEach((snapshot, index) => {
      if (!snapshot.exists() || snapshot.get('roomType') !== 'LAB') {
        throw new Error(`Legacy laboratory ${legacyLabs[index].id} changed during setup. Retry setup.`)
      }
      if (targetLabSnapshots[index].exists()) {
        throw new Error(`Laboratory document ${legacyLabs[index].id} already exists in labs.`)
      }
    })

    let createdCount = 0
    pending.forEach((room, index) => {
      if (snapshots[index].exists()) return
      const roomId = references[index].id
      transaction.set(references[index], {
        roomId,
        ...room,
        isActive: true,
        createdAt: serverTimestamp(),
        createdBy: adminUid,
      })
      createdCount += 1
    })
    legacySnapshots.forEach((snapshot, index) => {
      const source = snapshot.data()
      transaction.set(legacyLabReferences[index], {
        roomId: legacySnapshots[index].id,
        roomName: source.roomName,
        roomType: 'LAB',
        isActive: typeof source.isActive === 'boolean' ? source.isActive : true,
        createdAt: source.createdAt || serverTimestamp(),
        createdBy: source.createdBy || adminUid,
      })
      transaction.delete(legacySourceReferences[index])
    })
    return { created: createdCount, migrated: legacySnapshots.length }
  })
}

export async function createRoom({ roomName: inputName, roomType, adminUid }) {
  if (!db) throw new Error('Firebase is not configured.')
  if (!adminUid) throw new Error('An administrator account is required.')
  const roomName = normalizeRoomName(inputName, roomType)
  const roomsRef = roomsCollection(roomType)
  const roomRef = doc(roomsRef, roomName)
  const [classroomsSnapshot, labsSnapshot] = await Promise.all([
    getDocs(query(collection(db, 'classrooms'))),
    getDocs(query(collection(db, 'labs'))),
  ])
  const existingName = [...classroomsSnapshot.docs, ...labsSnapshot.docs].some(
    (room) => normalizedExistingName(room.data()) === roomName,
  )
  if (existingName) throw new Error(`${roomName} already exists.`)

  await runTransaction(db, async (transaction) => {
    const existingRoom = await transaction.get(roomRef)
    if (existingRoom.exists()) throw new Error(`${roomName} already exists.`)

    transaction.set(roomRef, {
      roomId: roomName,
      roomName,
      roomType,
      isActive: true,
      createdAt: serverTimestamp(),
      createdBy: adminUid,
    })
  })

  return roomName
}

export async function setRoomActive(room, isActive) {
  if (!db) throw new Error('Firebase is not configured.')
  if (typeof isActive !== 'boolean') throw new Error('Room status must be active or inactive.')
  const roomRef = doc(roomsCollection(room.roomType), room.id)

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(roomRef)
    if (!snapshot.exists()) throw new Error('Room was not found.')
    transaction.update(roomRef, { isActive })
  })
}
