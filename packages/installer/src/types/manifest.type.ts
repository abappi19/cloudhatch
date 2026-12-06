/** A `vendor/<libname>/<version>/manifest.json` (see vendor/README.md) for a component installed from OS packages. */
export type PackageManifest = {
  name: string
  version: string
  licence: string
  source: Record<string, string>
  /** The oldest version cloudhatch works with, for a distro's own package. */
  minimum: string
  arches: string[]
  apt: {
    repo: string
    component: string
    key: { url: string; sha256: string; fingerprint: string }
    /** The repo's suite for each supported distro, keyed `<os-release ID>-<VERSION_ID>`. */
    suites: Record<string, string>
    packages: string[]
    pin: string
  }
  dnf: { distros: string[]; packages: string[] }
}
