/** The node's third-party components, in the order they install, with what each is for. `prepare-node <id>` installs one. */
export const COMPONENTS = [
  { id: 'incus', name: 'Incus', why: 'runs the virtual machines and containers' },
  { id: 'wireguard', name: 'WireGuard tools', why: 'links the nodes of a cluster' },
  { id: 'qemu-img', name: 'qemu-img', why: 'converts imported VM disks' },
  { id: 'object-store', name: 'Object store (SeaweedFS)', why: 'stores the S3 buckets' },
  { id: 'dns', name: 'DNS (PowerDNS)', why: 'answers for your DNS zones' },
  { id: 'edge', name: 'Edge (HAProxy)', why: 'takes public traffic for load balancers and sites' },
  { id: 'metrics', name: 'Metrics (VictoriaMetrics)', why: 'keeps the numbers behind charts and alarms' },
  { id: 'logs', name: 'Logs (VictoriaLogs)', why: 'keeps the logs you search' },
] as const

export type ComponentId = (typeof COMPONENTS)[number]['id']
