import { existsSync, readFileSync } from 'node:fs'
import { isIP } from 'node:net'
import type { IncusTransport } from '@cloudhatch/incus'
import { incusInitStep, runSteps } from '@cloudhatch/installer/incus-install'
import { machineFacts, storageDriver } from '@cloudhatch/installer/preflight'
import type { IncusInit } from '@cloudhatch/protocol/incus-init'

/** Where this node's Incus is: answering with its `default` pool (a set-up member), installed only, or missing. */
export async function incusReadiness(local: IncusTransport) {
  const pool = await local('GET', '/1.0/storage-pools/default').catch(() => undefined)
  if (pool?.status === 200) return 'ready' as const
  return Bun.which('incus') ? ('installed' as const) : ('missing' as const)
}

const isIncusInit = (body: unknown): body is IncusInit => {
  const b = body as Partial<Record<'name' | 'address' | 'token', unknown>> & { bootstrap?: unknown }
  // The address goes into Incus's config and the name into its cluster: an IP and a node ID only.
  const name = typeof b?.name === 'string' && /^[a-z0-9][a-z0-9-]{0,62}$/.test(b.name)
  return name && typeof b.address === 'string' && isIP(b.address) !== 0 && (b.bootstrap === true || typeof b.token === 'string')
}

/**
 * `POST /cloudhatch/incus-init`: sets this node's Incus up as a member of the cluster, unless it is one
 * already. Answers like an Incus call: 200, or an error with what went wrong.
 */
export async function initIncus(body: unknown, local: IncusTransport, run = runSteps) {
  const error = (status: number, message: string) => ({ status, body: { type: 'error', error: message, error_code: status } })
  if (!isIncusInit(body)) return error(400, 'Expected the member name (a node ID), its overlay IP address, and bootstrap or a token.')
  const state = await incusReadiness(local)
  if (state === 'ready') return { status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: 'already a member' } }
  if (state === 'missing') return error(409, 'Incus is not installed on this node.')
  try {
    await run([incusInitStep(storageDriver(machineFacts()), body)])
    return { status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: null } }
  } catch (e) {
    return error(500, `Setting up Incus failed: ${(e as Error).message}`)
  }
}

/** Hints for a node that can't run VMs, by what's missing. */
const kvmReason = (fs = { kvm: existsSync('/dev/kvm'), cpuFlags: /\b(vmx|svm)\b/.test(safeRead('/proc/cpuinfo')) }) =>
  !fs.kvm
    ? fs.cpuFlags
      ? 'the KVM module is not loaded (run `sudo modprobe kvm_intel` or `kvm_amd`)'
      : '/dev/kvm is missing (turn on VT-x/AMD-V in the BIOS, or enable nested virtualisation on this cloud VM)'
    : 'QEMU is not installed (qemu-system-x86 on apt, qemu-kvm on dnf)'
const safeRead = (path: string) => {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return ''
  }
}

/** Whether this node can run VMs: Incus lists the qemu driver only when QEMU and /dev/kvm both work. */
export async function vmSupport(local: IncusTransport): Promise<{ kvm: boolean; kvmReason?: string }> {
  const server = await local('GET', '/1.0').catch(() => undefined)
  const driver = (server?.body as { metadata?: { environment?: { driver?: string } } } | undefined)?.metadata?.environment?.driver
  // Incus not up yet: /dev/kvm is the best there is.
  const kvm = driver === undefined ? existsSync('/dev/kvm') : driver.includes('qemu')
  return kvm ? { kvm } : { kvm, kvmReason: kvmReason() }
}
