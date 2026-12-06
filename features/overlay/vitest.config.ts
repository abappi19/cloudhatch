import { defineConfig } from 'vitest/config'

// Run under Bun (`bunx --bun vitest run`), since the database is bun:sqlite.
export default defineConfig({
  test: {
    include: ['src/**/__tests__/*.test.ts'],
    setupFiles: ['@cloudhatch/testing/setup'],
  },
})
