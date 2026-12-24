import { timingSafeEqual } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

export type AuthSuccess =
  | { mode: 'api_token'; userId: null }
  | { mode: 'user'; userId: string }

export type AuthFailure = {
  ok: false
  status: 401
  body: { error: 'Unauthorized' }
}

export type AuthResult = ({ ok: true } & AuthSuccess) | AuthFailure

const unauthorized: AuthFailure = {
  ok: false,
  status: 401,
  body: { error: 'Unauthorized' },
}

let jwks: JWTVerifyGetKey | null = null

export function resetAuthCacheForTests(): void {
  jwks = null
}

function getJwks(): JWTVerifyGetKey {
  const jwksUrl = process.env.NEON_AUTH_JWKS_URL
  if (!jwksUrl) {
    throw new Error('NEON_AUTH_JWKS_URL is not configured')
  }
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(jwksUrl))
  }
  return jwks
}

function readBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization') ?? request.headers.get('Authorization')
  if (!header) return null
  const match = header.match(/^Bearer\s+(.+)$/i)
  const token = match?.[1]?.trim()
  return token ? token : null
}

function tokensMatch(provided: string, expected: string): boolean {
  const providedBytes = Buffer.from(provided)
  const expectedBytes = Buffer.from(expected)
  if (providedBytes.length !== expectedBytes.length) return false
  return timingSafeEqual(providedBytes, expectedBytes)
}

function allowedIssuers(): string[] {
  const baseUrl = process.env.NEON_AUTH_BASE_URL
  if (!baseUrl) return []
  const issuers = new Set<string>([baseUrl])
  try {
    issuers.add(new URL(baseUrl).origin)
  } catch {
    // Ignore invalid base URL; JWT verification will fail closed.
  }
  if (baseUrl.endsWith('/')) issuers.add(baseUrl.slice(0, -1))
  else issuers.add(`${baseUrl}/`)
  return [...issuers]
}

export async function authenticate(request: Request): Promise<AuthResult> {
  const token = readBearerToken(request)
  if (!token) return unauthorized

  const apiToken = process.env.SKETCHPAD_API_TOKEN
  if (apiToken && tokensMatch(token, apiToken)) {
    return { ok: true, mode: 'api_token', userId: null }
  }

  try {
    const issuers = allowedIssuers()
    if (!process.env.NEON_AUTH_JWKS_URL || issuers.length === 0) {
      return unauthorized
    }
    const { payload } = await jwtVerify(token, getJwks(), {
      issuer: issuers,
      algorithms: ['EdDSA'],
    })
    const subject = typeof payload.sub === 'string' ? payload.sub.trim() : ''
    if (!subject) return unauthorized
    return { ok: true, mode: 'user', userId: subject }
  } catch {
    return unauthorized
  }
}

export function isAuthConfigured(): boolean {
  return Boolean(process.env.NEON_AUTH_BASE_URL && process.env.NEON_AUTH_JWKS_URL)
}
