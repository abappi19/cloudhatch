import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * What a joined node needs to connect: the agent listener's URL, its node ID and secret, and its key with
 * the certificate the internal CA signed for it, and that CA.
 */
export type NodeConfig = { url: string; nodeId: string; secret: string; key: string; certificate: string; ca: string }

export function saveNodeConfig(path: string, config: NodeConfig) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(config, null, 2), { mode: 0o600 })
  chmodSync(path, 0o600) // writeFileSync's mode applies only to a new file
}

export const readNodeConfig = (path: string): NodeConfig => JSON.parse(readFileSync(path, 'utf8'))
