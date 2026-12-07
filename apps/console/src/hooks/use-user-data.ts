import { useQuery } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { getUserData } from '../queries/user-data.query'
import { useProject } from './use-resources'

/** An instance's user data, for editors. For anyone else the read fails with 403 and the page leaves it out. */
export function useUserData(id: string) {
  const project = useProject()
  return useQuery({ queryKey: QUERY_KEYS.userData(project, id), queryFn: () => getUserData(project, id) })
}
