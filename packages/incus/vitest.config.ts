import { defineConfig } from 'vitest/config'

// Run under Bun (`bunx --bun vitest run`): the client and the fake use Bun's unix-socket fetch and server.
export default defineConfig({
  test: {
    include: ['src/**/__tests__/*.test.ts'],
  },
})
