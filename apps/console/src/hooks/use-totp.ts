import { useMutation, useQueryClient } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { confirmTotp, disableTotp, startTotp } from '../services/totp.service'

export const useStartTotp = () => useMutation({ mutationFn: startTotp })

/** Turning two-factor on or off reloads who is signed in, which carries whether it's on. */
function useTotpChange(fn: (code: string) => Promise<unknown>) {
  const client = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => client.invalidateQueries({ queryKey: QUERY_KEYS.me }) })
}

export const useConfirmTotp = () => useTotpChange(confirmTotp)
export const useDisableTotp = () => useTotpChange(disableTotp)
