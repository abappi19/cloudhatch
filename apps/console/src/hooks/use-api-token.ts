import { useMutation } from '@tanstack/react-query'
import { createApiToken } from '../services/token.service'

export const useCreateApiToken = () => useMutation({ mutationFn: createApiToken })
