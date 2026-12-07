import { RELEASE_PUBLIC_KEY, RELEASES } from '../consts/release.const'
import { minisignVerifies } from '../utils/minisign.util'

export type Migration = { tag: string; when: number }
export type Release = { version: string; notes: string; migrations: Migration[]; base: string; sha256: (file: string) => string }

const download = async (url: string) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Downloading ${url} failed: ${res.status}`)
  return new Uint8Array(await res.arrayBuffer())
}

/**
 * Fetches a release's SHA256SUMS, refuses it unless the release key signed it, then fetches the release
 * notes and the migration list it names and checks both against it. `version` undefined is the latest.
 */
export async function fetchRelease(version?: string, { get = download, publicKey = RELEASE_PUBLIC_KEY } = {}): Promise<Release> {
  if (!publicKey) throw new Error("This cloudhatch has no release signing key yet, so it can't check a release.")
  const base = version ? `${RELEASES}/download/v${version}` : `${RELEASES}/latest/download`
  const sums = await get(`${base}/SHA256SUMS`)
  const signature = new TextDecoder().decode(await get(`${base}/SHA256SUMS.minisig`))
  if (!(await minisignVerifies(sums, signature, publicKey)))
    throw new Error("The release's SHA256SUMS isn't signed by the cloudhatch release key. Not upgrading.")
  const table = new Map(
    new TextDecoder()
      .decode(sums)
      .split('\n')
      .filter(Boolean)
      .map((line) => [line.slice(line.lastIndexOf(' ') + 1), line.slice(0, line.indexOf(' '))] as const),
  )
  const sha256 = (file: string) => {
    const sum = table.get(file)
    if (!sum) throw new Error(`The release has no ${file}.`)
    return sum
  }
  const checked = async (file: string) => {
    const bytes = await get(`${base}/${file}`)
    if (new Bun.CryptoHasher('sha256').update(bytes).digest('hex') !== sha256(file)) throw new Error(`${file} doesn't match the release's SHA256SUMS.`)
    return new TextDecoder().decode(bytes)
  }
  const notes = await checked('RELEASE_NOTES.md')
  const found = notes.match(/^# cloudhatch (\S+)/m)?.[1]
  if (!found) throw new Error("The release notes don't name their version.")
  return { version: found, notes, migrations: JSON.parse(await checked('migrations.json')) as Migration[], base, sha256 }
}

/** The release notes' "Changed defaults" section, without its heading. */
export const changedDefaults = (notes: string) => notes.match(/^## Changed defaults\n([\s\S]*?)(?=^## |(?![\s\S]))/m)?.[1]!.trim() ?? ''
