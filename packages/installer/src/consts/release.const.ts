/** Where the releases are: `<RELEASES>/download/v<version>/<file>`, or `<RELEASES>/latest/download/<file>`. */
export const RELEASES = 'https://github.com/abappi19/cloudhatch/releases'

/**
 * The minisign key release.yml signs SHA256SUMS with; packaging/install.sh holds the same (a test checks).
 * ponytail: empty until the release key is made (plan M9), so upgrades refuse every release until then.
 */
export const RELEASE_PUBLIC_KEY = ''
