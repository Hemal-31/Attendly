import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateDistanceMeters } from './location.js'

test('calculates zero distance for identical coordinates', () => {
  assert.equal(calculateDistanceMeters(12.9716, 77.5946, 12.9716, 77.5946), 0)
})

test('calculates a symmetric distance in metres', () => {
  const eastward = calculateDistanceMeters(0, 0, 0, 1)
  assert.ok(Math.abs(eastward - 111_195) < 10)
  assert.equal(eastward, calculateDistanceMeters(0, 1, 0, 0))
})

test('rejects invalid coordinates', () => {
  assert.throws(() => calculateDistanceMeters(91, 0, 0, 0), /invalid GPS location/)
})
