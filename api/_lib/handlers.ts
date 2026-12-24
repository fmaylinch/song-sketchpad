import { authenticate, isAuthConfigured } from './auth.js'
import { isDatabaseConfigured, pingDatabase } from './db.js'
import { errorResponse, handleOptions, HttpError, json, readJsonBody } from './http.js'
import {
  getProjectsRepo,
  ownerForCreate,
  parseCreateBody,
  parseUpdateBody,
} from './projects.js'

export { handleOptions }

export async function handleHealth(): Promise<Response> {
  try {
    let db: 'connected' | 'unconfigured' = 'unconfigured'
    if (isDatabaseConfigured()) {
      await pingDatabase()
      db = 'connected'
    }
    return json({
      ok: true,
      db,
      authConfigured: isAuthConfigured(),
    })
  } catch (error) {
    console.error(error)
    return json({ ok: false, db: 'error', authConfigured: isAuthConfigured() }, 500)
  }
}

async function requireAuth(request: Request) {
  const auth = await authenticate(request)
  if (!auth.ok) return { auth: null, response: json(auth.body, auth.status) }
  return { auth, response: null }
}

export async function handleProjectsCollection(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions()
  try {
    const { auth, response } = await requireAuth(request)
    if (!auth) return response!

    const repo = getProjectsRepo()
    if (request.method === 'GET') {
      const projects = await repo.list(auth)
      return json({ projects })
    }

    if (request.method === 'POST') {
      const body = await readJsonBody(request)
      const parsed = parseCreateBody(body)
      const project = await repo.create({
        id: parsed.id,
        name: parsed.name,
        data: parsed.data,
        ownerUserId: ownerForCreate(auth, parsed.ownerUserId),
      })
      return json({ project }, 201)
    }

    return json({ error: 'Method Not Allowed' }, 405)
  } catch (error) {
    return errorResponse(error)
  }
}

function projectIdFromRequest(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean)
  const id = parts[0] === 'api' && parts[1] === 'projects' ? parts[2] : parts.at(-1)
  if (!id) throw new HttpError(400, 'Project id is required')
  return decodeURIComponent(id)
}

export async function handleProjectItem(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions()
  try {
    const { auth, response } = await requireAuth(request)
    if (!auth) return response!

    const id = projectIdFromRequest(request)
    const repo = getProjectsRepo()

    if (request.method === 'GET') {
      const project = await repo.get(id, auth)
      if (!project) return json({ error: 'Not Found' }, 404)
      return json({ project })
    }

    if (request.method === 'PUT' || request.method === 'PATCH') {
      const body = await readJsonBody(request)
      const patch = parseUpdateBody(body)
      const project = await repo.update(id, auth, patch)
      if (!project) return json({ error: 'Not Found' }, 404)
      return json({ project })
    }

    if (request.method === 'DELETE') {
      const deleted = await repo.delete(id, auth)
      if (!deleted) return json({ error: 'Not Found' }, 404)
      return json({ deleted: true, id })
    }

    return json({ error: 'Method Not Allowed' }, 405)
  } catch (error) {
    return errorResponse(error)
  }
}
