import { runSteps } from '@cloudhatch/installer/incus-install'
import { ovnSteps } from '@cloudhatch/installer/ovn-install'
import { machineFacts } from '@cloudhatch/installer/preflight'
import { isOvnConfig } from '@cloudhatch/protocol/ovn'

const error = (status: number, message: string) => ({ status, body: { type: 'error', error: message, error_code: status } })
let busy = false

/**
 * `PUT /cloudhatch/ovn`: installs OVN on this node if needed and points it at the central node, over the
 * overlay. One at a time: the control plane asks again on its next sync while an install still runs.
 */
export async function applyOvn(body: unknown, run = runSteps, os = () => machineFacts().os) {
  if (!isOvnConfig(body)) return error(400, 'The body is not an OVN config.')
  if (busy) return error(409, 'OVN is still being set up on this node.')
  busy = true
  try {
    await run(ovnSteps(os(), body))
    return { status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: null } }
  } catch (e) {
    return error(500, `Setting up OVN failed: ${(e as Error).message}`)
  } finally {
    busy = false
  }
}
