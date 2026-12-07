import { expect, test } from 'vitest'
import { type Candidate, type Demand, place } from '../place.util'

const node = (id: string, over: Partial<Candidate> = {}): Candidate => ({
  id,
  roles: ['compute'],
  status: 'ready',
  arch: 'x86_64',
  kvm: true,
  free: { cpus: 4, memoryMb: 8192, diskGb: 100 },
  ...over,
})
const small: Demand = { cpus: 2, memoryMb: 2048, diskGb: 20, vm: true }

test.each<[string, Demand, Candidate[], string | undefined]>([
  ['picks the node with the most free memory', small, [node('a', { free: { cpus: 4, memoryMb: 4096 } }), node('b')], 'b'],
  ['breaks ties by ID', small, [node('b'), node('a')], 'a'],
  ['skips a node that is not ready', small, [node('a', { status: 'draining' }), node('b', { free: { cpus: 2, memoryMb: 2048 } })], 'b'],
  ['skips a node without the compute role', small, [node('a', { roles: ['storage'] })], undefined],
  ['skips a node of another arch', { ...small, arch: 'aarch64' }, [node('a'), node('b', { arch: 'aarch64', free: { cpus: 2, memoryMb: 2048 } })], 'b'],
  ['takes any arch when the image has none', small, [node('a', { arch: 'aarch64' })], 'a'],
  ['needs KVM for a VM', small, [node('a', { kvm: false }), node('b', { kvm: null })], undefined],
  ['runs a container without KVM', { ...small, vm: false }, [node('a', { kvm: false })], 'a'],
  ['needs free CPUs', { ...small, cpus: 8 }, [node('a')], undefined],
  ['needs free memory', { ...small, memoryMb: 16384 }, [node('a')], undefined],
  ['needs free disk when the node reports it', { ...small, diskGb: 200 }, [node('a'), node('b', { free: { cpus: 4, memoryMb: 1024 * 4 } })], 'b'],
  [
    'keeps an anti-affinity group apart',
    { ...small, group: 'web' },
    [node('a', { groups: ['web'] }), node('b', { groups: ['db'], free: { cpus: 2, memoryMb: 2048 } })],
    'b',
  ],
  ['returns nothing when no node is given', small, [], undefined],
])('%s', (_, demand, nodes, expected) => {
  expect(place(demand, nodes)?.id).toBe(expected)
})
