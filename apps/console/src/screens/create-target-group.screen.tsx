import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { VpcDialog } from '../components/inline-create/vpc-dialog.component'
import { CreatableSelect } from '../components/ui/creatable-select.ui'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input, Select } from '../components/ui/field.ui'
import { useResources } from '../hooks/use-resources'
import { type CreateTargetGroupValues, createTargetGroupSchema } from '../schemas/create-target-group.schema'
import { createTargetGroup } from '../services/network.service'

export function CreateTargetGroupScreen() {
  const vpcs = useResources('vpcs')
  const [creating, setCreating] = useState(false)
  const form = useForm<CreateTargetGroupValues>({
    resolver: zodResolver(createTargetGroupSchema),
    defaultValues: { vpcId: '', name: '', protocol: 'http', port: 80, healthPath: '/' },
  })
  const { register, control, formState } = form
  const v = useWatch({ control }) as CreateTargetGroupValues
  return (
    <CreateResource
      kind="target-groups"
      noun="target group"
      form={form}
      aside={<VpcDialog open={creating} onClose={() => setCreating(false)} onCreated={(id) => form.setValue('vpcId', id)} />}
      create={createTargetGroup}
      steps={[
        {
          title: 'Name and VPC',
          fields: ['vpcId', 'name'],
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
            </>
          ),
        },
        {
          title: 'Port and health check',
          fields: ['protocol', 'port', 'healthPath'],
          content: (
            <>
              <Field label="Protocol">
                {(a) => (
                  <Select {...a} {...register('protocol')} className="max-w-40">
                    <option value="http">HTTP</option>
                    <option value="tcp">TCP</option>
                  </Select>
                )}
              </Field>
              <Field label="Port on the targets" error={formState.errors.port?.message}>
                {(a) => <Input {...a} type="number" className="max-w-40" {...register('port', { valueAsNumber: true })} />}
              </Field>
              <Field label="Health check path" hint="HTTP only. A target gets traffic once this answers 2xx." error={formState.errors.healthPath?.message}>
                {(a) => <Input {...a} {...register('healthPath')} className="max-w-60 font-mono" disabled={v.protocol !== 'http'} />}
              </Field>
            </>
          ),
        },
      ]}
      review={[
        ['VPC', vpcs.data?.find((x) => x.id === v.vpcId)?.name ?? '–'],
        ['Name', v.name],
        ['Protocol and port', `${v.protocol.toUpperCase()} ${v.port}`],
        ['Health check', v.protocol === 'http' && v.healthPath ? v.healthPath : 'TCP connect'],
      ]}
    />
  )
}
