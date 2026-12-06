/**
 * What still uses a subnet, a VPC or a security group, in words (`load balancer lb-…`), or undefined. Features that place
 * things in a subnet or VPC push one in their index, as features/load-balancers does, since features/vpcs
 * can't import them back.
 */
export type NetworkUser = (kind: 'subnet' | 'vpc' | 'security-group', id: string) => Promise<string | undefined>

export const networkUsers: NetworkUser[] = []

/** The first user the registered features report, or undefined. */
export async function firstUser(kind: Parameters<NetworkUser>[0], id: string) {
  for (const user of networkUsers) {
    const found = await user(kind, id)
    if (found) return found
  }
  return undefined
}
