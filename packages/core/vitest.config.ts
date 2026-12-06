import { defineConfig } from 'vitest/config'

// Run under Bun (`bunx --bun vitest run`), since the code uses Bun's own APIs.
export default defineConfig({
  test: {
    include: ['src/**/__tests__/*.test.ts'],
    setupFiles: ['@cloudhatch/testing/setup'],
  },
})
