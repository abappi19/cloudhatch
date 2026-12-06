import { launchStack } from './stack'

// A cloudhatch to point the console's live tests at, on a fake Incus: `bun src/live-stack.ts`, then
// CLOUDHATCH_URL=<printed URL> CLOUDHATCH_PASSWORD=<printed password> bunx playwright test -c playwright.live.config.ts.
// It runs the setup (this machine: control and compute), and stops on Ctrl+C. The console it serves is
// apps/console/dist, so build it first.
const port = process.env.E2E_LIVE_PORT ? Number(process.env.E2E_LIVE_PORT) : undefined // a free one unless given
const password = process.env.CLOUDHATCH_PASSWORD ?? 'a-long-enough-password'
const stack = await launchStack(port)
const res = await fetch(`${stack.url}/v1/setup`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ token: stack.setupToken, admin: { username: 'admin', password }, clusterName: 'live', roles: ['control', 'compute'] }),
})
if (!res.ok) {
  await stack.stop()
  throw new Error(`The setup failed: ${res.status} ${await res.text()}`)
}
console.log(`cloudhatch on a fake Incus: ${stack.url} (admin, ${password})`)
process.on('SIGINT', () => stack.stop().then(() => process.exit(0)))
process.on('SIGTERM', () => stack.stop().then(() => process.exit(0)))
