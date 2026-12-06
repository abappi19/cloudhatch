import { attachVolume, createVolume, deleteVolume, detachVolume, listVolumes } from '@cloudhatch/feature-volumes'
import type { Action } from '../types/caller.type'
import { list, tag } from '../utils/query.util'
import { Ec2Error, ec2Call } from '../utils/xml.util'

type Volume = Awaited<ReturnType<typeof listVolumes>>[number]

const ZONE = 'local' // one zone: the cluster

// EC2's volume states; attaching and detaching show on the attachment, updating is still in use or available.
const state = (v: Volume) =>
  ({ creating: 'creating', available: 'available', attaching: 'available', 'in-use': 'in-use', detaching: 'in-use', deleting: 'deleting', error: 'error' })[
    v.status === 'updating' ? (v.instanceId ? 'in-use' : 'available') : v.status
  ]

const attachment = (v: Volume) =>
  v.instanceId
    ? [{ volumeId: v.id, instanceId: v.instanceId, status: v.status === 'attaching' ? 'attaching' : v.status === 'detaching' ? 'detaching' : 'attached' }]
    : []

const item = (v: Volume) => ({
  volumeId: v.id,
  size: v.sizeGib,
  availabilityZone: ZONE,
  status: state(v),
  createTime: v.createdAt.toISOString(),
  volumeType: 'standard',
  attachmentSet: attachment(v),
  tagSet: [{ key: 'Name', value: v.name }],
})

const notFound = { 404: 'InvalidVolume.NotFound' }

export const volumeActions: Record<string, Action> = {
  async CreateVolume({ projectId, actor }, params) {
    const sizeGib = Number(params.Size)
    if (!Number.isInteger(sizeGib) || sizeGib < 1) throw new Ec2Error('MissingParameter', 'Size, in GiB, is required')
    const name = tag(params, 'volume', 'Name') ?? `volume-${crypto.randomUUID().slice(0, 8)}`
    const volume = await ec2Call(createVolume(projectId, { name, sizeGib }, actor), { 403: 'VolumeLimitExceeded', 409: 'InvalidParameterValue' })
    const { attachmentSet: _, ...shown } = item(volume)
    return shown
  },
  async DeleteVolume({ projectId, actor }, params) {
    await ec2Call(deleteVolume(projectId, params.VolumeId ?? '', actor), { ...notFound, 409: 'VolumeInUse' })
    return { return: true }
  },
  async DescribeVolumes({ projectId }, params) {
    const ids = list(params, 'VolumeId')
    const all = await listVolumes(projectId)
    const missing = ids.filter((id) => !all.some((v) => v.id === id))
    if (missing.length) throw new Ec2Error('InvalidVolume.NotFound', `The volumes '${missing.join(', ')}' do not exist`)
    return { volumeSet: all.filter((v) => !ids.length || ids.includes(v.id)).map(item) }
  },
  async AttachVolume({ projectId, actor }, params) {
    const volume = await ec2Call(attachVolume(projectId, params.VolumeId ?? '', params.InstanceId ?? '', actor), notFound)
    return { volumeId: volume.id, instanceId: volume.instanceId, device: params.Device, status: 'attaching', attachTime: new Date().toISOString() }
  },
  async DetachVolume({ projectId, actor }, params) {
    const volume = await ec2Call(detachVolume(projectId, params.VolumeId ?? '', actor), notFound)
    return { volumeId: volume.id, instanceId: volume.instanceId, status: 'detaching' }
  },
}
