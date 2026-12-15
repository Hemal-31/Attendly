import { useMemo } from 'react'
import { useLiveCollection } from './useLiveFirestore'

export function useLiveRooms(enabled = true) {
  const classroomsState = useLiveCollection(
    'classrooms',
    [],
    { field: 'roomName' },
    enabled,
  )
  const labsState = useLiveCollection(
    'labs',
    [],
    { field: 'roomName' },
    enabled,
  )
  const items = useMemo(
    () => [...classroomsState.items, ...labsState.items]
      .sort((left, right) => String(left.roomName || '').localeCompare(String(right.roomName || ''))),
    [classroomsState.items, labsState.items],
  )

  return {
    items,
    loading: classroomsState.loading || labsState.loading,
    error: classroomsState.error || labsState.error,
  }
}
