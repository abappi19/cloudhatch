import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The console is served by the API on the same origin, so its calls go to /v1 with no host. In dev the
// Vite server sends /v1 to the API on CLOUDHATCH_API (http://localhost:8080 by default). With
// VITE_MOCK=1 the calls never leave the browser: src/mocks answers them.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5180, proxy: { '/v1': process.env.CLOUDHATCH_API ?? 'http://localhost:8080' } },
  preview: { port: 5181 },
})
