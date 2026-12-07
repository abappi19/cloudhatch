import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'wouter'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { SubnetDialog } from '../components/inline-create/subnet-dialog.component'
import { CreatableSelect } from '../components/ui/creatable-select.ui'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input, Select, Textarea } from '../components/ui/field.ui'
import { useResources } from '../hooks/use-resources'
import { type CreateLoadBalancerValues, createLoadBalancerSchema } from '../schemas/create-load-balancer.schema'
import { createLoadBalancer } from '../services/network.service'

export function CreateLoadBalancerScreen() {
  const subnets = useResources('subnets')
  const [creating, setCreating] = useState(false)
  const groups = useResources('target-groups')
  const form = useForm<CreateLoadBalancerValues>({
    resolver: zodResolver(createLoadBalancerSchema),
    defaultValues: { name: '', type: 'application', subnetId: '', address: '', protocol: 'http', port: 80, targetGroupId: '', certificate: '' },
  })
  const { register, control, formState } = form
  const errors = formState.errors
  const v = useWatch({ control }) as CreateLoadBalancerValues
  return (
    <CreateResource
      kind="load-balancers"
      noun="load balancer"
      form={form}
      aside={<SubnetDialog open={creating} onClose={() => setCreating(false)} onCreated={(id) => form.setValue('subnetId', id)} />}
      create={createLoadBalancer}
      steps={[
        {
          title: 'Name and type',
          fields: ['name', 'type'],
          content: (
            <>
              <Field label="Name" error={errors.name?.message}>
                {(a) => <Input {...a} {...register('name')} autoFocus placeholder="web-lb" />}
              </Field>
              <fieldset className="grid gap-1.5">
                <legend className="mb-1 font-medium">Type</legend>
                <label className="flex items-start gap-2">
                  <input type="radio" value="application" className="mt-1" {...register('type', { onChange: () => form.setValue('protocol', 'http') })} />
                  <span>
                    Application (HTTP and HTTPS)
                    <span className="block text-xs text-muted">Routes by host and path, and can end TLS with your certificate.</span>
                  </span>
                </label>
                <label className="flex items-start gap-2">
                  <input type="radio" value="network" className="mt-1" {...register('type', { onChange: () => form.setValue('protocol', 'tcp') })} />
                  <span>
                    Network (TCP)
                    <span className="block text-xs text-muted">Passes connections through as they are.</span>
                  </span>
                </label>
              </fieldset>
            </>
          ),
        },
        {
          title: 'Network',
          fields: ['subnetId', 'address'],
          content: (
            <>
              <Field label="Subnet" error={errors.subnetId?.message}>
                {(a) => (
                  <CreatableSelect createLabel="Create new subnet" onCreate={() => setCreating(true)} {...a} {...register('subnetId')}>
                    <option value="">Pick a subnet</option>
                    {subnets.data?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({String(s.cidrBlock)})
                      </option>
                    ))}
                  </CreatableSelect>
                )}
              </Field>
              <Field label="Address" hint="The address clients connect to." error={errors.address?.message}>
                {(a) => <Input {...a} {...register('address')} className="max-w-60 font-mono" placeholder="203.0.113.40" />}
              </Field>
            </>
          ),
        },
        {
          title: 'Listener',
          fields: ['protocol', 'port', 'targetGroupId', 'certificate'],
          content: (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Protocol">
                  {(a) => (
                    <Select {...a} {...register('protocol')}>
                      {v.type === 'network' ? (
                        <option value="tcp">TCP</option>
                      ) : (
                        <>
                          <option value="http">HTTP</option>
                          <option value="https">HTTPS</option>
                        </>
                      )}
                    </Select>
                  )}
                </Field>
                <Field label="Port" error={errors.port?.message}>
                  {(a) => <Input {...a} type="number" {...register('port', { valueAsNumber: true })} />}
                </Field>
              </div>
              <Field
                label="Target group"
                hint={
                  <>
                    Where the traffic goes. Make one under{' '}
                    <Link href="/target-groups/new" className="text-accent hover:underline">
                      Target groups
                    </Link>{' '}
                    first.
                  </>
                }
                error={errors.targetGroupId?.message}
              >
                {(a) => (
                  <Select {...a} {...register('targetGroupId')}>
                    <option value="">Pick a target group</option>
                    {groups.data?.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              {v.protocol === 'https' && (
                <Field label="Certificate and key (PEM)" hint="The certificate chain, then the private key.">
                  {(a) => <Textarea {...a} rows={6} {...register('certificate')} />}
                </Field>
              )}
            </>
          ),
        },
      ]}
      review={[
        ['Name', v.name],
        ['Type', v.type === 'application' ? 'Application' : 'Network'],
        ['Subnet', subnets.data?.find((s) => s.id === v.subnetId)?.name ?? '–'],
        ['Address', v.address],
        ['Listener', `${v.protocol.toUpperCase()} ${v.port} to ${groups.data?.find((g) => g.id === v.targetGroupId)?.name ?? '–'}`],
      ]}
    />
  )
}
