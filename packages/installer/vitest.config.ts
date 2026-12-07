import { defineConfig } from 'vitest/config'

// Run under Bun (`bunx --bun vitest run`), since the code uses Bun's own APIs. Bun imports a `.sh`, `.conf` or `.service` file as
// text (`with { type: 'text' }`); the plugin does the same for Vite.
export default defineConfig({
  plugins: [
    {
      name: 'shell-as-text',
      enforce: 'pre',
      transform: (code, id) => (/\.(sh|conf|service)$/.test(id) ? `export default ${JSON.stringify(code)}` : undefined),
    },
  ],
  test: {
    include: ['src/**/__tests__/*.test.ts'],
  },
})
