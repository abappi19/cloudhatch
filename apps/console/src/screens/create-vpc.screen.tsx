import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input } from '../components/ui/field.ui'
import { type CreateVpcValues, createVpcSchema } from '../schemas/create-vpc.schema'
import { createVpc } from '../services/network.service'

export function CreateVpcScreen() {
  const form = useForm<CreateVpcValues>({ resolver: zodResolver(createVpcSchema), defaultValues: { name: '', cidrBlock: '10.0.0.0/16' } })
  const { register, control, formState } = form
  const v = useWatch({ control }) as CreateVpcValues
  return (
    <CreateResource
      kind="vpcs"
      noun="VPC"
      form={form}
      create={createVpc}
      steps={[
        {
          title: 'Name and address range',
          fields: ['name', 'cidrBlock'],
          content: (
            <>
              <Field label="Name" error={formState.errors.name?.message}>
                {(a) => <Input {...a} {...register('name')} autoFocus placeholder="main" />}
              </Field>
              <Field label="Address range (CIDR)" hint="A private block from /16 to /28. Subnets take parts of it." error={formState.errors.cidrBlock?.message}>
                {(a) => <Input {...a} {...register('cidrBlock')} className="max-w-60 font-mono" />}
              </Field>
            </>
          ),
        },
      ]}
      review={[
        ['Name', v.name],
        ['Address range', v.cidrBlock],
      ]}
    />
  )
}
