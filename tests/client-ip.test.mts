import test from 'node:test'
import assert from 'node:assert/strict'
import { clientIp } from '../lib/remote/ip.ts'

function fakeHeaders(values: Record<string, string>) {
  const map = new Map(Object.entries(values).map(([k, v]) => [k.toLowerCase(), v]))
  return { get: (name: string) => map.get(name.toLowerCase()) ?? null } as any
}

test('prefers x-real-ip over forwarded chains', () => {
  const headers = fakeHeaders({
    'x-real-ip': '203.0.113.9',
    'x-forwarded-for': '1.2.3.4, 203.0.113.9',
  })
  assert.equal(clientIp(headers), '203.0.113.9')
})

test('uses the rightmost forwarded hop, not the client-supplied leftmost', () => {
  const headers = fakeHeaders({ 'x-forwarded-for': '9.9.9.9, 198.51.100.7' })
  assert.equal(clientIp(headers), '198.51.100.7')
})

test('prefers the platform header when present', () => {
  const headers = fakeHeaders({
    'x-vercel-forwarded-for': '192.0.2.44',
    'x-forwarded-for': '9.9.9.9',
  })
  assert.equal(clientIp(headers), '192.0.2.44')
})

test('falls back to anonymous when no header is present', () => {
  assert.equal(clientIp(fakeHeaders({})), 'anonymous')
})

test('rejects values that are not IP addresses', () => {
  assert.equal(clientIp(fakeHeaders({ 'x-real-ip': 'not-an-ip' })), 'anonymous')
  assert.equal(clientIp(fakeHeaders({ 'x-forwarded-for': 'evil, also-evil' })), 'anonymous')
})

test('skips a spoofed hop and uses the nearest valid proxy hop', () => {
  const headers = fakeHeaders({ 'x-forwarded-for': 'not-an-ip, 198.51.100.7' })
  assert.equal(clientIp(headers), '198.51.100.7')
})

test('rejects over-long header values', () => {
  const long = '1'.repeat(60)
  assert.equal(clientIp(fakeHeaders({ 'x-real-ip': long })), 'anonymous')
})

test('accepts IPv6 addresses', () => {
  assert.equal(clientIp(fakeHeaders({ 'x-real-ip': '2001:db8::1' })), '2001:db8::1')
})
