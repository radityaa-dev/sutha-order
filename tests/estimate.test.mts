import test from 'node:test'
import assert from 'node:assert/strict'
import { estimateMinutes } from '../lib/remote/estimate.ts'

test('estimate adds queue load and caps at 90', () => {
  assert.equal(estimateMinutes(15, 0), 15)
  assert.equal(estimateMinutes(15, 3), 21)
  assert.equal(estimateMinutes(90, 100), 90)
})
