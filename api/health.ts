import { handleHealth, handleOptions } from './_lib/handlers'

export function OPTIONS(): Response {
  return handleOptions()
}

export async function GET(): Promise<Response> {
  return handleHealth()
}
