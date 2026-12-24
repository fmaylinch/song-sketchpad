import { getAccessToken } from './auth'
import type { Song } from './types'

export interface CloudProject {
  id: string
  ownerUserId: string | null
  name: string
  data: unknown
  createdAt: string
  updatedAt: string
}

export type SyncStatus = 'idle' | 'saving' | 'saved' | 'error'

async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await getAccessToken()
  if (!token) throw new Error('Sign in to sync projects')
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  return fetch(path, { ...init, headers })
}

async function readError(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: string }
    return payload.error || `Request failed (${response.status})`
  } catch {
    return `Request failed (${response.status})`
  }
}

export async function listCloudProjects(): Promise<CloudProject[]> {
  const response = await apiFetch('/api/projects')
  if (!response.ok) throw new Error(await readError(response))
  const payload = (await response.json()) as { projects: CloudProject[] }
  return payload.projects ?? []
}

export async function createCloudProject(song: Song): Promise<CloudProject> {
  const response = await apiFetch('/api/projects', {
    method: 'POST',
    body: JSON.stringify({ id: song.id, name: song.title, data: song }),
  })
  if (!response.ok) throw new Error(await readError(response))
  const payload = (await response.json()) as { project: CloudProject }
  return payload.project
}

export async function updateCloudProject(song: Song): Promise<CloudProject> {
  const response = await apiFetch(`/api/projects/${encodeURIComponent(song.id)}`, {
    method: 'PUT',
    body: JSON.stringify({ name: song.title, data: song }),
  })
  if (response.status === 404) {
    return createCloudProject(song)
  }
  if (!response.ok) throw new Error(await readError(response))
  const payload = (await response.json()) as { project: CloudProject }
  return payload.project
}

export async function deleteCloudProject(id: string): Promise<void> {
  const response = await apiFetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
  if (response.status === 404) return
  if (!response.ok) throw new Error(await readError(response))
}

export function songFromProject(project: CloudProject, sanitize: (song: Song) => Song): Song {
  const data = (project.data ?? {}) as Song
  return sanitize({
    ...data,
    id: project.id,
    title: project.name || data.title,
    updatedAt: Date.parse(project.updatedAt) || data.updatedAt || Date.now(),
  })
}
