import { CERT_DIR, DEFAULT_CHECK_INTERVAL } from '../consts/haproxy.const'
import type { HealthCheck, Listener, Target } from '../types/load-balancer.type'

export type HaproxyLoadBalancer = { id: string; address: string; listeners: Listener[]; certificates: Record<string, string> }
export type HaproxyTargetGroup = { id: string; protocol: 'tcp' | 'http'; port: number; healthCheck: HealthCheck; targets: Target[] }

const GLOBAL = `global
  log /dev/log local0

defaults
  log global
  timeout connect 5s
  timeout client 60s
  timeout server 60s
`

/**
 * The whole config of an edge node's HAProxy: one frontend per listener, one backend per target group in
 * use, and the HTTPS listeners' certificates as files to write beside it. Every value in it was checked by
 * the API's schemas (addresses, ports, IDs, and hosts and paths without spaces), so nothing here escapes.
 */
export function renderHaproxy(loadBalancers: HaproxyLoadBalancer[], targetGroups: HaproxyTargetGroup[]) {
  const sections = [GLOBAL]
  const certificates: Record<string, string> = {}
  const used = new Set<string>()

  for (const lb of loadBalancers) {
    for (const listener of lb.listeners) {
      const name = `${lb.id}-${listener.port}`
      const http = listener.protocol !== 'tcp'
      let bind = `${lb.address}:${listener.port}`
      if (listener.protocol === 'https') {
        certificates[`${name}.pem`] = lb.certificates[listener.port]!
        bind += ` ssl crt ${CERT_DIR}/${name}.pem`
      }
      const lines = [`frontend ${name}`, `  bind ${bind}`, `  mode ${http ? 'http' : 'tcp'}`]
      if (http) lines.push('  option forwardfor')
      for (const rule of listener.rules ?? []) {
        const conditions = [rule.host && `{ hdr(host),field(1,:) -i ${rule.host} }`, rule.pathPrefix && `{ path_beg ${rule.pathPrefix} }`].filter(Boolean)
        lines.push(`  use_backend ${rule.targetGroupId} if ${conditions.join(' ')}`)
        used.add(rule.targetGroupId)
      }
      lines.push(`  default_backend ${listener.targetGroupId}`)
      used.add(listener.targetGroupId)
      sections.push(lines.join('\n') + '\n')
    }
  }

  for (const group of targetGroups.filter((g) => used.has(g.id))) {
    const inter = `inter ${group.healthCheck.intervalSeconds ?? DEFAULT_CHECK_INTERVAL}s`
    const lines = [`backend ${group.id}`, `  mode ${group.protocol}`, '  balance roundrobin']
    // HTTP/1.1 with a Host header: many servers refuse the HTTP/1.0 check HAProxy sends by default.
    if (group.protocol === 'http')
      lines.push('  option httpchk', `  http-check send meth GET uri ${group.healthCheck.path ?? '/'} ver HTTP/1.1 hdr host localhost`)
    group.targets.forEach((t, i) => lines.push(`  server t${i} ${t.address}:${t.port ?? group.port} check ${inter}`))
    sections.push(lines.join('\n') + '\n')
  }
  return { config: sections.join('\n'), certificates }
}
