import { rejects } from 'node:assert/strict'
import { expect, test } from 'bun:test'
import { verifiedIdentity } from '../src/server/auth'
import { purgeHeaders } from '../scripts/purge-cache'

const id = 'purge.access'
const service = { type: 'app', sub: '', common_name: id }
const request = (path = '/api/admin/cache', method = 'POST') =>
  new Request('https://days.ohn.sh' + path, { method })

test('only the designated Access service can POST cache invalidations', () => {
  expect(verifiedIdentity(request(), service, id)).toBe('cache-only')
  expect(verifiedIdentity(request(), service)).toBeNull()
  expect(verifiedIdentity(request(), service, 'other.access')).toBeNull()
  expect(verifiedIdentity(request(), { ...service, type: 'org' }, id)).toBeNull()
  expect(verifiedIdentity(request(undefined, 'GET'), service, id)).toBeNull()
  for (const path of ['/admin/', '/api/admin/events', '/api/admin/cache/extra']) {
    expect(verifiedIdentity(request(path), service, id)).toBeNull()
  }
})

test('admin identity still requires a user subject and email', () => {
  const email = 'user@example.org'
  expect(verifiedIdentity(request(), { sub: 'user', email })).toEqual({
    id: 'user',
    email,
  })
  expect(verifiedIdentity(request(), { sub: 'user' })).toBeNull()
  expect(verifiedIdentity(request(), { ...service, email })).toBeNull()
})

test('purge clients prefer service credentials and never mix them with user credentials', async () => {
  const user = { DAYS_ACCESS_JWT: 'jwt' }
  expect(
    await purgeHeaders({
      ...user,
      DAYS_PURGE_CLIENT_ID: id,
      DAYS_PURGE_CLIENT_SECRET: 'secret',
    })
  ).toEqual({ 'CF-Access-Client-Id': id, 'CF-Access-Client-Secret': 'secret' })
  expect(await purgeHeaders(user)).toEqual({
    Cookie: 'CF_Authorization=jwt',
    'Cf-Access-Jwt-Assertion': 'jwt',
  })
  await rejects(purgeHeaders({ ...user, DAYS_PURGE_CLIENT_ID: id }), /Set both/)
  await rejects(purgeHeaders({ ...user, DAYS_PURGE_CLIENT_SECRET: 'secret' }), /Set both/)
})
