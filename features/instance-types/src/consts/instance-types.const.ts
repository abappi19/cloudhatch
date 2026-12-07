/** An instance size. Disk is the root disk an instance of this type gets. */
export type InstanceType = { name: string; cpus: number; memoryMb: number; diskGb: number }

/** The sizes an instance can launch with, smallest first. */
export const instanceTypes: readonly InstanceType[] = [
  { name: 't-nano', cpus: 1, memoryMb: 512, diskGb: 10 },
  { name: 't-micro', cpus: 1, memoryMb: 1024, diskGb: 10 },
  { name: 't-small', cpus: 1, memoryMb: 2048, diskGb: 20 },
  { name: 't-medium', cpus: 2, memoryMb: 4096, diskGb: 40 },
  { name: 't-large', cpus: 2, memoryMb: 8192, diskGb: 80 },
  { name: 't-xlarge', cpus: 4, memoryMb: 16384, diskGb: 160 },
  { name: 't-2xlarge', cpus: 8, memoryMb: 32768, diskGb: 320 },
]

export const findInstanceType = (name: string) => instanceTypes.find((type) => type.name === name)
