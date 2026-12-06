import { useMutation } from '@tanstack/react-query'
import type { SiteSettingsValues } from '../schemas/site.schema'
import { purgeSite, updateSite, verifySite } from '../services/site.service'
import { useInvalidate, useProject } from './use-resources'

function useSiteChange<A>(fn: (project: string, args: A) => Promise<unknown>) {
  const project = useProject()
  const invalidate = useInvalidate('sites')
  return useMutation({ mutationFn: (args: A) => fn(project, args), onSuccess: invalidate })
}

export const useVerifySite = (id: string) => useSiteChange((p) => verifySite(p, id))
export const usePurgeSite = (id: string) => useSiteChange((p) => purgeSite(p, id))
export const useUpdateSite = (id: string) => useSiteChange((p, v: SiteSettingsValues) => updateSite(p, id, v))
