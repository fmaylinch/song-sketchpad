import { handleOptions, handleProjectItem } from '../_lib/handlers.js'

export function OPTIONS(): Response {
  return handleOptions()
}

export async function GET(request: Request): Promise<Response> {
  return handleProjectItem(request)
}

export async function PUT(request: Request): Promise<Response> {
  return handleProjectItem(request)
}

export async function PATCH(request: Request): Promise<Response> {
  return handleProjectItem(request)
}

export async function DELETE(request: Request): Promise<Response> {
  return handleProjectItem(request)
}
