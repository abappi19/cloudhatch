import { status } from 'elysia'
import { change, getVolume } from './volumes.service'

/** Attaches the volume to instance `instanceId` as a disk; a VM sees it as a new block device. */
export async function attachVolume(projectId: string, id: string, instanceId: string, actor: string) {
  const volume = await getVolume(projectId, id)
  if (volume.status === 'in-use') throw status(409, `The volume is attached to ${volume.instanceId} already`)
  if (volume.status !== 'available') throw status(409, `The volume is ${volume.status}`)
  return change(volume, 'volume.attach', { status: 'attaching', instanceId }, actor)
}

export async function detachVolume(projectId: string, id: string, actor: string) {
  const volume = await getVolume(projectId, id)
  if (volume.status !== 'in-use') throw status(409, `The volume is ${volume.status}, not attached`)
  return change(volume, 'volume.detach', { status: 'detaching' }, actor)
}
