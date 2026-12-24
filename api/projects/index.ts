import { handleOptions, handleProjectsCollection } from '../_lib/handlers.js'

export function OPTIONS(): Response {
  return handleOptions()
}

export async function GET(request: Request): Promise<Response> {
  return handleProjectsCollection(request)
}

export async function POST(request: Request): Promise<Response> {
  return handleProjectsCollection(request)
}
