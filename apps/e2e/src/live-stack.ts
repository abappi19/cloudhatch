import { launchSetUpStack } from './stack'

// A cloudhatch to point the console's live tests at, on a fake Incus: `bun src/live-stack.ts`, then
// CLOUDHATCH_URL=<printed URL> CLOUDHATCH_PASSWORD=<printed password> bunx playwright test -c playwright.live.config.ts.
// It runs the setup (this machine: control and compute), and stops on Ctrl+C. The console it serves is
// apps/console/dist, so build it first.
const port = process.env.E2E_LIVE_PORT ? Number(process.env.E2E_LIVE_PORT) : undefined // a free one unless given
const password = process.env.CLOUDHATCH_PASSWORD ?? 'a-long-enough-password'
const stack = await launchSetUpStack(port, password)
console.log(`cloudhatch on a fake Incus: ${stack.url} (admin, ${password})`)
process.on('SIGINT', () => stack.stop().then(() => process.exit(0)))
process.on('SIGTERM', () => stack.stop().then(() => process.exit(0)))
