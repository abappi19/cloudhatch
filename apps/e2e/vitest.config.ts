import { defineConfig } from 'vitest/config'

// Run under Bun (`bunx --bun vitest run`). No in-memory database: each file starts the real cloudhatch
// process (src/__tests__/stack.ts) and talks to it over HTTP, so the timeouts allow for its start, and the
// files run one at a time so the processes don't starve each other.
export default defineConfig({ test: { include: ['src/**/__tests__/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000, fileParallelism: false } })
