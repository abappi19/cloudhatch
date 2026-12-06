import { checkQuota, releaseQuota, type QuotaResource } from '@cloudhatch/feature-projects'
import { sizes, type Size } from '@cloudhatch/managed'

type Usage = Partial<Record<QuotaResource, number>>

/** What a service counts against its project's quotas: one instance, its size and its disk. */
export const usageOf = (size: Size, storageGb: number): Usage => ({ instances: 1, vcpus: sizes[size].cpus, memoryMb: sizes[size].memoryMb, diskGb: storageGb })

/** What going from one size to another adds (negative where it gives back). */
export const resizeDelta = (from: Size, to: Size): Usage => ({ vcpus: sizes[to].cpus - sizes[from].cpus, memoryMb: sizes[to].memoryMb - sizes[from].memoryMb })

/** Takes each positive amount of `usage`, or none of them: false when one doesn't fit. */
export async function takeQuota(projectId: string, usage: Usage) {
  const taken: [QuotaResource, number][] = []
  for (const [resource, amount] of Object.entries(usage) as [QuotaResource, number][]) {
    if (amount <= 0) continue
    if (!(await checkQuota(projectId, resource, amount))) {
      await giveQuota(projectId, Object.fromEntries(taken))
      return false
    }
    taken.push([resource, amount])
  }
  return true
}

/** Gives back each positive amount of `usage`. */
export async function giveQuota(projectId: string, usage: Usage) {
  for (const [resource, amount] of Object.entries(usage) as [QuotaResource, number][]) if (amount > 0) await releaseQuota(projectId, resource, amount)
}

/** `usage` with every amount negated: what a resize down gives back. */
export const negate = (usage: Usage): Usage => Object.fromEntries(Object.entries(usage).map(([resource, amount]) => [resource, -amount]))
