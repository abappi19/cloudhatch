// A client for the PowerDNS Authoritative HTTP API (https://doc.powerdns.com/authoritative/http-api/), the
// calls cloudhatch makes, on server `localhost`. Zone IDs are the zone's name with a trailing dot.

export type RRSet = { name: string; type: string; ttl?: number; changetype?: 'REPLACE' | 'DELETE'; records?: { content: string; disabled: boolean }[] }
export type Zone = { id: string; name: string; rrsets: RRSet[] }

export class PowerDnsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'PowerDnsError'
  }
}

export function powerdns({ url, apiKey }: { url: string; apiKey: string }) {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T | undefined> {
    if (!apiKey) throw new PowerDnsError('PowerDNS is not set up on this cluster (CLOUDHATCH_POWERDNS_API_KEY).', 503)
    const res = await fetch(`${url.replace(/\/$/, '')}/api/v1/servers/localhost${path}`, {
      method,
      headers: { 'x-api-key': apiKey, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!res.ok) throw new PowerDnsError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `PowerDNS answered ${res.status}`, res.status)
    return res.status === 204 ? undefined : ((await res.json()) as T)
  }
  const zone = (name: string) => `/zones/${encodeURIComponent(`${name}.`)}`
  return {
    /** The zone with its record sets, or undefined when PowerDNS has none by that name. */
    get: (name: string) =>
      call<Zone>('GET', zone(name)).catch((e) => (e instanceof PowerDnsError && (e.status === 404 || e.status === 422) ? undefined : Promise.reject(e))),
    create: (name: string, nameservers: string[]) => call('POST', '/zones', { name: `${name}.`, kind: 'Native', nameservers }),
    patch: (name: string, rrsets: RRSet[]) => call('PATCH', zone(name), { rrsets }),
    delete: (name: string) =>
      call('DELETE', zone(name)).catch((e) => (e instanceof PowerDnsError && (e.status === 404 || e.status === 422) ? undefined : Promise.reject(e))),
  }
}

export type PowerDns = ReturnType<typeof powerdns>
