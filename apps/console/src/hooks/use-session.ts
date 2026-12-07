import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { getMe, getSetup } from '../queries/session.query'
import { runSetup, signIn, signOut } from '../services/session.service'

export const useSetupState = () => useQuery({ queryKey: QUERY_KEYS.setup, queryFn: getSetup, select: (s) => ({ needed: !s.done }) })

export const useMe = () => useQuery({ queryKey: QUERY_KEYS.me, queryFn: getMe })

/** Setup, sign-in and sign-out each reload who is signed in. */
function useSessionChange<A, R>(fn: (args: A) => Promise<R>) {
  const client = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => client.resetQueries() })
}

export const useRunSetup = () => useSessionChange(runSetup)
export const useSignIn = () => useSessionChange(signIn)

/** Signing out drops every read at once, so no screen asks the API again without a session. */
export function useSignOut() {
  const client = useQueryClient()
  return useMutation({ mutationFn: signOut, onSuccess: () => client.clear() })
}
