import { resolveTxt } from 'node:dns/promises'

/** What sites use from other areas. The app calls `configureSites` once at start. */
export type SiteDeps = {
  /** A certificate for `hostname` from the ACME CA (features/exposure), its key sealed, its HTTP-01 challenge answered through port 80. */
  issueCertificate(hostname: string): Promise<{ certificate: string; privateKey: string; expiresAt: Date }>
  /** Whether `hostname` is in a DNS zone the project has in cloudhatch (features/dns-zones), which proves it is theirs. */
  ownsZone(projectId: string, hostname: string): Promise<boolean>
  /** The TXT records at `name`; the system resolver unless a test swaps it. */
  resolveTxt?(name: string): Promise<string[][]>
}

let current: SiteDeps | undefined

export const configureSites = (deps: SiteDeps) => {
  current = deps
}

export const deps = () => {
  if (!current) throw new Error('configureSites was not called')
  return { resolveTxt, ...current }
}
