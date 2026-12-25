import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose'

export async function adminIdentity(
  request: Request,
  issuer: string,
  audience: string,
  purgeClientId?: string
) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion')
  if (!token || !issuer || !audience) return null
  try {
    const url = new URL(issuer)
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.cloudflareaccess.com'))
      return null
    const keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer))
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'sub'],
    })
    return verifiedIdentity(request, payload, purgeClientId)
  } catch {
    return null
  }
}

// Only call with a verified Access application assertion.
export function verifiedIdentity(
  request: Request,
  payload: JWTPayload,
  purgeClientId?: string
) {
  if (payload.sub === '') {
    return purgeClientId &&
      payload.type === 'app' &&
      payload.common_name === purgeClientId &&
      request.method === 'POST' &&
      new URL(request.url).pathname === '/api/admin/cache'
      ? ('cache-only' as const)
      : null
  }
  return typeof payload.sub === 'string' && typeof payload.email === 'string'
    ? { id: payload.sub, email: payload.email }
    : null
}
