import { defineConfig } from 'vitest/config'

// Run under Bun (`bunx --bun vitest run`): the backups are bun:sqlite files in a temporary folder.
export default defineConfig({
  test: {
    include: ['src/**/__tests__/*.test.ts'],
  },
})
