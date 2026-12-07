import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { getClusterHealth, listBackups } from '../queries/cluster.query'
import { backUpNow } from '../services/cluster.service'

export const useClusterHealth = () => useQuery({ queryKey: QUERY_KEYS.clusterHealth, queryFn: getClusterHealth, refetchInterval: 15_000 })

export const useBackups = () => useQuery({ queryKey: QUERY_KEYS.backups, queryFn: listBackups })

/** The backup runs as a job, so the list is read again a few seconds later. */
export function useBackUpNow() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: backUpNow,
    onSuccess: () => setTimeout(() => client.invalidateQueries({ queryKey: QUERY_KEYS.backups }), 3000),
  })
}
