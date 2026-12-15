const test = require('node:test')
const assert = require('node:assert/strict')
const { calculateDistance, isValidCoordinate } = require('../src/location')

test('distance is zero for matching coordinates', () => {
  assert.equal(calculateDistance(12.9716, 77.5946, 12.9716, 77.5946), 0)
})

test('distance is symmetric and approximately correct for one longitude degree', () => {
  const eastward = calculateDistance(0, 0, 0, 1)
  const westward = calculateDistance(0, 1, 0, 0)
  assert.ok(Math.abs(eastward - 111_195) < 10)
  assert.equal(eastward, westward)
})

test('coordinate validation rejects out-of-range and non-finite values', () => {
  assert.equal(isValidCoordinate(90, 180), true)
  assert.equal(isValidCoordinate(-91, 0), false)
  assert.equal(isValidCoordinate(0, Number.NaN), false)
})
