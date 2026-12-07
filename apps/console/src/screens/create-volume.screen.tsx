import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input, Select } from '../components/ui/field.ui'
import { useResources } from '../hooks/use-resources'
import { type CreateVolumeValues, createVolumeSchema } from '../schemas/create-volume.schema'
import { createVolume } from '../services/storage.service'

export function CreateVolumeScreen() {
  const instances = useResources('instances')
  const form = useForm<CreateVolumeValues>({
    resolver: zodResolver(createVolumeSchema),
    defaultValues: { name: '', sizeGib: 20, format: 'block', instanceId: '' },
  })
  const { register, control, formState } = form
  const v = useWatch({ control }) as CreateVolumeValues
  return (
    <CreateResource
      kind="volumes"
      noun="volume"
      form={form}
      create={createVolume}
      steps={[
        {
          title: 'Name and size',
          fields: ['name', 'sizeGib', 'format'],
          content: (
            <>
              <Field label="Name" error={formState.errors.name?.message}>
                {(a) => <Input {...a} {...register('name')} autoFocus placeholder="db-data" />}
              </Field>
              <Field label="Size (GiB)" error={formState.errors.sizeGib?.message}>
                {(a) => <Input {...a} type="number" className="max-w-40" {...register('sizeGib', { valueAsNumber: true })} />}
              </Field>
              <Field label="Format" hint="A block volume attaches to VMs only; a filesystem volume to containers and VMs.">
                {(a) => (
                  <Select {...a} {...register('format')}>
                    <option value="block">Block</option>
                    <option value="filesystem">Filesystem</option>
                  </Select>
                )}
              </Field>
            </>
          ),
        },
        {
          title: 'Placement',
          fields: ['instanceId'],
          content: (
            <Field label="Instance it will attach to (optional)" hint="The volume is made on that instance's node, so it can attach there.">
              {(a) => (
                <Select {...a} {...register('instanceId')}>
                  <option value="">Any node</option>
                  {instances.data?.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ),
        },
      ]}
      review={[
        ['Name', v.name],
        ['Size', `${v.sizeGib} GiB`],
        ['Format', v.format],
        ['Instance', instances.data?.find((i) => i.id === v.instanceId)?.name ?? 'Any node'],
      ]}
    />
  )
}
