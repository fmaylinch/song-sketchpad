import type { IncomingMessage, ServerResponse } from 'node:http'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

async function readBody(req: IncomingMessage): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return undefined
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  return chunks.length ? Buffer.concat(chunks) : undefined
}

function toHeaders(req: IncomingMessage): Headers {
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (!value) continue
    headers.set(key, Array.isArray(value) ? value.join(',') : value)
  }
  return headers
}

async function writeResponse(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status
  response.headers.forEach((value, key) => {
    res.setHeader(key, value)
  })
  const buffer = Buffer.from(await response.arrayBuffer())
  res.end(buffer)
}

function localApiPlugin(): Plugin {
  return {
    name: 'song-sketchpad-local-api',
    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.root, '')
      for (const [key, value] of Object.entries(env)) {
        if (process.env[key] === undefined) process.env[key] = value
      }

      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? ''
        if (!url.startsWith('/api/')) {
          next()
          return
        }

        try {
          const host = req.headers.host ?? 'localhost:5173'
          const request = new Request(`http://${host}${url}`, {
            method: req.method,
            headers: toHeaders(req),
            body: await readBody(req),
          })
          const pathname = new URL(request.url).pathname
          let response: Response

          if (pathname === '/api/health') {
            const mod = await server.ssrLoadModule('/api/health.ts')
            response =
              request.method === 'OPTIONS'
                ? (mod.OPTIONS as () => Response)()
                : await (mod.GET as () => Promise<Response>)()
          } else if (pathname === '/api/projects' || pathname === '/api/projects/') {
            const mod = await server.ssrLoadModule('/api/projects/index.ts')
            if (request.method === 'OPTIONS') response = (mod.OPTIONS as () => Response)()
            else if (request.method === 'POST') response = await (mod.POST as (req: Request) => Promise<Response>)(request)
            else response = await (mod.GET as (req: Request) => Promise<Response>)(request)
          } else if (pathname.startsWith('/api/projects/')) {
            const mod = await server.ssrLoadModule('/api/projects/[id].ts')
            if (request.method === 'OPTIONS') response = (mod.OPTIONS as () => Response)()
            else if (request.method === 'PUT') response = await (mod.PUT as (req: Request) => Promise<Response>)(request)
            else if (request.method === 'PATCH') response = await (mod.PATCH as (req: Request) => Promise<Response>)(request)
            else if (request.method === 'DELETE') response = await (mod.DELETE as (req: Request) => Promise<Response>)(request)
            else response = await (mod.GET as (req: Request) => Promise<Response>)(request)
          } else {
            response = new Response(JSON.stringify({ error: 'Not Found' }), {
              status: 404,
              headers: { 'Content-Type': 'application/json' },
            })
          }

          await writeResponse(res, response)
        } catch (error) {
          console.error(error)
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Internal Server Error' }))
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localApiPlugin()],
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
})
