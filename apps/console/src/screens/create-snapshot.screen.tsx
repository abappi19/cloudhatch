import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input, Select } from '../components/ui/field.ui'
import { useResources } from '../hooks/use-resources'
import { type CreateSnapshotValues, createSnapshotSchema } from '../schemas/create-snapshot.schema'
import { createInstanceSnapshot, createSnapshot } from '../services/snapshot.service'

// Volume snapshots and instance snapshots: the same two fields, a different source.
const KIND = {
  snapshots: { source: 'volumes', label: 'Volume', noun: 'volume snapshot', create: createSnapshot },
  'instance-snapshots': { source: 'instances', label: 'Instance', noun: 'instance snapshot', create: createInstanceSnapshot },
} as const

export function CreateSnapshotScreen({ kind }: { kind: keyof typeof KIND }) {
  const k = KIND[kind]
  const sources = useResources(k.source)
  const form = useForm<CreateSnapshotValues>({ resolver: zodResolver(createSnapshotSchema), defaultValues: { sourceId: '', name: '' } })
  const { register, control, formState } = form
  const v = useWatch({ control }) as CreateSnapshotValues
  return (
    <CreateResource
      kind={kind}
      noun={k.noun}
      form={form}
      create={k.create}
      steps={[
        {
          title: 'Source and name',
          fields: ['sourceId', 'name'],
          content: (
            <>
              <Field label={k.label} error={formState.errors.sourceId?.message}>
                {(a) => (
                  <Select {...a} {...register('sourceId')}>
                    <option value="">Pick one</option>
                    {sources.data?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Name" error={formState.errors.name?.message}>
                {(a) => <Input {...a} {...register('name')} placeholder="before-upgrade" />}
              </Field>
            </>
          ),
        },
      ]}
      review={[
        [k.label, sources.data?.find((s) => s.id === v.sourceId)?.name ?? '–'],
        ['Name', v.name],
      ]}
    />
  )
}
