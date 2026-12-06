import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useInvalidate, useProject } from '../hooks/use-resources'
import { type Rule, setSecurityGroupRules } from '../services/network.service'
import { toast } from '../stores/toast.store'
import type { Resource } from '../types/resource.type'
import { Button } from './ui/button.ui'
import { Field, Input, Select } from './ui/field.ui'

const show = (r: Rule) => `${r.protocol}${r.ports ? ` ${r.ports}` : ''} from ${r.cidr}`

/** A security group's inbound rules: remove one, or add one. Outbound rules stay as they are. */
export function SecurityGroupRules({ group }: { group: Resource }) {
  const project = useProject()
  const invalidate = useInvalidate('security-groups')
  const ingress = (group.ingress ?? []) as Rule[]
  const egress = (group.egress ?? []) as Rule[]
  const save = useMutation({
    mutationFn: (next: Rule[]) => setSecurityGroupRules(project, group.id, { ingress: next, egress }),
    onSettled: invalidate,
    onError: (e: Error) => toast(e.message, 'error'),
  })
  const [protocol, setProtocol] = useState<Rule['protocol']>('tcp')
  const [ports, setPorts] = useState('')
  const [cidr, setCidr] = useState('0.0.0.0/0')
  const add = () => save.mutate([...ingress, { protocol, cidr, ...(ports && (protocol === 'tcp' || protocol === 'udp') ? { ports } : {}) }])
  return (
    <div className="grid gap-4 p-4">
      <ul className="grid gap-2">
        {ingress.map((r, n) => (
          <li key={show(r)} className="flex items-center justify-between gap-4 rounded border border-line px-3 py-2 text-sm">
            <span className="font-mono">{show(r)}</span>
            <Button size="sm" aria-label={`Remove ${show(r)}`} disabled={save.isPending} onClick={() => save.mutate(ingress.filter((_, i) => i !== n))}>
              Remove
            </Button>
          </li>
        ))}
        {!ingress.length && <li className="text-muted">No inbound rules: nothing reaches its instances.</li>}
      </ul>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Protocol">
          {(a) => (
            <Select {...a} value={protocol} onChange={(e) => setProtocol(e.target.value as Rule['protocol'])}>
              {['tcp', 'udp', 'icmp', 'all'].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Ports">
          {(a) => <Input {...a} value={ports} onChange={(e) => setPorts(e.target.value)} placeholder="443 or 8000-8100" className="w-36" />}
        </Field>
        <Field label="Source">{(a) => <Input {...a} value={cidr} onChange={(e) => setCidr(e.target.value)} className="w-40" />}</Field>
        <Button variant="primary" onClick={add} disabled={save.isPending || !cidr}>
          Add rule
        </Button>
      </div>
    </div>
  )
}
