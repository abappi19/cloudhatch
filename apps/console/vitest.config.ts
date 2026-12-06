import { defineConfig } from 'vitest/config'

// Its own config, so the unit tests don't load vite.config.ts's plugins. Component tests render into happy-dom.
export default defineConfig({ test: { include: ['src/**/__tests__/*.test.{ts,tsx}'], environment: 'happy-dom' } })
