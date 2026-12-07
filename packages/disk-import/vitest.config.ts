import { defineConfig } from 'vitest/config'

// Pure functions, so no database setup.
export default defineConfig({ test: { include: ['src/**/__tests__/*.test.ts'] } })
