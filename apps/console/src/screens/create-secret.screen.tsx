import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input } from '../components/ui/field.ui'
import { type CreateSecretValues, createSecretSchema } from '../schemas/secret.schema'
import { createSecret } from '../services/secret.service'

export function CreateSecretScreen() {
  const form = useForm<CreateSecretValues>({ resolver: zodResolver(createSecretSchema), defaultValues: { name: '', description: '', value: '' } })
  const { register, control, formState } = form
  const v = useWatch({ control }) as CreateSecretValues
  return (
    <CreateResource
      kind="secrets"
      noun="secret"
      form={form}
      create={createSecret}
      steps={[
        {
          title: 'Name',
          fields: ['name', 'description'],
          content: (
            <>
              <Field label="Name" error={formState.errors.name?.message}>
                {(a) => <Input {...a} {...register('name')} autoFocus placeholder="db/password" className="font-mono" />}
              </Field>
              <Field label="Description (optional)">{(a) => <Input {...a} {...register('description')} />}</Field>
            </>
          ),
        },
        {
          title: 'Value',
          fields: ['value'],
          content: (
            <Field label="Value" hint="Stored encrypted. Only editors can read it back, and each read is logged." error={formState.errors.value?.message}>
              {(a) => <Input {...a} type="password" autoComplete="new-password" {...register('value')} className="font-mono" />}
            </Field>
          ),
        },
      ]}
      review={[
        ['Name', v.name],
        ['Description', v.description || 'None'],
        ['Value', v.value ? `${v.value.length} characters, hidden` : '–'],
      ]}
    />
  )
}
