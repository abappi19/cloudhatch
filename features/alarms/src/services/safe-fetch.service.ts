import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { isBlockedAddress } from '../utils/address.util'

/** A user-given URL was refused before or while calling it. */
export class UnsafeUrlError extends Error {
  override name = 'UnsafeUrlError'
}

export type SafeFetchOptions = {
  timeoutMs?: number
  maxBytes?: number
  maxRedirects?: number
  /** For tests: how a name resolves, and which addresses are refused. */
  resolve?: (host: string) => Promise<string[]>
  isBlocked?: (ip: string) => boolean
}

const resolveAll = async (host: string) => (await lookup(host, { all: true })).map((a) => a.address)

/**
 * Calls a URL a user gave (a webhook) without letting it reach the cluster: http and https only, every
 * address the name resolves to must be public, and the connection goes to the address that was checked
 * (the name kept for Host and TLS), so the name can't resolve elsewhere in between. Redirects are followed
 * by hand and checked the same way. The whole call has a timeout, and a larger body than `maxBytes` fails.
 */
export async function safeFetch(
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
  { timeoutMs = 10_000, maxBytes = 1_000_000, maxRedirects = 3, resolve = resolveAll, isBlocked = isBlockedAddress }: SafeFetchOptions = {},
) {
  const signal = AbortSignal.timeout(timeoutMs)
  let target = new URL(url)
  for (let hop = 0; ; hop++) {
    if (target.protocol !== 'http:' && target.protocol !== 'https:') throw new UnsafeUrlError(`Only http and https URLs can be called, not ${target.protocol}`)
    const host = target.hostname.replace(/^\[(.*)\]$/, '$1')
    const addresses = isIP(host) ? [host] : await resolve(host).catch(() => [])
    if (!addresses.length) throw new UnsafeUrlError(`${host} does not resolve`)
    const bad = addresses.find(isBlocked)
    if (bad) throw new UnsafeUrlError(`${host} resolves to ${bad}, a private or reserved address`)

    const pinned = new URL(target)
    pinned.hostname = isIP(addresses[0]!) === 6 ? `[${addresses[0]}]` : addresses[0]!
    const res = await fetch(pinned, {
      ...init,
      headers: { ...init.headers, host: target.host },
      redirect: 'manual',
      signal,
      ...(isIP(host) ? {} : { tls: { serverName: host } }),
    })
    const location = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel()
      if (hop >= maxRedirects) throw new UnsafeUrlError(`More than ${maxRedirects} redirects`)
      target = new URL(location, target)
      // As browsers do: 307 and 308 repeat the request, the others turn it into a GET without a body.
      if (res.status !== 307 && res.status !== 308) init = { headers: init.headers, method: 'GET' }
      continue
    }
    return { status: res.status, ok: res.ok, text: await readCapped(res, maxBytes) }
  }
}

async function readCapped(res: Response, maxBytes: number) {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of res.body ?? []) {
    size += chunk.length
    if (size > maxBytes) break // leaving the loop cancels the stream
    chunks.push(chunk)
  }
  if (size > maxBytes) throw new UnsafeUrlError(`The response is larger than ${maxBytes} bytes`)
  return Buffer.concat(chunks).toString()
}
