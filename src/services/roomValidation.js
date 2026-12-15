export function normalizeRoomName(value, roomType) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('Enter a room name.')
  }
  const roomName = value.trim().toUpperCase()
  const pattern = roomType === 'CLASSROOM' ? /^H\d{3,}$/ : /^L\d{3,}$/
  if (!['CLASSROOM', 'LAB'].includes(roomType) || !pattern.test(roomName)) {
    throw new Error(roomType === 'CLASSROOM'
      ? 'Classroom names must start with H and contain at least three digits.'
      : roomType === 'LAB'
        ? 'Laboratory names must start with L and contain at least three digits.'
        : 'Choose a classroom or laboratory.')
  }
  return roomName
}
