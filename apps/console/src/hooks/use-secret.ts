import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { getSecret, getSecretValue } from '../queries/secret.query'
import { addSecretVersion } from '../services/secret.service'
import { useProject } from './use-resources'

export function useSecret(id: string) {
  const project = useProject()
  return useQuery({ queryKey: QUERY_KEYS.secret(project, id), queryFn: () => getSecret(project, id) })
}

/** The value, read only once someone asks to reveal it (the API logs each read), and never kept after the page. */
export function useSecretValue(id: string, revealed: boolean) {
  const project = useProject()
  return useQuery({ queryKey: QUERY_KEYS.secretValue(project, id), queryFn: () => getSecretValue(project, id), enabled: revealed, gcTime: 0, staleTime: 0 })
}

export function useAddSecretVersion(id: string) {
  const project = useProject()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (value: string) => addSecretVersion(project, id, value),
    onSuccess: () => client.invalidateQueries({ queryKey: QUERY_KEYS.secret(project, id) }),
  })
}
