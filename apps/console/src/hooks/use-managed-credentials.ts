import { useQuery } from '@tanstack/react-query'
import { getManagedCredentials } from '../queries/managed-credentials.query'
import { useProject } from './use-resources'

/** The admin password, read only once someone asks to reveal it (the API logs each read), and never kept after the page. */
export function useManagedCredentials(id: string, revealed: boolean) {
  const project = useProject()
  // Not under 'resources', so reloading a list doesn't read the password again.
  return useQuery({
    queryKey: ['managed-credentials', project, id],
    queryFn: () => getManagedCredentials(project, id),
    enabled: revealed,
    gcTime: 0,
    staleTime: 0,
  })
}
