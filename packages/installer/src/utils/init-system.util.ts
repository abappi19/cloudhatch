import { existsSync } from 'node:fs'
import type { InstallStep } from '../services/incus-install.service'

/** The init system that runs services here: systemd, OpenRC (Alpine, Gentoo), or neither. */
export type InitSystem = 'systemd' | 'openrc' | undefined

export const initSystem = (): InitSystem => (existsSync('/run/systemd/system') ? 'systemd' : existsSync('/run/openrc') ? 'openrc' : undefined)

/** The steps that start service `name` now and at boot. Throws without an init system cloudhatch knows. */
export function startService(init: InitSystem, name: { systemd: string; openrc: string }): InstallStep[] {
  if (init === 'systemd') return [{ run: ['systemctl', 'enable', '--now', name.systemd] }]
  if (init === 'openrc') return [{ run: ['rc-update', 'add', name.openrc, 'default'] }, { run: ['rc-service', name.openrc, 'start'] }]
  throw new Error(`Start ${name.systemd} yourself: this machine runs neither systemd nor OpenRC.`)
}
