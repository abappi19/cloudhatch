import { listImages } from '@cloudhatch/feature-images'
import { instanceTypes } from '@cloudhatch/feature-instance-types'
import type { Action } from '../types/caller.type'
import { list } from '../utils/query.util'
import { Ec2Error } from '../utils/xml.util'

const imageStates = { pending: 'pending', available: 'available', deleting: 'deregistered', failed: 'failed' } as const

const describeImages: Action = async ({ projectId }, params) => {
  const ids = list(params, 'ImageId')
  const all = await listImages(projectId)
  const missing = ids.filter((id) => !all.some((image) => image.id === id))
  if (missing.length) throw new Ec2Error('InvalidAMIID.NotFound', `The image IDs '${missing.join(', ')}' do not exist`)
  return {
    imagesSet: all
      .filter((image) => !ids.length || ids.includes(image.id))
      .map((image) => ({
        imageId: image.id,
        name: image.name,
        imageState: imageStates[image.status],
        isPublic: image.public,
        imageType: 'machine',
        architecture: 'arch' in image ? (image.arch ?? undefined) : undefined,
        creationDate: 'createdAt' in image ? image.createdAt.toISOString() : undefined,
      })),
  }
}

const describeInstanceTypes: Action = async (_, params) => {
  const names = list(params, 'InstanceType')
  const missing = names.filter((name) => !instanceTypes.some((type) => type.name === name))
  if (missing.length) throw new Ec2Error('InvalidInstanceType', `The instance types '${missing.join(', ')}' do not exist`)
  return {
    instanceTypeSet: instanceTypes
      .filter((type) => !names.length || names.includes(type.name))
      .map((type) => ({ instanceType: type.name, vCpuInfo: { defaultVCpus: type.cpus }, memoryInfo: { sizeInMiB: type.memoryMb } })),
  }
}

export const catalogActions: Record<string, Action> = { DescribeImages: describeImages, DescribeInstanceTypes: describeInstanceTypes }
