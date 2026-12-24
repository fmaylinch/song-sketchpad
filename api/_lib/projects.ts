import type { AuthSuccess } from './auth.js'
import { ensureProjectsTable, getSql } from './db.js'
import { HttpError, isRecord } from './http.js'

export interface ProjectRecord {
  id: string
  ownerUserId: string | null
  name: string
  data: unknown
  createdAt: string
  updatedAt: string
}

interface ProjectRow {
  id: string
  owner_user_id: string | null
  name: string
  data: unknown
  created_at: string | Date
  updated_at: string | Date
}

export interface ProjectsRepo {
  list(auth: AuthSuccess): Promise<ProjectRecord[]>
  get(id: string, auth: AuthSuccess): Promise<ProjectRecord | null>
  create(input: {
    id: string
    ownerUserId: string | null
    name: string
    data: unknown
  }): Promise<ProjectRecord>
  update(
    id: string,
    auth: AuthSuccess,
    patch: { name?: string; data?: unknown },
  ): Promise<ProjectRecord | null>
  delete(id: string, auth: AuthSuccess): Promise<boolean>
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function mapRow(row: ProjectRow): ProjectRecord {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    name: row.name,
    data: row.data,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  }
}

function canAccess(row: ProjectRow | ProjectRecord, auth: AuthSuccess): boolean {
  if (auth.mode === 'api_token') return true
  const owner = 'owner_user_id' in row ? row.owner_user_id : row.ownerUserId
  return owner === auth.userId || owner === null
}

class NeonProjectsRepo implements ProjectsRepo {
  async list(auth: AuthSuccess): Promise<ProjectRecord[]> {
    await ensureProjectsTable()
    const sql = getSql()
    const rows =
      auth.mode === 'api_token'
        ? ((await sql`
            SELECT id, owner_user_id, name, data, created_at, updated_at
            FROM projects
            ORDER BY updated_at DESC
          `) as ProjectRow[])
        : ((await sql`
            SELECT id, owner_user_id, name, data, created_at, updated_at
            FROM projects
            WHERE owner_user_id = ${auth.userId} OR owner_user_id IS NULL
            ORDER BY updated_at DESC
          `) as ProjectRow[])
    return rows.map(mapRow)
  }

  async get(id: string, auth: AuthSuccess): Promise<ProjectRecord | null> {
    await ensureProjectsTable()
    const sql = getSql()
    const rows = (await sql`
      SELECT id, owner_user_id, name, data, created_at, updated_at
      FROM projects
      WHERE id = ${id}
      LIMIT 1
    `) as ProjectRow[]
    const row = rows[0]
    if (!row || !canAccess(row, auth)) return null
    return mapRow(row)
  }

  async create(input: {
    id: string
    ownerUserId: string | null
    name: string
    data: unknown
  }): Promise<ProjectRecord> {
    await ensureProjectsTable()
    const sql = getSql()
    try {
      const rows = (await sql`
        INSERT INTO projects (id, owner_user_id, name, data)
        VALUES (${input.id}, ${input.ownerUserId}, ${input.name}, ${JSON.stringify(input.data)}::jsonb)
        RETURNING id, owner_user_id, name, data, created_at, updated_at
      `) as ProjectRow[]
      return mapRow(rows[0])
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (message.includes('duplicate key') || message.includes('unique')) {
        throw new HttpError(409, 'Project already exists')
      }
      throw error
    }
  }

  async update(
    id: string,
    auth: AuthSuccess,
    patch: { name?: string; data?: unknown },
  ): Promise<ProjectRecord | null> {
    const existing = await this.get(id, auth)
    if (!existing) return null
    const sql = getSql()
    const nextName = patch.name ?? existing.name
    const nextData = patch.data === undefined ? existing.data : patch.data
    const claimOwner = auth.mode === 'user' ? auth.userId : existing.ownerUserId
    const rows = (await sql`
      UPDATE projects
      SET
        name = ${nextName},
        data = ${JSON.stringify(nextData)}::jsonb,
        owner_user_id = COALESCE(owner_user_id, ${claimOwner}),
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING id, owner_user_id, name, data, created_at, updated_at
    `) as ProjectRow[]
    return rows[0] ? mapRow(rows[0]) : null
  }

  async delete(id: string, auth: AuthSuccess): Promise<boolean> {
    const existing = await this.get(id, auth)
    if (!existing) return false
    const sql = getSql()
    const rows = (await sql`
      DELETE FROM projects
      WHERE id = ${id}
      RETURNING id
    `) as Array<{ id: string }>
    return rows.length > 0
  }
}

export class MemoryProjectsRepo implements ProjectsRepo {
  rows = new Map<string, ProjectRow>()

