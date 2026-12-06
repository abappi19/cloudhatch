import { Elysia } from 'elysia'
import { consoleFiles } from '../services/console-files.macro' with { type: 'macro' }

const files = new Map(Object.entries(consoleFiles()).map(([path, base64]) => [path, Buffer.from(base64, 'base64')]))

// What / shows in a binary built without the console.
const PLACEHOLDER = `<!doctype html><meta charset="utf-8"><title>cloudhatch</title>
<p>This build of cloudhatch has no console. The API is running: its reference is at <a href="/openapi">/openapi</a>.</p>`

const serve = (path: string) => {
  const body = files.get(path)!
  // Vite names the files under /assets/ by their content, so they never change; index.html must be fresh.
  const cache = path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
  return new Response(body, { headers: { 'content-type': Bun.file(path).type, 'cache-control': cache } })
}

/**
 * The web console at /, from the files built into the binary. A path that isn't a file gets index.html,
 * so the console's own router handles it; API paths that match nothing stay 404.
 */
export const consoleRoute = new Elysia().get('/*', ({ path, status }) => {
  if (/^\/(v1|openapi|health)(\/|$)/.test(path)) return status(404)
  if (files.has(path)) return serve(path)
  if (files.has('/index.html')) return serve('/index.html')
  return new Response(PLACEHOLDER, { headers: { 'content-type': 'text/html; charset=utf-8' } })
})
