import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input } from '../components/ui/field.ui'
import { type CreateDnsZoneValues, createDnsZoneSchema } from '../schemas/create-dns-zone.schema'
import { createDnsZone } from '../services/dns.service'

export function CreateDnsZoneScreen() {
  const form = useForm<CreateDnsZoneValues>({ resolver: zodResolver(createDnsZoneSchema), defaultValues: { name: '' } })
  const { register, control, formState } = form
  const v = useWatch({ control }) as CreateDnsZoneValues
  return (
    <CreateResource
      kind="dns-zones"
      noun="DNS zone"
      form={form}
      create={createDnsZone}
      steps={[
        {
          title: 'Domain',
          fields: ['name'],
          content: (
            <Field label="Domain" hint="After it's made, point the domain's name servers at the ones its page lists." error={formState.errors.name?.message}>
              {(a) => <Input {...a} {...register('name')} autoFocus placeholder="example.org" />}
            </Field>
          ),
        },
      ]}
      review={[['Domain', v.name]]}
    />
  )
}
