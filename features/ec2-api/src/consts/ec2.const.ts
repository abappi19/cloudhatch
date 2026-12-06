import type { InstanceState } from '@cloudhatch/feature-instances'

/** The EC2 API version whose shapes this answers in, and its XML namespace. */
export const EC2_XMLNS = 'http://ec2.amazonaws.com/doc/2016-11-15/'

/** Our instance states as EC2's: code and name. Reboot and resize happen inside EC2's running and stopped. */
export const ec2States: Record<InstanceState, { code: number; name: string }> = {
  pending: { code: 0, name: 'pending' },
  running: { code: 16, name: 'running' },
  rebooting: { code: 16, name: 'running' },
  'shutting-down': { code: 32, name: 'shutting-down' },
  terminated: { code: 48, name: 'terminated' },
  failed: { code: 48, name: 'terminated' },
  stopping: { code: 64, name: 'stopping' },
  stopped: { code: 80, name: 'stopped' },
  resizing: { code: 80, name: 'stopped' },
}
