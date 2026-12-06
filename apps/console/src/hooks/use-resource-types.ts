import { useQuery } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { listResourceTypes } from '../queries/resource-type.query'

export const useResourceTypes = () => useQuery({ queryKey: QUERY_KEYS.resourceTypes, queryFn: listResourceTypes, staleTime: Infinity })
