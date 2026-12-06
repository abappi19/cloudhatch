/** The fields of /etc/os-release cloudhatch reads. */
export type OsRelease = { id: string; versionId: string; idLike: string[] }

/** Parses /etc/os-release (`KEY=value` lines, values optionally quoted). */
export function parseOsRelease(text: string): OsRelease {
  const fields = Object.fromEntries(
    text
      .split('\n')
      .map((line) => line.match(/^([A-Z_]+)=(?:"(.*)"|'(.*)'|(.*))$/))
      .filter((m) => m !== null)
      .map((m) => [m[1], m[2] ?? m[3] ?? m[4] ?? '']),
  )
  return { id: fields.ID ?? '', versionId: fields.VERSION_ID ?? '', idLike: (fields.ID_LIKE ?? '').split(' ').filter(Boolean) }
}

/** The key the vendor manifests use for a distro: `debian-13`, `ubuntu-24.04`. */
export const distroKey = (os: OsRelease) => `${os.id}-${os.versionId}`
