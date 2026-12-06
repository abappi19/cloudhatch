/** A `vendor/<libname>/<version>/manifest.json` (see vendor/README.md) for a tool installed from a release archive. */
export type ArchiveManifest = {
  name: string
  version: string
  licence: string
  source: Record<string, string>
  minimum: string
  /** The Homebrew formula to install instead, where brew is there. */
  brew: string
  /** Keyed `<process.platform>-<process.arch>`. */
  downloads: Record<string, { url: string; sha256: string }>
}
