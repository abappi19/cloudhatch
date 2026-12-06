import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input } from '../components/ui/field.ui'
import { type CreateElasticIpValues, createElasticIpSchema } from '../schemas/create-elastic-ip.schema'
import { createElasticIp } from '../services/network.service'

export function CreateElasticIpScreen() {
  const form = useForm<CreateElasticIpValues>({ resolver: zodResolver(createElasticIpSchema), defaultValues: { address: '' } })
  const { register, control, formState } = form
  const v = useWatch({ control }) as CreateElasticIpValues
  return (
    <CreateResource
      kind="elastic-ips"
      noun="elastic IP"
      form={form}
      create={createElasticIp}
      steps={[
        {
          title: 'Address',
          fields: ['address'],
          content: (
            <Field
              label="Public address"
              hint="One of the cluster's public addresses that no one holds yet. Associate it with an instance from its page."
              error={formState.errors.address?.message}
            >
              {(a) => <Input {...a} {...register('address')} autoFocus className="max-w-60 font-mono" placeholder="203.0.113.10" />}
            </Field>
          ),
        },
      ]}
      review={[['Address', v.address]]}
    />
  )
}
