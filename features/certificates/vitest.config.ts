import { defineConfig } from 'vitest/config'

// Run under Bun (`bunx --bun vitest run`), since the database is bun:sqlite.
export default defineConfig({
  test: {
    include: ['src/**/__tests__/*.test.ts'],
    // Only the table so far (its migration exists); the feature's code comes after the MVP.
    passWithNoTests: true,
    setupFiles: ['@cloudhatch/testing/setup'],
  },
})
