import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const jwtVerify = vi.fn()
const createRemoteJWKSet = vi.fn(() => 'jwks')

vi.mock('jose', () => ({
  createRemoteJWKSet,
  jwtVerify,
}))

const { authenticate, resetAuthCacheForTests } = await import('../api/_lib/auth')

function requestWithToken(token?: string): Request {
  const headers = new Headers()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  return new Request('http://localhost/api/projects', { headers })
}

describe('api/_lib/auth', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    resetAuthCacheForTests()
    jwtVerify.mockReset()
    createRemoteJWKSet.mockClear()
    process.env.SKETCHPAD_API_TOKEN = 'test-api-token-value'
    process.env.NEON_AUTH_BASE_URL = 'https://auth.example.test/neondb/auth'
    process.env.NEON_AUTH_JWKS_URL = 'https://auth.example.test/neondb/auth/.well-known/jwks.json'
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('accepts a matching SKETCHPAD_API_TOKEN', async () => {
    const result = await authenticate(requestWithToken('test-api-token-value'))
    expect(result).toEqual({ ok: true, mode: 'api_token', userId: null })
    expect(jwtVerify).not.toHaveBeenCalled()
  })

  it('rejects an invalid API token and missing bearer token', async () => {
    jwtVerify.mockRejectedValue(new Error('bad jwt'))
    await expect(authenticate(requestWithToken('wrong-token-value-xxxx'))).resolves.toMatchObject({
      ok: false,
      status: 401,
      body: { error: 'Unauthorized' },
    })
    await expect(authenticate(requestWithToken())).resolves.toMatchObject({
      ok: false,
      status: 401,
    })
  })

  it('accepts a valid mocked Neon Auth JWT', async () => {
    jwtVerify.mockResolvedValue({ payload: { sub: 'user_123' } })
    const result = await authenticate(requestWithToken('header.payload.sig'))
    expect(result).toEqual({ ok: true, mode: 'user', userId: 'user_123' })
    expect(jwtVerify).toHaveBeenCalled()
    const options = jwtVerify.mock.calls[0]?.[2] as { issuer: string[] }
    expect(options.issuer).toContain('https://auth.example.test')
    expect(options.issuer).toContain('https://auth.example.test/neondb/auth')
  })

  it('rejects a JWT with an empty subject', async () => {
    jwtVerify.mockResolvedValue({ payload: { sub: '   ' } })
    const result = await authenticate(requestWithToken('header.payload.sig'))
    expect(result).toMatchObject({ ok: false, status: 401 })
  })
})
