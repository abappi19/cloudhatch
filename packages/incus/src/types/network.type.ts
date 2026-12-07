// The network parts of the Incus REST API cloudhatch uses: networks, network ACLs, forwards and load
// balancers (https://linuxcontainers.org/incus/docs/main/rest-api-spec/). Field names are Incus's own.

export type NetworksPost = { name: string; type: 'bridge' | 'ovn'; description?: string; config: Record<string, string> }
export type Network = NetworksPost & { managed: boolean; status: string; used_by: string[] }

export type AclRule = {
  action: 'allow' | 'reject' | 'drop'
  state: 'enabled' | 'disabled' | 'logged'
  source?: string
  destination?: string
  protocol?: string
  source_port?: string
  destination_port?: string
  description?: string
}
export type NetworkAcl = { name: string; description?: string; ingress: AclRule[]; egress: AclRule[]; config?: Record<string, string> }

export type ForwardPort = { protocol: 'tcp' | 'udp'; listen_port: string; target_address: string; target_port?: string; description?: string }
/** Traffic to `listen_address` goes to `config.target_address` (every port) or to the `ports` listed. */
export type NetworkForward = { listen_address: string; description?: string; config: Record<string, string>; ports: ForwardPort[] }

export type LoadBalancerBackend = { name: string; target_address: string; target_port?: string; description?: string }
export type LoadBalancerPort = { protocol: 'tcp' | 'udp'; listen_port: string; target_backend: string[]; description?: string }
export type NetworkLoadBalancer = {
  listen_address: string
  description?: string
  config: Record<string, string>
  backends: LoadBalancerBackend[]
  ports: LoadBalancerPort[]
}
