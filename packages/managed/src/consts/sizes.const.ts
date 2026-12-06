/** The sizes every engine offers; a resize moves between them. */
export const sizes = {
  small: { cpus: 1, memoryMb: 1024 },
  medium: { cpus: 2, memoryMb: 4096 },
  large: { cpus: 4, memoryMb: 16384 },
} as const

export type Size = keyof typeof sizes
