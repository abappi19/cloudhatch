import { treaty } from '@elysiajs/eden'
import type { App } from '@cloudhatch/api'
import { MOCK } from '../consts/app.const'

// One fetch for every call: the browser's, or with VITE_MOCK=1 the mock layer's (src/mocks), which
// answers in memory. The import is dynamic, so a normal build doesn't carry the mocks.
const fetcher = (MOCK ? (await import('../mocks/fetch.mock')).mockFetch : (input, init) => fetch(input, init)) as typeof fetch

// A 401 outside signing in means the session ended: back to sign-in, then here again. Without a URL
// (a mock's answer) there's no path to check, so it's left to the screen.
function signedOut(res: Response) {
  if (res.status !== 401 || !res.url || /^\/v1\/(setup|iam\/me|iam\/sessions)$/.test(new URL(res.url).pathname)) return
  if (location.pathname !== '/sign-in') location.assign(`/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`)
}

/** The API's own message, or what went wrong in a few words. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body?: unknown,
  ) {
    super(message)
  }
}

/** The typed client for the routes in the API's `App` type. The API is on the console's own origin. */
export const api = treaty<App>(location.origin, { fetcher, onResponse: signedOut })

/** An Eden call's data, for TanStack Query: throws the API's error so the query or mutation fails. */
export async function ok<T>(call: Promise<{ data: T; error: unknown; status: number }>): Promise<NonNullable<T>> {
  const { data, error, status } = await call
  if (error) throw new ApiError(status, messageOf((error as { value?: unknown }).value) ?? `The API answered ${status}.`, error)
  return data!
}

const messageOf = (body: unknown) =>
  typeof body === 'string' && body ? body : body && typeof body === 'object' && 'message' in body ? String(body.message) : undefined

/**
 * A JSON call to a route that isn't in `App` yet. ponytail: untyped on purpose; move each call to `api`
 * once its route lands, and its type in types/resource.type.ts goes with it.
 */
export async function http<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const res = await fetcher(path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  signedOut(res)
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text()
  if (!res.ok) throw new ApiError(res.status, messageOf(data) ?? `The API answered ${res.status}.`, data)
  return data as T
}
