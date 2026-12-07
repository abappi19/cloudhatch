/** The parts of Incus's instance state (`GET /1.0/instances/<name>/state`) the metrics read, in its own field names. */
export type InstanceState = {
  cpu?: { usage: number } // nanoseconds, since the instance started
  memory?: { usage: number } // bytes
  disk?: Record<string, { usage: number }> // bytes, per disk device
  network?: Record<string, { counters: { bytes_received: number; bytes_sent: number } }> | null
}
