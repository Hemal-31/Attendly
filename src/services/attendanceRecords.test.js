import assert from 'node:assert/strict'
import test from 'node:test'
import { sortAttendanceRecords } from './attendanceRecords.js'

test('sorts attendance records by requested, marked, then creation timestamp', () => {
  const records = sortAttendanceRecords([
    { id: 'legacy', markedAt: '2026-12-14T10:00:00Z' },
    { id: 'newer', requestedAt: '2026-12-15T10:00:00Z' },
    { id: 'oldest', createdAt: '2026-12-13T10:00:00Z' },
  ])

  assert.deepEqual(records.map((record) => record.id), ['newer', 'legacy', 'oldest'])
  assert.equal(records[1].requestedAt, records[1].markedAt)
})
