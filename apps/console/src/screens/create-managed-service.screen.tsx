import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { ChoiceList } from '../components/choice-list.component'
import { SubnetDialog } from '../components/inline-create/subnet-dialog.component'
import { LinkButton } from '../components/ui/link-button.ui'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input, Select } from '../components/ui/field.ui'
import { useResources } from '../hooks/use-resources'
import { type CreateManagedServiceValues, createManagedServiceSchema, SIZES } from '../schemas/create-managed-service.schema'
import { createManagedService } from '../services/managed-service.service'

// Each console kind is one engine, with the version a new one starts on.
const ENGINE = {
  postgres: { engine: 'postgresql', name: 'Postgres database', version: '17' },
  valkey: { engine: 'valkey', name: 'Valkey store', version: '9' },
  queues: { engine: 'nats', name: 'queue server', version: '2' },
  registries: { engine: 'zot', name: 'container registry', version: '2' },
} as const

const SIZE_TEXT = { small: '1 vCPU, 1 GB memory', medium: '2 vCPU, 4 GB memory', large: '4 vCPU, 16 GB memory' }

/** One wizard for Postgres, Valkey and Queues: the managed services API, with the engine fixed by the page. */
export function CreateManagedServiceScreen({ kind }: { kind: keyof typeof ENGINE }) {
  const preset = ENGINE[kind]
  const subnets = useResources('subnets')
  const [creating, setCreating] = useState(false)
  const form = useForm<CreateManagedServiceValues>({
    resolver: zodResolver(createManagedServiceSchema),
    defaultValues: { engine: preset.engine, name: '', version: preset.version, size: 'small', storageGb: 10, subnetId: '', keepBackups: 7 },
  })
  const { register, control, formState } = form
  const errors = formState.errors
  const v = useWatch({ control }) as CreateManagedServiceValues
  return (
    <CreateResource
      kind={kind}
      noun={preset.name}
      form={form}
      aside={<SubnetDialog open={creating} onClose={() => setCreating(false)} onCreated={(id) => form.setValue('subnetId', id)} />}
      create={createManagedService}
      steps={[
        {
          title: 'Name and version',
          fields: ['name', 'version'],
          content: (
            <>
              <Field label="Name" error={errors.name?.message}>
                {(a) => <Input {...a} {...register('name')} autoFocus placeholder="app-db" />}
              </Field>
              <Field label="Version" error={errors.version?.message}>
                {(a) => <Input {...a} {...register('version')} className="max-w-40" />}
              </Field>
            </>
          ),
        },
        {
          title: 'Size and storage',
          fields: ['size', 'storageGb', 'keepBackups'],
          content: (
            <>
              <ChoiceList
                name="size"
                label="Size"
                value={v.size}
                onChange={(size) => form.setValue('size', size)}
                options={SIZES.map((s) => ({ value: s, title: s[0]!.toUpperCase() + s.slice(1), detail: SIZE_TEXT[s] }))}
              />
              <Field label="Storage (GB)" error={errors.storageGb?.message}>
                {(a) => <Input {...a} type="number" className="max-w-40" {...register('storageGb', { valueAsNumber: true })} />}
              </Field>
              <Field label="Backups to keep" hint="One a day." error={errors.keepBackups?.message}>
                {(a) => <Input {...a} type="number" className="max-w-40" {...register('keepBackups', { valueAsNumber: true })} />}
              </Field>
            </>
          ),
        },
        {
          title: 'Network',
          fields: ['subnetId'],
          content: (
            <Field
              label="Subnet"
              hint={
                <>
                  Instances in the same VPC reach it on its private address. <LinkButton onClick={() => setCreating(true)}>Create new subnet</LinkButton>
                </>
              }
              error={errors.subnetId?.message}
            >
              {(a) => (
                <Select {...a} {...register('subnetId')}>
                  <option value="">Pick a subnet</option>
                  {subnets.data?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({String(s.cidr)})
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ),
        },
      ]}
      review={[
        ['Engine', `${v.engine} ${v.version}`],
        ['Name', v.name],
        ['Size', `${v.size}: ${SIZE_TEXT[v.size]}`],
        ['Storage', `${v.storageGb} GB`],
        ['Backups kept', String(v.keepBackups)],
        ['Subnet', subnets.data?.find((s) => s.id === v.subnetId)?.name ?? '–'],
      ]}
    />
  )
}
