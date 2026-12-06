import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useProject } from '../hooks/use-resources'
import { listQuotas, setQuota } from '../services/service-account.service'
import { toast } from '../stores/toast.store'
import { Button } from './ui/button.ui'
import { Input } from './ui/field.ui'
import { Panel } from './ui/panel.ui'

/** The project's quotas: what each resource uses and its limit, which a cluster admin changes. */
export function Quotas() {
  const project = useProject()
  const client = useQueryClient()
  const quotas = useQuery({ queryKey: ['quotas', project], queryFn: () => listQuotas(project) })
  return (
    <Panel title="Quotas">
      <table className="w-full text-sm">
        <tbody>
          {quotas.data?.map((q) => (
            <QuotaRow key={q.resource} quota={q} onSaved={() => client.invalidateQueries({ queryKey: ['quotas', project] })} />
          ))}
        </tbody>
      </table>
      {quotas.error && <p className="p-4 text-danger">{quotas.error.message}</p>}
    </Panel>
  )
}

function QuotaRow({ quota, onSaved }: { quota: { resource: string; limit: number | null; used: number }; onSaved: () => void }) {
  const project = useProject()
  const [limit, setLimit] = useState(quota.limit === null ? '' : String(quota.limit))
  const save = useMutation({
    mutationFn: () => setQuota(project, quota.resource, limit === '' ? null : Number(limit)),
    onSuccess: () => {
      toast(`The ${quota.resource} quota is saved.`)
      onSaved()
    },
    onError: (e: Error) => toast(e.message, 'error'),
  })
  return (
    <tr className="border-t border-line">
      <td className="px-4 py-2">{quota.resource}</td>
      <td className="px-4 py-2 text-muted">{quota.used} used</td>
      <td className="px-4 py-2">
        <Input aria-label={`${quota.resource} limit`} value={limit} placeholder="No limit" onChange={(e) => setLimit(e.target.value)} className="w-28" />
      </td>
      <td className="px-4 py-2">
        <Button size="sm" aria-label={`Save the ${quota.resource} limit`} onClick={() => save.mutate()}>
          Save
        </Button>
      </td>
    </tr>
  )
}
