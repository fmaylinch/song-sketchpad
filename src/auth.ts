import { createAuthClient } from '@neon/auth'
import { BetterAuthReactAdapter } from '@neon/auth/react/adapters'

const authUrl = import.meta.env.VITE_NEON_AUTH_URL?.trim() ?? ''

export const authConfigured = Boolean(authUrl)

export const authClient = authConfigured
  ? createAuthClient(authUrl, {
      adapter: BetterAuthReactAdapter(),
    })
  : null

function looksLikeJwt(value: string): boolean {
  return value.split('.').length === 3
}

export async function getAccessToken(): Promise<string | null> {
  if (!authClient) return null

  const client = authClient as typeof authClient & {
    token?: () => Promise<{ data?: { token?: string } | null }>
  }

  if (typeof client.token === 'function') {
    try {
      const result = await client.token()
      const token = result?.data?.token
      if (token) return token
    } catch {
      // Fall through to session / token endpoint.
    }
  }

  const session = await authClient.getSession()
  const sessionToken = session.data?.session?.token
  if (sessionToken && looksLikeJwt(sessionToken)) return sessionToken

  try {
    const response = await fetch(`${authUrl.replace(/\/$/, '')}/token`, {
      credentials: 'include',
    })
    if (response.ok) {
      const payload = (await response.json()) as { token?: string }
      if (payload.token) return payload.token
    }
  } catch {
    // Ignore network errors; caller handles missing token.
  }

  return sessionToken ?? null
}
