/** What the Mac host mode looks at, read by `macFacts` (sysctl and sw_vers). */
export type MacFacts = {
  brand: string // machdep.cpu.brand_string: "Apple M3 Pro", "Intel(R) Core(TM) i7-…"
  arm64: boolean // hw.optional.arm64, which stays 1 under Rosetta
  macos: string // sw_vers -productVersion: "15.1"
  cpus: number
  memoryGb: number
}

export type MacNode = { arch: 'aarch64' | 'x86_64'; nested: boolean; detail: string }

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

/** The VM's size: the flags given, else half the Mac's CPUs and memory (at least 2 CPUs and 4 GiB) and a 100 GiB disk. */
export function vmSize(facts: MacFacts, flags: { cpus?: string; memory?: string; disk?: string }): VmSize {
  const int = (name: string, value: string | undefined, fallback: number) => {
    if (value === undefined) return fallback
    const n = Number(value)
    if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} must be a whole number above 0.`)
    return n
  }
  return {
    cpus: int('cpus', flags.cpus, Math.max(2, Math.floor(facts.cpus / 2))),
    memoryGib: int('memory', flags.memory, Math.max(4, Math.floor(facts.memoryGb / 2))),
    diskGib: int('disk', flags.disk, 100),
  }
}
