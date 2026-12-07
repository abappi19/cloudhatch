/** The fields of /etc/os-release cloudhatch reads. `codename` is the base release's, which derivatives name. */
export type OsRelease = { id: string; versionId: string; idLike: string[]; codename?: string }

/** Parses /etc/os-release (`KEY=value` lines, values optionally quoted). */
export function parseOsRelease(text: string): OsRelease {
  const fields = Object.fromEntries(
    text
      .split('\n')
      .map((line) => line.match(/^([A-Z_]+)=(?:"(.*)"|'(.*)'|(.*))$/))
      .filter((m) => m !== null)
      .map((m) => [m[1], m[2] ?? m[3] ?? m[4] ?? '']),
  )
  const codename = fields.UBUNTU_CODENAME || fields.DEBIAN_CODENAME || fields.VERSION_CODENAME
  return {
    id: fields.ID ?? '',
    versionId: fields.VERSION_ID ?? '',
    idLike: (fields.ID_LIKE ?? '').split(' ').filter(Boolean),
    ...(codename ? { codename } : {}),
  }
}

// The Debian and Ubuntu releases the vendor manifests cover, by codename.
const BASES: Record<string, string> = { bookworm: 'debian-12', trixie: 'debian-13', jammy: 'ubuntu-22.04', noble: 'ubuntu-24.04' }

/**
 * The key the vendor manifests use for a distro: `debian-13`, `ubuntu-24.04`. A derivative (Linux Mint,
 * Pop!_OS, LMDE) gets its base release's key from the codename it names.
 */
export function distroKey(os: OsRelease) {
  const base = os.codename && BASES[os.codename]
  if (base && os.id !== 'debian' && os.id !== 'ubuntu' && os.idLike.some((l) => l === 'debian' || l === 'ubuntu')) return base
  return `${os.id}-${os.versionId}`
}
