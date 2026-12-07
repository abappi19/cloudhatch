import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { getDrainPreview } from '../queries/node.query'
import { endMaintenance, startMaintenance } from '../services/node.service'

/** The moves still to do, read every few seconds while the node drains, so the dialog shows progress. */
export const useDrainPreview = (node: string, polling: boolean) =>
  useQuery({ queryKey: QUERY_KEYS.drain(node), queryFn: () => getDrainPreview(node), refetchInterval: polling ? 3000 : false })

function useNodeChange(fn: (node: string) => Promise<unknown>) {
  const client = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => client.invalidateQueries({ queryKey: QUERY_KEYS.clusterHealth }) })
}

export const useStartMaintenance = () => useNodeChange(startMaintenance)
export const useEndMaintenance = () => useNodeChange(endMaintenance)
