import { useMutation, useQuery } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { listInstanceTypes } from '../queries/instance-type.query'
import {
  type InstanceAction,
  associateElasticIp,
  attachVolume,
  changeInstanceType,
  growRootDisk,
  launchInstance,
  runInstanceAction,
} from '../services/instance.service'
import type { LaunchValues } from '../schemas/launch-instance.schema'
import { useInvalidate, useProject } from './use-resources'

export const useInstanceTypes = () => useQuery({ queryKey: QUERY_KEYS.instanceTypes, queryFn: listInstanceTypes, staleTime: Infinity })

export function useLaunchInstance() {
  const project = useProject()
  const invalidate = useInvalidate('instances')
  return useMutation({ mutationFn: (values: LaunchValues) => launchInstance(project, values), onSuccess: invalidate })
}

/** Runs one action on several instances. */
export function useInstanceAction() {
  const project = useProject()
  const invalidate = useInvalidate('instances')
  return useMutation({
    mutationFn: ({ ids, action }: { ids: string[]; action: InstanceAction }) => Promise.all(ids.map((id) => runInstanceAction(project, id, action))),
    onSettled: invalidate,
  })
}

/** Changes to one instance from its page: grow its root disk, attach a volume, give it an elastic IP. */
export function useInstanceChanges(id: string) {
  const project = useProject()
  const instances = useInvalidate('instances')
  const volumes = useInvalidate('volumes')
  const eips = useInvalidate('elastic-ips')
  return {
    changeType: useMutation({ mutationFn: (type: string) => changeInstanceType(project, id, type), onSettled: instances }),
    grow: useMutation({ mutationFn: (gb: number) => growRootDisk(project, id, gb), onSettled: instances }),
    attach: useMutation({ mutationFn: (volume: string) => attachVolume(project, volume, id), onSettled: volumes }),
    associate: useMutation({
      mutationFn: ({ eip, instance }: { eip: string; instance: { id: string; subnetId: string; privateIp: string } }) =>
        associateElasticIp(project, eip, instance),
      onSettled: () => Promise.all([eips(), instances()]),
    }),
  }
}
