import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useInvalidate, useProject } from '../hooks/use-resources'
import { type Rule, setSecurityGroupRules } from '../services/network.service'
import { toast } from '../stores/toast.store'
import type { Resource } from '../types/resource.type'
import { Button } from './ui/button.ui'
import { Field, Input, Select } from './ui/field.ui'

const show = (r: Rule) => `${r.protocol}${r.ports ? ` ${r.ports}` : ''} from ${r.cidrBlock}`

// The rule types AWS offers; a type fixes the protocol and, for the common ones, the port.
const TYPES = {
  ssh: { label: 'SSH', protocol: 'tcp', ports: '22' },
  http: { label: 'HTTP', protocol: 'tcp', ports: '80' },
  https: { label: 'HTTPS', protocol: 'tcp', ports: '443' },
  tcp: { label: 'Custom TCP', protocol: 'tcp', ports: '' },
  udp: { label: 'Custom UDP', protocol: 'udp', ports: '' },
  icmp: { label: 'All ICMP', protocol: 'icmp', ports: '' },
  all: { label: 'All traffic', protocol: 'all', ports: '' },
} as const

/** One direction's rules: remove one, or add one by type, port and source (or destination, outbound). */
function RuleList({
  title,
  direction,
  rules,
  save,
  busy,
}: {
  title: string
  direction: 'ingress' | 'egress'
  rules: Rule[]
  save: (next: Rule[]) => void
  busy: boolean
}) {
  const [type, setType] = useState<keyof typeof TYPES>('ssh')
  const [ports, setPorts] = useState('')
  const [cidrBlock, setCidr] = useState('0.0.0.0/0')
  const fixed = TYPES[type].ports
  const custom = type === 'tcp' || type === 'udp'
  const add = () => save([...rules, { protocol: TYPES[type].protocol, cidrBlock, ...((custom ? ports : fixed) ? { ports: custom ? ports : fixed } : {}) }])
  return (
    <div className="grid gap-4 p-4">
      <h3 className="font-semibold">{title}</h3>
      <ul className="grid gap-2">
        {rules.map((r, n) => (
          <li key={show(r)} className="flex items-center justify-between gap-4 rounded border border-line px-3 py-2 text-sm">
            <span className="font-mono">{show(r)}</span>
            <Button size="sm" aria-label={`Remove ${show(r)}`} disabled={busy} onClick={() => save(rules.filter((_, i) => i !== n))}>
              Remove
            </Button>
          </li>
        ))}
        {!rules.length && (
          <li className="text-muted">
            {direction === 'ingress' ? 'No inbound rules: nothing reaches its instances.' : 'No outbound rules: its instances can’t reach out.'}
          </li>
        )}
      </ul>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Type">
          {(a) => (
            <Select {...a} value={type} onChange={(e) => setType(e.target.value as keyof typeof TYPES)}>
              {Object.entries(TYPES).map(([key, t]) => (
                <option key={key} value={key}>
                  {t.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Port range">
          {(a) => (
            <Input
              {...a}
              value={custom ? ports : fixed}
              disabled={!custom}
              onChange={(e) => setPorts(e.target.value)}
              placeholder="443 or 8000-8100"
              className="w-36"
            />
          )}
        </Field>
        <Field label={direction === 'ingress' ? 'Source' : 'Destination'}>
          {(a) => <Input {...a} value={cidrBlock} onChange={(e) => setCidr(e.target.value)} className="w-40" />}
        </Field>
        <Button variant="primary" onClick={add} disabled={busy || !cidrBlock || (custom && !ports)}>
          Add rule
        </Button>
      </div>
    </div>
  )
}

/** A security group's inbound and outbound rules, each with its add-rule row. Saving replaces all rules, as the API does. */
export function SecurityGroupRules({ group }: { group: Resource }) {
  const project = useProject()
  const invalidate = useInvalidate('security-groups')
  const ingress = (group.ingress ?? []) as Rule[]
  const egress = (group.egress ?? []) as Rule[]
  const save = useMutation({
    mutationFn: (next: { ingress: Rule[]; egress: Rule[] }) => setSecurityGroupRules(project, group.id, next),
    onSettled: invalidate,
    onError: (e: Error) => toast(e.message, 'error'),
  })
  return (
    <div className="divide-y divide-line">
      <RuleList title="Inbound rules" direction="ingress" rules={ingress} busy={save.isPending} save={(next) => save.mutate({ ingress: next, egress })} />
      <RuleList title="Outbound rules" direction="egress" rules={egress} busy={save.isPending} save={(next) => save.mutate({ ingress, egress: next })} />
    </div>
  )
}
