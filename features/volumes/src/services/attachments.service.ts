import { status } from 'elysia'
import { placedInstance } from './placement.service'
import { change, getVolume } from './volumes.service'

/** Attaches the volume to instance `instanceId` on the same node as a disk; a VM sees it as a new block device. */
export async function attachVolume(projectId: string, id: string, instanceId: string, actor: string) {
  const volume = await getVolume(projectId, id)
  if (volume.status === 'in-use') throw status(409, `The volume is attached to ${volume.instanceId} already`)
  if (volume.status !== 'available') throw status(409, `The volume is ${volume.status}`)
  const instance = await placedInstance(projectId, instanceId)
  if (volume.nodeId && instance.nodeId !== volume.nodeId) throw status(409, `The volume is on node ${volume.nodeId} and the instance on ${instance.nodeId}`)
  if (volume.format === 'block' && instance.kind === 'container')
    throw status(409, 'This volume is a block disk, which only VMs can use. Create a filesystem volume to attach it to a container.')
  return change(volume, 'volume.attach', { status: 'attaching', instanceId }, actor)
}

export async function detachVolume(projectId: string, id: string, actor: string) {
  const volume = await getVolume(projectId, id)
  if (volume.status !== 'in-use') throw status(409, `The volume is ${volume.status}, not attached`)
  return change(volume, 'volume.detach', { status: 'detaching' }, actor)
}
