import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeRoomName } from './roomValidation.js'

test('normalizes classroom and laboratory names', () => {
  assert.equal(normalizeRoomName(' h106 ', 'CLASSROOM'), 'H106')
  assert.equal(normalizeRoomName('l204', 'LAB'), 'L204')
})

test('rejects invalid prefixes, room types, and short names', () => {
  assert.throws(() => normalizeRoomName('L204', 'CLASSROOM'), /Classroom names must start with H/)
  assert.throws(() => normalizeRoomName('H106', 'LAB'), /Laboratory names must start with L/)
  assert.throws(() => normalizeRoomName('H10', 'CLASSROOM'), /at least three digits/)
  assert.throws(() => normalizeRoomName('H106', 'OFFICE'), /Choose a classroom or laboratory/)
})
