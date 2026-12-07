import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import type { Role } from '../consts/roles.const'
import { listMembers } from '../queries/member.query'
import { removeMember, setMember } from '../services/member.service'
import { useProject } from './use-resources'

export function useMembers() {
  const project = useProject()
  return useQuery({ queryKey: QUERY_KEYS.members(project), queryFn: () => listMembers(project) })
}

function useMemberChange<A>(fn: (project: string, args: A) => Promise<unknown>) {
  const project = useProject()
  const client = useQueryClient()
  return useMutation({ mutationFn: (args: A) => fn(project, args), onSuccess: () => client.invalidateQueries({ queryKey: QUERY_KEYS.members(project) }) })
}

export const useSetMember = () => useMemberChange((p, { user, role }: { user: string; role: Role }) => setMember(p, user, role))
export const useRemoveMember = () => useMemberChange((p, user: string) => removeMember(p, user))
