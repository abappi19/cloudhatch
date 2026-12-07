import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { VpcDialog } from '../components/inline-create/vpc-dialog.component'
import { CreatableSelect } from '../components/ui/creatable-select.ui'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input } from '../components/ui/field.ui'
import { useResources } from '../hooks/use-resources'
import { type CreateSubnetValues, createSubnetSchema } from '../schemas/create-subnet.schema'
import { createSubnet } from '../services/network.service'

export function CreateSubnetScreen() {
  const vpcs = useResources('vpcs')
  const [creating, setCreating] = useState(false)
  const form = useForm<CreateSubnetValues>({ resolver: zodResolver(createSubnetSchema), defaultValues: { vpcId: '', name: '', cidrBlock: '', nat: true } })
  const { register, control, formState } = form
  const v = useWatch({ control }) as CreateSubnetValues
  const vpc = vpcs.data?.find((x) => x.id === v.vpcId)
  return (
    <CreateResource
      kind="subnets"
      noun="subnet"
      form={form}
      aside={<VpcDialog open={creating} onClose={() => setCreating(false)} onCreated={(id) => form.setValue('vpcId', id)} />}
      create={createSubnet}
      steps={[
        {
          title: 'VPC and range',
          fields: ['vpcId', 'name', 'cidrBlock'],
          content: (
            <>
              <Field label="VPC" error={formState.errors.vpcId?.message}>
                {(a) => (
                  <CreatableSelect createLabel="Create new VPC" onCreate={() => setCreating(true)} {...a} {...register('vpcId')}>
                    <option value="">Pick a VPC</option>
                    {vpcs.data?.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} ({String(x.cidrBlock)})
                      </option>
                    ))}
                  </CreatableSelect>
                )}
              </Field>
              <Field label="Name" error={formState.errors.name?.message}>
                {(a) => <Input {...a} {...register('name')} placeholder="main-a" />}
              </Field>
              <Field
                label="Address range (CIDR)"
                hint={vpc ? `Inside the VPC's ${String(vpc.cidrBlock)}, from /16 to /28.` : 'Inside the VPC’s range.'}
                error={formState.errors.cidrBlock?.message}
              >
                {(a) => <Input {...a} {...register('cidrBlock')} className="max-w-60 font-mono" placeholder="10.0.1.0/24" />}
              </Field>
            </>
          ),
        },
        {
          title: 'Internet access',
          fields: ['nat'],
          content: (
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" {...register('nat')} />
              <span>
                Instances can reach the internet
                <span className="block text-xs text-muted">Outbound traffic goes out through the node's address.</span>
              </span>
            </label>
          ),
        },
      ]}
      review={[
        ['VPC', vpc?.name ?? '–'],
        ['Name', v.name],
        ['Address range', v.cidrBlock],
        ['Internet access', v.nat ? 'Yes' : 'No'],
      ]}
    />
  )
}
