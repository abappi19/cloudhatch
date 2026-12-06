import type { InstanceState } from '../../db/instances.schema'
import { requestAction } from './actions.service'
import { findInstance } from './instances.service'
import { launchInstance } from './launch.service'

/** Instances as other features drive them (auto-scaling's InstancesApi). Every call is safe to repeat. */
export const instancesApi = {
  async launch({ projectId, token, name, template, actor }: { projectId: string; token: string; name: string; template: LaunchTemplate; actor: string }) {
    const { image, ...rest } = template
    const result = await launchInstance(projectId, { name, kind: 'vm', imageId: image, clientToken: token, ...rest }, actor)
    if ('error' in result) throw new Error(result.error)
    return result.instance.id
  },
  /** Terminates the instance; one already terminating, terminated or gone is left as it is. */
  async terminate({ projectId, instanceId, actor }: { projectId: string; instanceId: string; actor: string }) {
    await requestAction(projectId, instanceId, 'terminate', actor)
  },
  status: async (projectId: string, instanceId: string): Promise<InstanceState | undefined> => (await findInstance(projectId, instanceId))?.state,
}

type LaunchTemplate = { instanceType: string; image: string; keyPairId?: string; userData?: string; subnetId?: string }
