import { neon, type NeonQueryFunction } from '@neondatabase/serverless'

let sqlClient: NeonQueryFunction<false, false> | null = null
let ensurePromise: Promise<void> | null = null

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL)
}

export function getSql(): NeonQueryFunction<false, false> {
  const url = process.env.DATABASE_URL
  if (!url) {
    throw new Error('DATABASE_URL is not configured')
  }
  if (!sqlClient) {
    sqlClient = neon(url)
  }
  return sqlClient
}

export async function ensureProjectsTable(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      const sql = getSql()
      await sql`
        CREATE TABLE IF NOT EXISTS projects (
          id TEXT PRIMARY KEY,
          owner_user_id TEXT,
          name TEXT NOT NULL,
          data JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `
      await sql`
        CREATE INDEX IF NOT EXISTS projects_owner_updated_idx
          ON projects (owner_user_id, updated_at DESC)
      `
    })().catch((error) => {
      ensurePromise = null
      throw error
    })
  }
  await ensurePromise
}

export async function pingDatabase(): Promise<void> {
  const sql = getSql()
  await sql`SELECT 1`
}
