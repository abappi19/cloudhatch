import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { VpcDialog } from '../components/inline-create/vpc-dialog.component'
import { CreatableSelect } from '../components/ui/creatable-select.ui'
import { CreateResource } from '../components/resource/create-resource.component'
import { Button } from '../components/ui/button.ui'
import { Field, Input, Select } from '../components/ui/field.ui'
import { Icon } from '../components/ui/icon.ui'
import { useResources } from '../hooks/use-resources'
import { type CreateSecurityGroupValues, createSecurityGroupSchema, PROTOCOLS } from '../schemas/create-security-group.schema'
import { createSecurityGroup } from '../services/network.service'

const SSH = { protocol: 'tcp' as const, ports: '22', cidrBlock: '0.0.0.0/0', description: 'SSH' }

/** A security group with its inbound rules. Outbound is open, as the API sets it by default. */
export function CreateSecurityGroupScreen() {
  const vpcs = useResources('vpcs')
  const [creating, setCreating] = useState(false)
  const form = useForm<CreateSecurityGroupValues>({
    resolver: zodResolver(createSecurityGroupSchema),
    defaultValues: { vpcId: '', name: '', description: '', ingress: [SSH] },
  })
  const { register, control, formState } = form
  const rules = useFieldArray({ control, name: 'ingress' })
  const v = useWatch({ control }) as CreateSecurityGroupValues
  const ruleErrors = formState.errors.ingress
  return (
    <CreateResource
      kind="security-groups"
      noun="security group"
      form={form}
      aside={<VpcDialog open={creating} onClose={() => setCreating(false)} onCreated={(id) => form.setValue('vpcId', id)} />}
      create={createSecurityGroup}
      steps={[
        {
          title: 'Name and VPC',
          fields: ['vpcId', 'name', 'description'],
          content: (
            <>
              <Field label="VPC" error={formState.errors.vpcId?.message}>
                {(a) => (
                  <CreatableSelect createLabel="Create new VPC" onCreate={() => setCreating(true)} {...a} {...register('vpcId')}>
                    <option value="">Pick a VPC</option>
                    {vpcs.data?.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </CreatableSelect>
                )}
              </Field>
              <Field label="Name" error={formState.errors.name?.message}>
                {(a) => <Input {...a} {...register('name')} placeholder="web" />}
              </Field>
              <Field label="Description (optional)">{(a) => <Input {...a} {...register('description')} />}</Field>
            </>
          ),
        },
        {
          title: 'Inbound rules',
          fields: ['ingress'],
          content: (
            <fieldset className="grid gap-2">
              <legend className="mb-1 font-medium">Traffic allowed in</legend>
              <div className="hidden grid-cols-[7rem_8rem_1fr_1fr_2rem] gap-2 text-xs text-muted sm:grid">
                <span>Protocol</span>
                <span>Ports</span>
                <span>From (CIDR)</span>
                <span>Description</span>
              </div>
              {rules.fields.map((f, i) => (
                <div key={f.id} className="grid gap-2 sm:grid-cols-[7rem_8rem_1fr_1fr_2rem]">
                  <Select aria-label={`Rule ${i + 1} protocol`} {...register(`ingress.${i}.protocol`)}>
                    {PROTOCOLS.map((p) => (
                      <option key={p} value={p}>
                        {p === 'all' ? 'All' : p.toUpperCase()}
                      </option>
                    ))}
                  </Select>
                  <Input aria-label={`Rule ${i + 1} ports`} placeholder="All" aria-invalid={!!ruleErrors?.[i]?.ports} {...register(`ingress.${i}.ports`)} />
                  <Input
                    aria-label={`Rule ${i + 1} source`}
                    className="font-mono"
                    aria-invalid={!!ruleErrors?.[i]?.cidrBlock}
                    {...register(`ingress.${i}.cidrBlock`)}
                  />
                  <Input aria-label={`Rule ${i + 1} description`} {...register(`ingress.${i}.description`)} />
                  <Button size="icon" variant="ghost" aria-label={`Remove rule ${i + 1}`} onClick={() => rules.remove(i)}>
                    <Icon name="close" />
                  </Button>
                  {(ruleErrors?.[i]?.ports || ruleErrors?.[i]?.cidrBlock) && (
                    <p className="text-xs text-danger sm:col-span-5">{ruleErrors[i]?.ports?.message ?? ruleErrors[i]?.cidrBlock?.message}</p>
                  )}
                </div>
              ))}
              {!rules.fields.length && <p className="text-muted">No inbound traffic is allowed.</p>}
              <div>
                <Button onClick={() => rules.append({ protocol: 'tcp', ports: '', cidrBlock: '0.0.0.0/0', description: '' })}>
                  <Icon name="plus" />
                  Add rule
                </Button>
              </div>
            </fieldset>
          ),
        },
      ]}
      review={[
        ['VPC', vpcs.data?.find((x) => x.id === v.vpcId)?.name ?? '–'],
        ['Name', v.name],
        ['Inbound rules', v.ingress.length ? v.ingress.map((r) => `${r.protocol} ${r.ports || 'all'} from ${r.cidrBlock}`).join('; ') : 'None'],
        ['Outbound', 'Everything'],
      ]}
    />
  )
}
