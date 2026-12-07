import { spawn } from 'node:child_process'

// A fresh cloudhatch for every run of the console-live specs, unless CLOUDHATCH_URL points at one already running.
// Playwright runs on Node and the stack needs Bun, so `bun src/live-stack.ts` runs it and prints its URL.
export default async function () {
  if (process.env.CLOUDHATCH_URL) return
  process.env.CLOUDHATCH_PASSWORD ??= 'a-long-enough-password'
  const child = spawn('bun', [new URL('./live-stack.ts', import.meta.url).pathname], { stdio: ['ignore', 'pipe', 'inherit'] })
  process.env.CLOUDHATCH_URL = await new Promise<string>((resolve, reject) => {
    child.once('exit', (code) => reject(new Error(`the live stack exited with ${code} before it was ready`)))
    child.stdout.on('data', (d) => {
      const url = String(d).match(/(http:\/\/localhost:\d+)/)?.[1]
      if (url) resolve(url)
    })
  })
  return () => {
    child.kill('SIGTERM')
  }
}
