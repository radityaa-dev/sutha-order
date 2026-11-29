import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isValidIndonesianPhone,
  normalizePhone,
  maskPhone,
} from '../lib/remote/phone.ts'

test('normalizes Indonesian mobile numbers', () => {
  assert.equal(normalizePhone('0812-3456-7890'), '081234567890')
  assert.equal(normalizePhone('+62 812 3456 7890'), '081234567890')
  assert.equal(normalizePhone('6281234567890'), '081234567890')
  assert.equal(normalizePhone('(0812) 3456-7890'), '081234567890')
})

test('accepts 08xx and rejects invalid numbers', () => {
  assert.equal(isValidIndonesianPhone('081234567890'), true)
  assert.equal(isValidIndonesianPhone('08123456'), false)
  assert.equal(isValidIndonesianPhone('02112345678'), false)
  assert.equal(isValidIndonesianPhone('0812abc456789'), false)
})

test('masks phone for staff who lack PII permission', () => {
  assert.equal(maskPhone('081234567890'), '********7890')
})
