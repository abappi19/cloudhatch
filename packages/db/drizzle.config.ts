import { defineConfig } from 'drizzle-kit'

// `bun run db:generate` writes a migration to drizzle/ from the schema files: this package's tables and
// each feature's own (features/<name>/src/db/*.schema.ts), in one history. Commit both together.
export default defineConfig({
  dialect: 'sqlite',
  schema: ['./src/schema/*.schema.ts', '../../features/*/src/db/*.schema.ts'],
  out: './drizzle',
})
