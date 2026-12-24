import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetAuthCacheForTests } from '../api/_lib/auth'
import { MemoryProjectsRepo, setProjectsRepoForTests } from '../api/_lib/projects'
import { handleProjectItem, handleProjectsCollection } from '../api/_lib/handlers'

const { jwtVerify } = vi.hoisted(() => ({
  jwtVerify: vi.fn(),
}))

vi.mock('jose', () => ({
  createRemoteJWKSet: vi.fn(() => 'jwks'),
  jwtVerify,
}))

function authHeader(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
}

async function jsonOf(response: Response) {
  return response.json() as Promise<Record<string, unknown>>
}

describe('/api/projects CRUD and ownership', () => {
  const originalEnv = { ...process.env }
  let repo: MemoryProjectsRepo

  beforeEach(() => {
    process.env.SKETCHPAD_API_TOKEN = 'assistant-token'
    process.env.NEON_AUTH_BASE_URL = 'https://auth.example.test/neondb/auth'
    process.env.NEON_AUTH_JWKS_URL = 'https://auth.example.test/neondb/auth/.well-known/jwks.json'
    resetAuthCacheForTests()
    repo = new MemoryProjectsRepo()
    setProjectsRepoForTests(repo)
    jwtVerify.mockReset()
  })

  afterEach(() => {
    setProjectsRepoForTests(null)
    process.env = { ...originalEnv }
  })

  it('lets the API token create unowned projects that signed-in users can see', async () => {
    const created = await handleProjectsCollection(
      new Request('http://localhost/api/projects', {
        method: 'POST',
        headers: authHeader('assistant-token'),
        body: JSON.stringify({
          name: 'Assistant idea',
          data: { title: 'Assistant idea', bpm: 100, key: 'A', sections: [] },
        }),
      }),
    )
    expect(created.status).toBe(201)
    const createdBody = await jsonOf(created)
    const project = createdBody.project as { id: string; ownerUserId: string | null }
    expect(project.ownerUserId).toBeNull()

    jwtVerify.mockResolvedValue({ payload: { sub: 'user_abc' } })
    const listed = await handleProjectsCollection(
      new Request('http://localhost/api/projects', {
        headers: authHeader('user-jwt'),
      }),
    )
    expect(listed.status).toBe(200)
    const listBody = await jsonOf(listed)
    const projects = listBody.projects as Array<{ id: string }>
    expect(projects.map((item) => item.id)).toContain(project.id)
  })

  it('hides another user project and supports get/update/delete for the owner', async () => {
    await repo.create({
      id: 'owned-1',
      ownerUserId: 'user_abc',
      name: 'Mine',
      data: { title: 'Mine' },
    })
    await repo.create({
      id: 'owned-2',
      ownerUserId: 'someone_else',
      name: 'Theirs',
      data: { title: 'Theirs' },
    })

    jwtVerify.mockResolvedValue({ payload: { sub: 'user_abc' } })

    const hidden = await handleProjectItem(
      new Request('http://localhost/api/projects/owned-2', {
        headers: authHeader('user-jwt'),
      }),
    )
    expect(hidden.status).toBe(404)

    const fetched = await handleProjectItem(
      new Request('http://localhost/api/projects/owned-1', {
        headers: authHeader('user-jwt'),
      }),
    )
    expect(fetched.status).toBe(200)

    const updated = await handleProjectItem(
      new Request('http://localhost/api/projects/owned-1', {
        method: 'PUT',
        headers: authHeader('user-jwt'),
        body: JSON.stringify({ name: 'Renamed', data: { title: 'Renamed' } }),
      }),
    )
    expect(updated.status).toBe(200)
    const updatedBody = await jsonOf(updated)
    expect((updatedBody.project as { name: string }).name).toBe('Renamed')

    const patched = await handleProjectItem(
      new Request('http://localhost/api/projects/owned-1', {
        method: 'PATCH',
        headers: authHeader('user-jwt'),
        body: JSON.stringify({ name: 'Patched' }),
      }),
    )
    expect(patched.status).toBe(200)

    const deleted = await handleProjectItem(
      new Request('http://localhost/api/projects/owned-1', {
        method: 'DELETE',
        headers: authHeader('user-jwt'),
      }),
    )
    expect(deleted.status).toBe(200)
    expect(await jsonOf(deleted)).toEqual({ deleted: true, id: 'owned-1' })
  })

  it('claims unowned projects on user update and accepts sketch-shaped POST bodies', async () => {
    const created = await handleProjectsCollection(
      new Request('http://localhost/api/projects', {
        method: 'POST',
        headers: authHeader('assistant-token'),
        body: JSON.stringify({
          title: 'Loose sketch',
          bpm: 96,
          key: 'C',
          sections: [{ id: 's1' }],
        }),
      }),
    )
    expect(created.status).toBe(201)
    const id = ((await jsonOf(created)).project as { id: string }).id

    jwtVerify.mockResolvedValue({ payload: { sub: 'user_abc' } })
    const updated = await handleProjectItem(
      new Request(`http://localhost/api/projects/${id}`, {
        method: 'PATCH',
        headers: authHeader('user-jwt'),
        body: JSON.stringify({ name: 'Claimed' }),
      }),
    )
    expect(updated.status).toBe(200)
    expect(((await jsonOf(updated)).project as { ownerUserId: string }).ownerUserId).toBe('user_abc')
  })

  it('returns 401 without credentials', async () => {
    const response = await handleProjectsCollection(new Request('http://localhost/api/projects'))
    expect(response.status).toBe(401)
    expect(await jsonOf(response)).toEqual({ error: 'Unauthorized' })
  })
})
