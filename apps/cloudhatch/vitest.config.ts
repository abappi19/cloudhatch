import { defineConfig } from 'vitest/config'

// Run under Bun (`bunx --bun vitest run`), since the code uses Bun's own APIs.
export default defineConfig({
  test: {
    include: ['src/**/__tests__/*.test.ts'],
    setupFiles: ['@cloudhatch/testing/setup'],
    // The agents' listeners, which the tests run where tokens and join answers say they are.
    env: { CLOUDHATCH_AGENT_PORT: '19444', CLOUDHATCH_JOIN_PORT: '19445' },
    // One file at a time, since the files that start those listeners share their ports.
    fileParallelism: false,
  },
})