  private visible(auth: AuthSuccess): ProjectRow[] {
    return [...this.rows.values()]
      .filter((row) => canAccess(row, auth))
      .sort((a, b) => toIso(b.updated_at).localeCompare(toIso(a.updated_at)))
  }

  async list(auth: AuthSuccess): Promise<ProjectRecord[]> {
    return this.visible(auth).map(mapRow)
  }

  async get(id: string, auth: AuthSuccess): Promise<ProjectRecord | null> {
    const row = this.rows.get(id)
    if (!row || !canAccess(row, auth)) return null
    return mapRow(row)
  }

  async create(input: {
    id: string
    ownerUserId: string | null
    name: string
    data: unknown
  }): Promise<ProjectRecord> {
    if (this.rows.has(input.id)) throw new HttpError(409, 'Project already exists')
    const now = new Date().toISOString()
    const row: ProjectRow = {
      id: input.id,
      owner_user_id: input.ownerUserId,
      name: input.name,
      data: input.data,
      created_at: now,
      updated_at: now,
    }
    this.rows.set(row.id, row)
    return mapRow(row)
  }

  async update(
    id: string,
    auth: AuthSuccess,
    patch: { name?: string; data?: unknown },
  ): Promise<ProjectRecord | null> {
    const row = this.rows.get(id)
    if (!row || !canAccess(row, auth)) return null
    if (patch.name !== undefined) row.name = patch.name
    if (patch.data !== undefined) row.data = patch.data
    if (auth.mode === 'user' && row.owner_user_id === null) {
      row.owner_user_id = auth.userId
    }
    row.updated_at = new Date().toISOString()
    return mapRow(row)
  }

  async delete(id: string, auth: AuthSuccess): Promise<boolean> {
    const row = this.rows.get(id)
    if (!row || !canAccess(row, auth)) return false
    this.rows.delete(id)
    return true
  }
}

let repo: ProjectsRepo = new NeonProjectsRepo()

export function getProjectsRepo(): ProjectsRepo {
  return repo
}

export function setProjectsRepoForTests(next: ProjectsRepo | null): void {
  repo = next ?? new NeonProjectsRepo()
}

function looksLikeSketch(body: Record<string, unknown>): boolean {
  return Array.isArray(body.sections) || typeof body.bpm === 'number' || typeof body.key === 'string'
}

export function parseCreateBody(body: unknown): {
  id: string
  name: string
  data: unknown
  ownerUserId: string | null | undefined
} {
  if (!isRecord(body)) throw new HttpError(400, 'Request body must be a JSON object')

  const sketch = looksLikeSketch(body)
  const data = body.data !== undefined ? body.data : sketch ? body : undefined
  if (data === undefined) {
    throw new HttpError(400, 'Project data is required')
  }
  if (!isRecord(data) && !Array.isArray(data)) {
    throw new HttpError(400, 'Project data must be a JSON object or array')
  }

  const rawName =
    (typeof body.name === 'string' && body.name.trim()) ||
    (typeof body.title === 'string' && body.title.trim()) ||
    (isRecord(data) && typeof data.title === 'string' && data.title.trim()) ||
    ''
  if (!rawName) throw new HttpError(400, 'Project name is required')

  const id =
    typeof body.id === 'string' && body.id.trim() ? body.id.trim() : crypto.randomUUID()

  const ownerUserId =
    body.ownerUserId === undefined
      ? undefined
      : body.ownerUserId === null
        ? null
        : typeof body.ownerUserId === 'string'
          ? body.ownerUserId
          : (() => {
              throw new HttpError(400, 'ownerUserId must be a string or null')
            })()

  return { id, name: rawName, data, ownerUserId }
}

export function parseUpdateBody(body: unknown): { name?: string; data?: unknown } {
  if (!isRecord(body)) throw new HttpError(400, 'Request body must be a JSON object')
  const patch: { name?: string; data?: unknown } = {}
  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim()) {
      throw new HttpError(400, 'Project name must be a non-empty string')
    }
    patch.name = body.name.trim()
  }
  if (body.data !== undefined) {
    if (!isRecord(body.data) && !Array.isArray(body.data)) {
      throw new HttpError(400, 'Project data must be a JSON object or array')
    }
    patch.data = body.data
  } else if (looksLikeSketch(body) && body.name === undefined && body.id === undefined) {
    patch.data = body
    if (typeof body.title === 'string' && body.title.trim()) patch.name = body.title.trim()
  }
  return patch
}

export function ownerForCreate(auth: AuthSuccess, requested: string | null | undefined): string | null {
  if (auth.mode === 'user') return auth.userId
  return requested ?? null
}
