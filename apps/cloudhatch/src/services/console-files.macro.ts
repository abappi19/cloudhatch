import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * The console's built files, by URL path (`/index.html`, `/assets/…`), base64-encoded. Imported
 * `with { type: 'macro' }`, so `bun build --compile` reads them while it bundles and the binary carries
 * them. The folder is a build input: CLOUDHATCH_CONSOLE_DIST, else apps/console/dist; empty when there is
 * no build yet.
 */
export function consoleFiles(): Record<string, string> {
  const dir = process.env.CLOUDHATCH_CONSOLE_DIST ?? fileURLToPath(new URL('../../../console/dist', import.meta.url))
  if (!existsSync(dir)) return {}
  return Object.fromEntries(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const file = join(entry.parentPath, entry.name)
        return [`/${relative(dir, file)}`, readFileSync(file).toString('base64')]
      }),
  )
}
