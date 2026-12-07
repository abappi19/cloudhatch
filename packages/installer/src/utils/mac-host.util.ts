/** What the Mac host mode looks at, read by `macFacts` (sysctl and sw_vers). */
export type MacFacts = {
  brand: string // machdep.cpu.brand_string: "Apple M3 Pro", "Intel(R) Core(TM) i7-…"
  arm64: boolean // hw.optional.arm64, which stays 1 under Rosetta
  macos: string // sw_vers -productVersion: "15.1"
  cpus: number
  memoryGb: number
  freeDiskGb: number // where Lima keeps its VMs
}

/** The VM's node: `nested` when VMs run inside it; `qemu` on a Linux host (KVM), else Apple's vz. */
export type MacNode = { arch: 'aarch64' | 'x86_64'; nested: boolean; detail: string; qemu?: boolean }

/**
 * The node a Mac can run: KVM VMs need nested virtualisation, which Apple's Virtualization.framework gives
 * only on M3 or newer with macOS 15 or newer. Every other Mac runs a containers-only node.
 */
export function macNode(facts: MacFacts): MacNode {
  const chip = Number(facts.brand.match(/Apple M(\d+)/)?.[1] ?? 0)
  const macos = Number(facts.macos.split('.')[0])
  const arch = facts.arm64 ? 'aarch64' : 'x86_64'
  if (!facts.arm64) return { arch, nested: false, detail: 'Intel Mac: containers only, since VMs inside the node need Apple M3 or newer' }
  if (chip < 3) return { arch, nested: false, detail: `${facts.brand}: containers only, since VMs inside the node need Apple M3 or newer` }
  if (macos < 15) return { arch, nested: false, detail: `macOS ${facts.macos}: containers only until you update to macOS 15 or newer` }
  return { arch, nested: true, detail: `${facts.brand} on macOS ${facts.macos}: VMs and containers` }
}

export type VmSize = { cpus: number; memoryGib: number; diskGib: number }

/** How much memory the host keeps for itself: the larger of `minGib` and `fraction` of its memory. */
export type Headroom = { minGib: number; fraction: number }

/** A Mac's hypervisor takes guest memory only as the guest touches it, and macOS compresses and swaps it. */
export const MAC_HEADROOM: Headroom = { minGib: 4, fraction: 0.25 }
/** On Linux the VM is the node, so it gets nearly everything. */
export const LINUX_HEADROOM: Headroom = { minGib: 2, fraction: 0.1 }

/**
 * The VM's size: the flags given, else as much of the machine as it can spare: every CPU, the memory less
 * the headroom (at least 2 GiB), and 80% of the free space where Lima keeps its VMs (at least 100 GiB; the
 * disk image is sparse, so it takes only what is written).
 */
export function vmSize(
  facts: { cpus: number; memoryGb: number; freeDiskGb: number },
  flags: { cpus?: string; memory?: string; disk?: string },
  headroom: Headroom = MAC_HEADROOM,
): VmSize {
  const int = (name: string, value: string | undefined, fallback: number) => {
    if (value === undefined) return fallback
    const n = Number(value)
    if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} must be a whole number above 0.`)
    return n
  }
  return {
    cpus: int('cpus', flags.cpus, facts.cpus),
    memoryGib: int('memory', flags.memory, Math.max(2, facts.memoryGb - Math.max(headroom.minGib, Math.ceil(facts.memoryGb * headroom.fraction)))),
    diskGib: int('disk', flags.disk, Math.max(100, Math.floor(facts.freeDiskGb * 0.8))),
  }
}

/** What a Linux host that runs its node in a VM looks at: its CPUs and memory, and whether this user can use /dev/kvm. */
export type LinuxFacts = { arm64: boolean; cpus: number; memoryGb: number; freeDiskGb: number; kvm: boolean }

/** The node a Linux host's VM can run: KVM with the host's CPU passed through, else QEMU emulation, slow and containers only. */
export const linuxNode = (facts: LinuxFacts): MacNode => ({
  arch: facts.arm64 ? 'aarch64' : 'x86_64',
  nested: facts.kvm,
  qemu: true,
  detail: facts.kvm
    ? 'a Lima VM on KVM with the host CPU passed through: VMs and containers'
    : 'no usable /dev/kvm (add yourself to the kvm group), so the Lima VM is emulated: slow, and containers only',
})
