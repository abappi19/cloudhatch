// OVN mode, over the same `call` frames as Incus calls, answered by the agent itself: `PUT /cloudhatch/ovn`
// with an OvnConfig installs OVN on the node if needed and points it at the central node, all over the
// WireGuard overlay. An older agent answers 403, as for any path outside /1.0.

export const OVN_PATH = '/cloudhatch/ovn'

/**
 * `central`: this node runs OVN's northbound and southbound databases and northd too. `encapIp`: this node's
 * overlay address, which its tunnels use. `remote`: the central node's overlay address.
 */
export type OvnConfig = { central: boolean; encapIp: string; remote: string }

const IP = /^(?:\d{1,3}\.){3}\d{1,3}$/

/** Whether a PUT body is an OvnConfig, with addresses that can't carry anything into a command. */
export function isOvnConfig(body: unknown): body is OvnConfig {
  const { central, encapIp, remote } = (body ?? {}) as Partial<OvnConfig>
  return typeof central === 'boolean' && typeof encapIp === 'string' && IP.test(encapIp) && typeof remote === 'string' && IP.test(remote)
}
