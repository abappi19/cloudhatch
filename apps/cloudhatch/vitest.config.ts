import { createServer } from 'node:net'
import { defineConfig } from 'vitest/config'

// A port free now, so runs side by side on one machine (several checkouts, CI jobs) don't share listeners.
const freePort = () =>
  new Promise<string>((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as { port: number }
      server.close(() => resolve(String(port)))
    })
  })

// Run under Bun (`bunx --bun vitest run`), since the code uses Bun's own APIs.
export default defineConfig({
  test: {
    include: ['src/**/__tests__/*.test.ts'],
    setupFiles: ['@cloudhatch/testing/setup'],
    // The agents' listeners, which the tests run where tokens and join answers say they are.
    env: { CLOUDHATCH_AGENT_PORT: await freePort(), CLOUDHATCH_JOIN_PORT: await freePort() },
    // One file at a time, since the files that start those listeners share their ports.
    fileParallelism: false,
  },
})
