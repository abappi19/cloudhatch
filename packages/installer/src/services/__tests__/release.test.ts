import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { RELEASE_PUBLIC_KEY, RELEASES } from '../../consts/release.const'
import { changedDefaults, fetchRelease } from '../release.service'

// A release signed with a throwaway key (`minisign -G -W`, then `minisign -S` over SHA256SUMS).
const publicKey = 'RWQ9/wJsq8+yDCjpK05wM380chqodha5VXX5oMBI9Xos+gLdQPZ2dZ60'
const notes =
  '# cloudhatch 0.2.0\n\nFaster launches.\n\n## Changed defaults\n\n- New instances get 20 GB root disks instead of 10 GB.\n\n## Fixed\n\n- A typo.\n'
const files: Record<string, string> = {
  'RELEASE_NOTES.md': notes,
  'migrations.json': '[{"tag":"0030_a","when":1000},{"tag":"0031_b","when":2000}]',
  SHA256SUMS:
    'd6844a209f126f708b809ce9296ffe03ddf74f8d10a8581d5aca97c7944a09cb  RELEASE_NOTES.md\n53e687a3344e4234b793b6d3fddb52553713f2abde7d995995acd53030c89b77  migrations.json\n',
  'SHA256SUMS.minisig': `untrusted comment: signature from minisign secret key
RUQ9/wJsq8+yDNl4JAamkZOUt4ZjBWUJOLX1diHzPkUEydH2192tW0zciARbpTlRwbYkC3owjiQBjWMcqMKZ6LUnqEJ0Q84UQw8=
trusted comment: cloudhatch 0.2.0
KOqUVYqFz47TvT/PNchB8HKAeJyVWU7mzVfPcq6ooxWK7dYEEHLUGUHe9TnX/V/XLhJ9jz+yfaqcAaiisNl/DQ==
`,
}
const fetched: string[] = []
const get =
  (overrides: Record<string, string> = {}) =>
  async (url: string) => {
    fetched.push(url)
    return new TextEncoder().encode({ ...files, ...overrides }[url.slice(url.lastIndexOf('/') + 1)]!)
  }

test('fetches a signed release: its version, notes and migrations', async () => {
  const release = await fetchRelease('0.2.0', { get: get(), publicKey })
  expect(release).toMatchObject({
    version: '0.2.0',
    migrations: [
      { tag: '0030_a', when: 1000 },
      { tag: '0031_b', when: 2000 },
    ],
  })
  expect(fetched[0]).toBe(`${RELEASES}/download/v0.2.0/SHA256SUMS`)
  expect(changedDefaults(release.notes)).toBe('- New instances get 20 GB root disks instead of 10 GB.')
  expect(changedDefaults('# cloudhatch 1\n\n## Changed defaults\n\nNone.\n')).toBe('None.')
})

test('refuses an unsigned or changed release, and any release without a key', async () => {
  await expect(fetchRelease(undefined, { get: get({ SHA256SUMS: files.SHA256SUMS!.replace('d6', 'e6') }), publicKey })).rejects.toThrow(
    "isn't signed by the cloudhatch release key",
  )
  await expect(fetchRelease(undefined, { get: get({ 'RELEASE_NOTES.md': `${notes}x` }), publicKey })).rejects.toThrow("RELEASE_NOTES.md doesn't match")
  await expect(fetchRelease(undefined, { get: get(), publicKey: '' })).rejects.toThrow('no release signing key yet')
})

test('the release key is the one install.sh trusts', () => {
  const script = readFileSync(resolve(import.meta.dirname, '../../../../../packaging/install.sh'), 'utf8')
  expect(script.match(/^RELEASE_PUBLIC_KEY=(.*)$/m)?.[1]).toBe(RELEASE_PUBLIC_KEY)
})
