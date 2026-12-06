import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/** What a joined node needs to connect: the control plane's URL, its node ID and its secret. */
export type NodeConfig = { url: string; nodeId: string; secret: string }

export function saveNodeConfig(path: string, config: NodeConfig) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(config, null, 2), { mode: 0o600 })
  chmodSync(path, 0o600) // writeFileSync's mode applies only to a new file
}

export const readNodeConfig = (path: string): NodeConfig => JSON.parse(readFileSync(path, 'utf8'))
